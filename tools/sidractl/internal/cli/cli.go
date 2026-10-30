// SPDX-License-Identifier: AGPL-3.0-or-later

// Package cli implements the sidractl command surface. Every command is a thin,
// explicit wrapper over the existing deploy/self-hosting Compose project; the
// CLI never invents its own deployment layout or service definitions.
package cli

import (
	"context"
	"crypto/rand"
	"errors"
	"flag"
	"fmt"
	"io"
	"net"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"time"
	"encoding/hex"

	"github.com/derohaze/sidra/tools/sidractl/internal/deploy"
	"github.com/derohaze/sidra/tools/sidractl/internal/host"
)

// Version is overridden by release builds with -ldflags.
var Version = "0.1.0"

type globalOptions struct {
	dir         string
	runtime     string
	projectName string
	overlays    []string
}

// Run executes one invocation and returns the process exit code.
func Run(args []string, stdout, stderr io.Writer) int {
	options, rest, err := parseGlobal(args)
	if err != nil {
		fmt.Fprintln(stderr, "sidractl:", err)
		return 2
	}
	if len(rest) == 0 {
		printUsage(stdout)
		return 0
	}
	command, rest := rest[0], rest[1:]
	switch command {
	case "help", "-h", "--help":
		printUsage(stdout)
		return 0
	case "version", "--version":
		fmt.Fprintln(stdout, "sidractl", Version)
		return 0
	case "init":
		return runInit(options, rest, stdout, stderr)
	case "install":
		return runInstall(options, rest, stdout, stderr)
	case "use":
		return runUse(options, rest, stdout, stderr)
	}
	deployment, err := deploy.ResolveDeployment(options.dir, options.runtime, options.overlays, options.projectName)
	if err != nil {
		fmt.Fprintln(stderr, "sidractl:", err)
		return 1
	}
	switch command {
	case "doctor":
		return runDoctor(deployment, rest, stdout, stderr)
	case "config":
		return runConfig(deployment, rest, stdout, stderr)
	case "auto-upgrade":
		return runAutoUpgrade(deployment, rest, stdout, stderr)
	case "status":
		return runSimple(deployment, []string{"ps"}, stdout, stderr)
	case "start":
		return runSimple(deployment, []string{"up", "-d", "--remove-orphans"}, stdout, stderr)
	case "stop":
		return runSimple(deployment, []string{"stop"}, stdout, stderr)
	case "restart":
		return runSimple(deployment, []string{"restart"}, stdout, stderr)
	case "logs":
		return runLogs(deployment, rest, stdout, stderr)
	case "upgrade":
		return runUpgrade(deployment, rest, stdout, stderr)
	case "rollback":
		return runRollback(deployment, rest, stdout, stderr)
	case "backup":
		return runBackup(deployment, rest, stdout, stderr)
	case "restore":
		return runRestore(deployment, rest, stdout, stderr)
	case "search":
		return runSearch(deployment, rest, stdout, stderr)
	default:
		fmt.Fprintf(stderr, "sidractl: unknown command %q\n\n", command)
		printUsage(stderr)
		return 2
	}
}

func parseGlobal(args []string) (globalOptions, []string, error) {
	var options globalOptions
	rest := make([]string, 0, len(args))
	for index := 0; index < len(args); index++ {
		arg := args[index]
		name, value, hasValue := strings.Cut(arg, "=")
		readValue := func() (string, error) {
			if hasValue {
				return value, nil
			}
			if index+1 >= len(args) {
				return "", fmt.Errorf("%s needs a value", name)
			}
			index++
			return args[index], nil
		}
		switch name {
		case "--dir":
			parsed, err := readValue()
			if err != nil {
				return options, nil, err
			}
			options.dir = parsed
		case "--runtime":
			parsed, err := readValue()
			if err != nil {
				return options, nil, err
			}
			options.runtime = parsed
		case "--project-name":
			parsed, err := readValue()
			if err != nil {
				return options, nil, err
			}
			if !validProjectName(parsed) {
				return options, nil, fmt.Errorf("invalid project name %q", parsed)
			}
			options.projectName = parsed
		case "--overlay":
			parsed, err := readValue()
			if err != nil {
				return options, nil, err
			}
			options.overlays = append(options.overlays, parsed)
		default:
			// Stop at the first command word so the command's own flags keep
			// their meaning (for example restore --yes).
			return options, args[index:], nil
		}
	}
	return options, rest, nil
}

func printUsage(out io.Writer) {
	fmt.Fprint(out, `sidractl - optional management CLI for a self-hosted SIDRA deployment

Usage:
  sidractl [--dir DIR] [--runtime auto|docker|podman] [--project-name NAME] [--overlay FILE] COMMAND [FLAGS]

The Compose project in deploy/self-hosting remains the deployment definition.
sidractl does not replace it, and manual "docker compose" use keeps working.

Commands:
  init        Write a fresh .env with locally generated secrets
  install     Create .env when needed, then start the deployment
  doctor      Check the runtime, .env, required secrets and Compose config
  status      Show the Compose services
  logs        Stream logs for one service or the whole project
  start       Create and start the project in the background
  stop        Stop the running services
  restart     Restart the running services
  upgrade     Pull images, apply an image tag and recreate the services
  rollback    Return to the tag recorded before the last upgrade
  backup      Dump PostgreSQL to a timestamped custom-format archive
  auto-upgrade Show or change the optional daily upgrade schedule
  restore     Restore a PostgreSQL dump (requires --yes)
  search      Manage SIDRA search indexes
  config      Validate the Compose configuration
  use         Show or change the default SIDRA instance

Examples:
  sidractl init --domain chat.example.com
  sidractl doctor
  sudo sidractl doctor --fix
  sidractl upgrade --tag v2
  sidractl rollback
  sidractl backup --out ./backups
  sidractl --dir ./second --project-name sidra-second install --domain chat.example.com
  sidractl auto-upgrade on --at 04:00
  sidractl auto-upgrade off
  sidractl restore ./backups/sidra-postgres-20261025-120000.dump --yes
  SIDRA_ADMIN_API_KEY=... sidractl search reindex
`)
}

func runInit(options globalOptions, args []string, stdout, stderr io.Writer) int {
	flags := flag.NewFlagSet("init", flag.ContinueOnError)
	flags.SetOutput(stderr)
	domain := flags.String("domain", "", "public hostname, for example chat.example.com")
	force := flags.Bool("force", false, "overwrite an existing .env")
	if err := flags.Parse(args); err != nil {
		return 2
	}
	if *domain == "" {
		fmt.Fprintln(stderr, "sidractl: init requires --domain")
		return 2
	}
	dir := options.dir
	if dir == "" {
		found, err := deploy.FindDeploymentDir()
		if err != nil {
			fmt.Fprintln(stderr, "sidractl:", err)
			return 1
		}
		dir = found
	}
	absolute, err := filepath.Abs(dir)
	if err != nil {
		fmt.Fprintln(stderr, "sidractl:", err)
		return 1
	}
	envPath := filepath.Join(absolute, ".env")
	if _, err := os.Stat(envPath); err == nil && !*force {
		fmt.Fprintf(stderr, "sidractl: %s already exists; pass --force to replace it\n", envPath)
		return 1
	}
	rendered, err := deploy.RenderInitialEnv(*domain)
	if err != nil {
		fmt.Fprintln(stderr, "sidractl:", err)
		return 1
	}
	if err := os.WriteFile(envPath, rendered, 0o600); err != nil {
		fmt.Fprintln(stderr, "sidractl:", err)
		return 1
	}
	fmt.Fprintf(stdout, "Wrote %s with generated secrets.\nNext: sidractl --dir %s doctor && sidractl --dir %s start\n", envPath, absolute, absolute)
	return 0
}

func runInstall(options globalOptions, args []string, stdout, stderr io.Writer) int {
	flags := flag.NewFlagSet("install", flag.ContinueOnError)
	flags.SetOutput(stderr)
	domain := flags.String("domain", "", "public hostname for a new .env")
	force := flags.Bool("force", false, "replace an existing .env")
	voiceTCPPort := flags.Int("voice-tcp-port", 0, "host TCP port for LiveKit voice")
	voiceUDPPort := flags.Int("voice-udp-port", 0, "host UDP port for LiveKit voice")
	if err := flags.Parse(args); err != nil {
		return 2
	}
	dir := options.dir
	if dir == "" {
		found, err := deploy.FindDeploymentDir()
		if err != nil {
			fmt.Fprintln(stderr, "sidractl:", err)
			return 1
		}
		dir = found
	}
	absolute, err := filepath.Abs(dir)
	if err != nil {
		fmt.Fprintln(stderr, "sidractl:", err)
		return 1
	}
	envPath := filepath.Join(absolute, ".env")
	_, statErr := os.Stat(envPath)
	newEnv := statErr != nil || *force
	if newEnv {
		if *domain == "" {
			fmt.Fprintln(stderr, "sidractl: install needs --domain when .env does not exist")
			return 2
		}
		rendered, renderErr := deploy.RenderInitialEnv(*domain)
		if renderErr != nil {
			fmt.Fprintln(stderr, "sidractl:", renderErr)
			return 1
		}
		if writeErr := os.WriteFile(envPath, rendered, 0o600); writeErr != nil {
			fmt.Fprintln(stderr, "sidractl:", writeErr)
			return 1
		}
		fmt.Fprintf(stdout, "Wrote %s with generated secrets.\n", envPath)
	} else if *domain != "" {
		fmt.Fprintf(stdout, "Keeping the existing %s; use --force to replace it.\n", envPath)
	}

	env, err := deploy.LoadEnv(envPath)
	if err != nil {
		fmt.Fprintln(stderr, "sidractl:", err)
		return 1
	}
	if missing := env.MissingRequired(); len(missing) > 0 {
		fmt.Fprintln(stderr, "sidractl: .env is missing required values:", strings.Join(missing, ", "))
		return 1
	}
	if err := validateTrustedProxies(env); err != nil {
		fmt.Fprintln(stderr, "sidractl: SIDRA_EDGE_TRUSTED_PROXIES:", err)
		return 1
	}
	if (*voiceTCPPort == 0) != (*voiceUDPPort == 0) {
		fmt.Fprintln(stderr, "sidractl: pass both --voice-tcp-port and --voice-udp-port")
		return 2
	}
	if *voiceTCPPort != 0 {
		if !validPort(*voiceTCPPort) || !validPort(*voiceUDPPort) {
			fmt.Fprintln(stderr, "sidractl: voice ports must be between 1 and 65535")
			return 2
		}
		if err := writeEnvValue(envPath, "SIDRA_LIVEKIT_TCP_PORT", fmt.Sprint(*voiceTCPPort)); err != nil {
			fmt.Fprintln(stderr, "sidractl: could not save voice ports:", err)
			return 1
		}
		if err := writeEnvValue(envPath, "SIDRA_LIVEKIT_UDP_PORT", fmt.Sprint(*voiceUDPPort)); err != nil {
			fmt.Fprintln(stderr, "sidractl: could not save voice ports:", err)
			return 1
		}
	} else if newEnv && options.projectName != "" {
		tcpPort, udpPort, err := findFreeVoicePortPair(7883, 7884)
		if err != nil {
			fmt.Fprintln(stderr, "sidractl: could not find an available voice port pair:", err)
			return 1
		}
		if err := writeEnvValue(envPath, "SIDRA_LIVEKIT_TCP_PORT", fmt.Sprint(tcpPort)); err != nil {
			fmt.Fprintln(stderr, "sidractl: could not save voice ports:", err)
			return 1
		}
		if err := writeEnvValue(envPath, "SIDRA_LIVEKIT_UDP_PORT", fmt.Sprint(udpPort)); err != nil {
			fmt.Fprintln(stderr, "sidractl: could not save voice ports:", err)
			return 1
		}
		fmt.Fprintf(stdout, "Using voice ports TCP %d and UDP %d for project %s.\n", tcpPort, udpPort, options.projectName)
	}
	deployment, err := deploy.ResolveDeployment(absolute, options.runtime, options.overlays, options.projectName)
	if err != nil {
		fmt.Fprintln(stderr, "sidractl:", err)
		return 1
	}
	fmt.Fprintln(stdout, "Starting the deployment...")
	if err := deployment.Run(stdout, stderr, "up", "-d", "--remove-orphans"); err != nil {
		fmt.Fprintln(stderr, "sidractl: install failed:", err)
		return 1
	}
	if err := deploy.RememberInstance(absolute); err != nil {
		fmt.Fprintln(stderr, "sidractl: warning: could not remember this instance:", err)
	}
	fmt.Fprintf(stdout, "SIDRA is starting at https://%s. Check progress with: sidractl --dir %s status\n", env.Value("SIDRA_DOMAIN", ""), absolute)
	return 0
}

func runDoctor(deployment deploy.Deployment, args []string, stdout, stderr io.Writer) int {
	flags := flag.NewFlagSet("doctor", flag.ContinueOnError)
	flags.SetOutput(stderr)
	skipCompose := flags.Bool("skip-compose", false, "skip the Compose configuration check")
	fix := flags.Bool("fix", false, "enable Linux memory overcommit when it is disabled")
	if err := flags.Parse(args); err != nil {
		return 2
	}
	failures := 0
	warnings := 0
	report := func(status, message string) {
		fmt.Fprintf(stdout, "[%s] %s\n", status, message)
	}
	if runtime.GOOS == "linux" {
		enabled, err := host.MemoryOvercommitEnabled()
		switch {
		case err != nil:
			report("warn", "could not inspect Linux memory overcommit: "+err.Error())
			warnings++
		case enabled:
			report("ok", "Linux memory overcommit is enabled")
		case *fix:
			ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
			err := host.EnableMemoryOvercommit(ctx)
			cancel()
			if err != nil {
				report("fail", "could not enable Linux memory overcommit: "+err.Error())
				failures++
			} else {
				report("ok", "enabled Linux memory overcommit")
			}
		default:
			report("warn", "Linux memory overcommit is disabled; run sudo sidractl doctor --fix to enable it")
			warnings++
		}
	}
	report("ok", fmt.Sprintf("runtime: %s (%s)", deployment.Runtime.Name, deployment.Runtime.Binary))
	report("ok", "compose file: "+deployment.Compose)
	if len(deployment.Overlays) > 0 {
		report("ok", "overlays: "+strings.Join(deployment.Overlays, ", "))
	}
	if _, err := os.Stat(deployment.EnvFile); err != nil {
		report("fail", "env file is missing: "+deployment.EnvFile+" (run sidractl init)")
		failures++
	} else {
		env, err := deploy.LoadEnv(deployment.EnvFile)
		if err != nil {
			report("fail", "cannot read env file: "+err.Error())
			failures++
		} else if missing := env.MissingRequired(); len(missing) > 0 {
			report("fail", "missing required values: "+strings.Join(missing, ", "))
			failures++
		} else {
			report("ok", "all required deployment secrets are set")
		}
		if _, err := deploy.NormalizeDomain(env.Value("SIDRA_DOMAIN", "")); err != nil {
			report("fail", "SIDRA_DOMAIN: "+err.Error())
			failures++
		}
		if err := validateTrustedProxies(env); err != nil {
			report("fail", "SIDRA_EDGE_TRUSTED_PROXIES: "+err.Error())
			failures++
		} else {
			report("ok", "trusted proxy addresses are valid")
		}
	}
	if !*skipCompose {
		if output, err := deployment.Output("config", "--quiet"); err != nil {
			report("fail", "compose config: "+err.Error()+" "+strings.TrimSpace(output))
			failures++
		} else {
			report("ok", "compose configuration is valid")
		}
	}
	if failures > 0 {
		fmt.Fprintf(stdout, "\n%d check(s) failed.\n", failures)
		return 1
	}
	if warnings > 0 {
		fmt.Fprintf(stdout, "\n%d warning(s) need attention.\n", warnings)
		return 0
	}
	fmt.Fprintln(stdout, "\nAll checks passed.")
	return 0
}

func runConfig(deployment deploy.Deployment, args []string, stdout, stderr io.Writer) int {
	if len(args) == 0 || args[0] != "validate" {
		fmt.Fprintln(stderr, "sidractl: usage: sidractl config validate")
		return 2
	}
	env, err := deploy.LoadEnv(deployment.EnvFile)
	if err != nil {
		fmt.Fprintln(stderr, "sidractl: cannot read env file:", err)
		return 1
	}
	if err := validateTrustedProxies(env); err != nil {
		fmt.Fprintln(stderr, "sidractl: SIDRA_EDGE_TRUSTED_PROXIES:", err)
		return 1
	}
	if err := deployment.Run(stdout, stderr, "config", "--quiet"); err != nil {
		fmt.Fprintln(stderr, "sidractl: compose configuration is invalid:", err)
		return 1
	}
	fmt.Fprintln(stdout, "Compose configuration is valid.")
	return 0
}

func runUse(options globalOptions, args []string, stdout, stderr io.Writer) int {
	if len(args) > 1 {
		fmt.Fprintln(stderr, "sidractl: usage: sidractl use [FOLDER]")
		return 2
	}
	if len(args) == 1 {
		return runUseSelect(args[0], stdout, stderr)
	}
	return runUseShow(options, stdout, stderr)
}

func runUseSelect(dir string, stdout, stderr io.Writer) int {
	if err := deploy.RememberInstance(dir); err != nil {
		fmt.Fprintln(stderr, "sidractl:", err)
		return 1
	}
	absolute, err := filepath.Abs(dir)
	if err != nil {
		fmt.Fprintln(stderr, "sidractl:", err)
		return 1
	}
	fmt.Fprintf(stdout, "Using the SIDRA instance in %s by default for this account.\n", absolute)
	return 0
}

func runUseShow(options globalOptions, stdout, stderr io.Writer) int {
	dir := options.dir
	if dir == "" {
		var err error
		dir, err = deploy.FindDeploymentDir()
		if err != nil {
			fmt.Fprintln(stderr, "sidractl:", err)
			return 1
		}
	}
	absolute, err := filepath.Abs(dir)
	if err != nil {
		fmt.Fprintln(stderr, "sidractl:", err)
		return 1
	}
	fmt.Fprintf(stdout, "Using the SIDRA instance in %s.\n", absolute)
	return 0
}

func runSimple(deployment deploy.Deployment, command []string, stdout, stderr io.Writer) int {
	if err := deployment.Run(stdout, stderr, command...); err != nil {
		fmt.Fprintln(stderr, "sidractl:", err)
		return 1
	}
	return 0
}

func runLogs(deployment deploy.Deployment, args []string, stdout, stderr io.Writer) int {
	flags := flag.NewFlagSet("logs", flag.ContinueOnError)
	flags.SetOutput(stderr)
	follow := flags.Bool("follow", false, "follow log output")
	tail := flags.Int("tail", 200, "number of lines to show (0 for all)")
	if err := flags.Parse(args); err != nil {
		return 2
	}
	command := []string{"logs", "--no-color"}
	if *tail > 0 {
		command = append(command, "--tail", fmt.Sprint(*tail))
	}
	if *follow {
		command = append(command, "--follow")
	}
	command = append(command, flags.Args()...)
	return runSimple(deployment, command, stdout, stderr)
}

func runUpgrade(deployment deploy.Deployment, args []string, stdout, stderr io.Writer) int {
	flags := flag.NewFlagSet("upgrade", flag.ContinueOnError)
	flags.SetOutput(stderr)
	tag := flags.String("tag", "", "image tag to deploy; defaults to the current tag")
	noPull := flags.Bool("no-pull", false, "skip pulling images")
	_ = flags.Bool("yes", false, "run without interactive confirmation")
	if err := flags.Parse(args); err != nil {
		return 2
	}
	env, err := deploy.LoadEnv(deployment.EnvFile)
	if err != nil {
		fmt.Fprintln(stderr, "sidractl:", err)
		return 1
	}
	current := env.Value("SIDRA_IMAGE_TAG", "v1")
	target := strings.TrimSpace(*tag)
	if target == "" {
		target = current
	}
	state, err := deploy.LoadState(deploy.StatePath(deployment.Dir))
	if err != nil {
		fmt.Fprintln(stderr, "sidractl:", err)
		return 1
	}
	if target != current {
		if err := updateEnvTag(deployment.EnvFile, target); err != nil {
			fmt.Fprintln(stderr, "sidractl:", err)
			return 1
		}
		state.PreviousTag = current
		state.CurrentTag = target
	} else if state.CurrentTag == "" {
		state.CurrentTag = current
	}
	statePath := deploy.StatePath(deployment.Dir)
	if err := deploy.SaveState(statePath, state); err != nil {
		if target != current {
			if restoreErr := updateEnvTag(deployment.EnvFile, current); restoreErr != nil {
				fmt.Fprintln(stderr, "sidractl: could not restore the previous image tag:", restoreErr)
			}
		}
		fmt.Fprintln(stderr, "sidractl: could not record rollback state:", err)
		return 1
	}
	if !*noPull {
		fmt.Fprintf(stdout, "Pulling images for tag %s...\n", target)
		if err := deployment.Run(stdout, stderr, "pull"); err != nil {
			fmt.Fprintln(stderr, "sidractl: pull failed:", err)
			return 1
		}
	}
	fmt.Fprintln(stdout, "Recreating services...")
	if err := deployment.Run(stdout, stderr, "up", "-d", "--remove-orphans"); err != nil {
		fmt.Fprintln(stderr, "sidractl: upgrade failed:", err)
		return 1
	}
	fmt.Fprintf(stdout, "Deployment now uses tag %s.\n", target)
	return 0
}

func runRollback(deployment deploy.Deployment, args []string, stdout, stderr io.Writer) int {
	flags := flag.NewFlagSet("rollback", flag.ContinueOnError)
	flags.SetOutput(stderr)
	tag := flags.String("tag", "", "tag to roll back to; defaults to the recorded previous tag")
	noPull := flags.Bool("no-pull", false, "skip pulling images")
	if err := flags.Parse(args); err != nil {
		return 2
	}
	state, err := deploy.LoadState(deploy.StatePath(deployment.Dir))
	if err != nil {
		fmt.Fprintln(stderr, "sidractl:", err)
		return 1
	}
	env, err := deploy.LoadEnv(deployment.EnvFile)
	if err != nil {
		fmt.Fprintln(stderr, "sidractl:", err)
		return 1
	}
	current := env.Value("SIDRA_IMAGE_TAG", "v1")
	target := strings.TrimSpace(*tag)
	if target == "" {
		target = state.PreviousTag
	}
	if target == "" {
		fmt.Fprintln(stderr, "sidractl: no previous tag recorded; pass --tag")
		return 1
	}
	if target == current {
		fmt.Fprintf(stdout, "Already on tag %s; nothing to do.\n", target)
		return 0
	}
	if err := updateEnvTag(deployment.EnvFile, target); err != nil {
		fmt.Fprintln(stderr, "sidractl:", err)
		return 1
	}
	if !*noPull {
		fmt.Fprintf(stdout, "Pulling images for tag %s...\n", target)
		if err := deployment.Run(stdout, stderr, "pull"); err != nil {
			fmt.Fprintln(stderr, "sidractl: pull failed:", err)
			return 1
		}
	}
	if err := deployment.Run(stdout, stderr, "up", "-d", "--remove-orphans"); err != nil {
		fmt.Fprintln(stderr, "sidractl: rollback failed:", err)
		return 1
	}
	state.PreviousTag = current
	state.CurrentTag = target
	if err := deploy.SaveState(deploy.StatePath(deployment.Dir), state); err != nil {
		fmt.Fprintln(stderr, "sidractl: warning: could not record rollback state:", err)
	}
	fmt.Fprintf(stdout, "Rolled back to tag %s.\n", target)
	return 0
}

func runBackup(deployment deploy.Deployment, args []string, stdout, stderr io.Writer) int {
	flags := flag.NewFlagSet("backup", flag.ContinueOnError)
	flags.SetOutput(stderr)
	outDir := flags.String("out", filepath.Join(deployment.Dir, "backups"), "directory for the dump")
	keep := flags.Int("keep", 0, "keep only the newest N SIDRA PostgreSQL backups (0 keeps all)")
	jobs := flags.Int("jobs", 1, "parallel dump workers; values above 1 use a directory archive")
	if err := flags.Parse(args); err != nil {
		return 2
	}
	if *keep < 0 || *jobs < 1 || *jobs > 32 {
		fmt.Fprintln(stderr, "sidractl: --keep must be zero or greater and --jobs must be between 1 and 32")
		return 2
	}
	env, err := deploy.LoadEnv(deployment.EnvFile)
	if err != nil {
		fmt.Fprintln(stderr, "sidractl:", err)
		return 1
	}
	if externalPostgres(env) {
		fmt.Fprintln(stderr, "sidractl: backup does not support external PostgreSQL; back up that database separately. No backup was written.")
		return 1
	}
	if err := os.MkdirAll(*outDir, 0o700); err != nil {
		fmt.Fprintln(stderr, "sidractl:", err)
		return 1
	}
	user, database := deployment.PostgresTarget(env)
	runID, err := backupRunID()
	if err != nil {
		fmt.Fprintln(stderr, "sidractl: could not create unique backup id:", err)
		return 1
	}
	stamp := time.Now().UTC().Format("20060102-150405.000000000") + "-" + runID
	name := fmt.Sprintf("sidra-postgres-%s.dump", stamp)
	if *jobs > 1 {
		name = fmt.Sprintf("sidra-postgres-%s.dir", stamp)
	}
	path := filepath.Join(*outDir, name)
	fmt.Fprintf(stdout, "Dumping PostgreSQL database %q to %s...\n", database, path)
	var backupErr error
	if *jobs == 1 {
		backupErr = deployment.RunToFile(path,
			"exec", "-T", "postgres", "pg_dump", "-U", user, "-d", database,
			"--format=custom", "--no-owner", "--no-privileges",
		)
	} else {
		backupErr = runParallelBackup(deployment, *outDir, name, user, database, *jobs, stdout, stderr)
	}
	if backupErr != nil {
		fmt.Fprintln(stderr, "sidractl: backup failed:", backupErr)
		return 1
	}
	fmt.Fprintln(stdout, "Backup complete.")
	if removed, err := pruneBackups(*outDir, *keep); err != nil {
		fmt.Fprintln(stderr, "sidractl: warning: backup is complete, but retention cleanup failed:", err)
	} else if removed > 0 {
		fmt.Fprintf(stdout, "Removed %d older backup(s); keeping the newest %d.\n", removed, *keep)
	}
	return 0
}

func runParallelBackup(deployment deploy.Deployment, outDir, name, user, database string, jobs int, stdout, stderr io.Writer) error {
	outputPath := filepath.Join(outDir, name)
	if _, err := os.Stat(outputPath); err == nil {
		return fmt.Errorf("backup destination already exists: %s", outputPath)
	} else if !errors.Is(err, os.ErrNotExist) {
		return err
	}
	stagingDir, err := os.MkdirTemp(outDir, ".sidra-backup-stage-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(stagingDir)
	containerPath := filepath.ToSlash(filepath.Join("/tmp", name))
	defer func() {
		_ = deployment.Run(io.Discard, io.Discard, "exec", "-T", "postgres", "rm", "-r", "--", containerPath)
	}()
	if err := deployment.Run(stdout, stderr,
		"exec", "-T", "postgres", "pg_dump", "-U", user, "-d", database,
		"--format=directory", "--jobs", fmt.Sprint(jobs), "--file", containerPath,
		"--no-owner", "--no-privileges",
	); err != nil {
		return err
	}
	absStagingDir, err := filepath.Abs(stagingDir)
	if err != nil {
		return err
	}
	if err := deployment.Run(stdout, stderr, "cp", "postgres:"+containerPath, absStagingDir); err != nil {
		return err
	}
	stagedPath := filepath.Join(stagingDir, name)
	return publishDirectoryBackup(stagedPath, outputPath)
}

func backupRunID() (string, error) {
	bytes := make([]byte, 12)
	if _, err := rand.Read(bytes); err != nil {
		return "", err
	}
	return hex.EncodeToString(bytes), nil
}

func validDirectoryBackup(path string) bool {
	info, err := os.Lstat(path)
	if err != nil || !info.IsDir() {
		return false
	}
	toc, err := os.Lstat(filepath.Join(path, "toc.dat"))
	return err == nil && toc.Mode().IsRegular() && toc.Size() > 0
}

func publishDirectoryBackup(stagedPath, outputPath string) error {
	if !validDirectoryBackup(stagedPath) {
		return fmt.Errorf("staged directory archive is incomplete: %s", stagedPath)
	}
	if _, err := os.Lstat(outputPath); err == nil {
		return fmt.Errorf("backup destination already exists: %s", outputPath)
	} else if !errors.Is(err, os.ErrNotExist) {
		return err
	}
	if err := os.Rename(stagedPath, outputPath); err != nil {
		return fmt.Errorf("publish completed backup: %w", err)
	}
	return nil
}

func validCustomBackup(path string) bool {
	file, err := os.Open(path)
	if err != nil {
		return false
	}
	defer file.Close()
	header := make([]byte, 5)
	_, err = io.ReadFull(file, header)
	return err == nil && string(header) == "PGDMP"
}

func validBackup(path string, directory bool) bool {
	if directory {
		return validDirectoryBackup(path)
	}
	info, err := os.Lstat(path)
	return err == nil && info.Mode().IsRegular() && validCustomBackup(path)
}

func restoreDirectoryBackup(deployment deploy.Deployment, path, user, database string, stdout, stderr io.Writer) int {
	name := fmt.Sprintf("sidra-restore-%d-%d", time.Now().UnixNano(), os.Getpid())
	containerPath := filepath.ToSlash(filepath.Join("/tmp", name))
	defer func() {
		_ = deployment.Run(io.Discard, io.Discard, "exec", "-T", "postgres", "rm", "-r", "--", containerPath)
	}()
	absPath, err := filepath.Abs(path)
	if err != nil {
		fmt.Fprintln(stderr, "sidractl:", err)
		return 1
	}
	if err := deployment.Run(stdout, stderr, "cp", absPath, "postgres:"+containerPath); err != nil {
		fmt.Fprintln(stderr, "sidractl: could not copy backup into PostgreSQL container:", err)
		return 1
	}
	fmt.Fprintf(stdout, "Restoring directory backup %s into database %q...\n", path, database)
	if err := deployment.Run(stdout, stderr,
		"exec", "-T", "postgres", "pg_restore", "-U", user, "-d", database,
		"--clean", "--if-exists", "--no-owner", "--no-privileges", containerPath,
	); err != nil {
		fmt.Fprintln(stderr, "sidractl: restore failed:", err)
		return 1
	}
	fmt.Fprintln(stdout, "Restore complete.")
	return 0
}

func pruneBackups(dir string, keep int) (int, error) {
	if keep == 0 {
		return 0, nil
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return 0, err
	}
	backups := make([]string, 0, len(entries))
	for _, entry := range entries {
		if !strings.HasPrefix(entry.Name(), "sidra-postgres-") || !(strings.HasSuffix(entry.Name(), ".dump") && !entry.IsDir() || strings.HasSuffix(entry.Name(), ".dir") && entry.IsDir()) {
			continue
		}
		info, err := entry.Info()
		if err != nil {
			return 0, err
		}
		isDirectory := strings.HasSuffix(entry.Name(), ".dir")
		if strings.HasSuffix(entry.Name(), ".dump") && info.Mode().IsRegular() && validBackup(filepath.Join(dir, entry.Name()), false) || isDirectory && info.IsDir() && validBackup(filepath.Join(dir, entry.Name()), true) {
			backups = append(backups, entry.Name())
		}
	}
	sort.Sort(sort.Reverse(sort.StringSlice(backups)))
	removed := 0
	for _, name := range backups[min(keep, len(backups)):] {
		path := filepath.Join(dir, name)
		var removeErr error
		if strings.HasSuffix(name, ".dir") {
			removeErr = os.RemoveAll(path)
		} else {
			removeErr = os.Remove(path)
		}
		if removeErr != nil {
			return removed, removeErr
		}
		removed++
	}
	return removed, nil
}

func runRestore(deployment deploy.Deployment, args []string, stdout, stderr io.Writer) int {
	path, confirmed, err := parseRestoreArgs(args)
	if err != nil {
		fmt.Fprintln(stderr, "sidractl: usage: sidractl restore FILE --yes")
		fmt.Fprintln(stderr, "sidractl:", err)
		return 2
	}
	if !confirmed {
		fmt.Fprintln(stderr, "sidractl: restore replaces the live database; pass --yes to confirm")
		return 2
	}
	info, err := os.Stat(path)
	if err != nil {
		fmt.Fprintln(stderr, "sidractl:", err)
		return 1
	}
	env, err := deploy.LoadEnv(deployment.EnvFile)
	if err != nil {
		fmt.Fprintln(stderr, "sidractl:", err)
		return 1
	}
	if externalPostgres(env) {
		fmt.Fprintln(stderr, "sidractl: restore does not support external PostgreSQL; restore that database separately.")
		return 1
	}
	user, database := deployment.PostgresTarget(env)
	if info.IsDir() {
		return restoreDirectoryBackup(deployment, path, user, database, stdout, stderr)
	}
	file, err := os.Open(path)
	if err != nil {
		fmt.Fprintln(stderr, "sidractl:", err)
		return 1
	}
	defer file.Close()
	command := []string{
		"exec", "-T", "postgres",
		"pg_restore", "-U", user, "-d", database,
		"--clean", "--if-exists", "--no-owner", "--no-privileges",
	}
	fmt.Fprintf(stdout, "Restoring %s into database %q...\n", path, database)
	if err := deployment.RunWithStdin(file, stdout, stderr, command...); err != nil {
		fmt.Fprintln(stderr, "sidractl: restore failed:", err)
		return 1
	}
	fmt.Fprintln(stdout, "Restore complete.")
	return 0
}

func parseRestoreArgs(args []string) (string, bool, error) {
	var path string
	confirmed := false
	endOptions := false
	for _, arg := range args {
		if endOptions {
			if path != "" {
				return "", false, errors.New("restore accepts exactly one backup file")
			}
			path = arg
			continue
		}
		switch arg {
		case "--":
			endOptions = true
		case "--yes":
			if confirmed {
				return "", false, errors.New("--yes may only be specified once")
			}
			confirmed = true
		default:
			if strings.HasPrefix(arg, "-") {
				return "", false, fmt.Errorf("unknown restore option %q", arg)
			}
			if path != "" {
				return "", false, errors.New("restore accepts exactly one backup file")
			}
			path = arg
		}
	}
	if path == "" {
		return "", false, errors.New("a backup file is required")
	}
	return path, confirmed, nil
}

func validateTrustedProxies(env deploy.Env) error {
	return deploy.ValidateTrustedProxies(env.Value("SIDRA_EDGE_TRUSTED_PROXIES", "127.0.0.1/32"))
}

func validProjectName(value string) bool {
	if len(value) == 0 || len(value) > 63 {
		return false
	}
	for index, char := range value {
		valid := char >= 'a' && char <= 'z' || char >= '0' && char <= '9' || char == '-' || char == '_'
		if !valid || index == 0 && (char == '-' || char == '_') {
			return false
		}
	}
	return true
}

func validPort(port int) bool {
	return port >= 1 && port <= 65535
}

func findFreeVoicePortPair(tcpStart, udpStart int) (int, int, error) {
	for tcp, udp := tcpStart, udpStart; tcp <= 65533 && udp <= 65535; tcp, udp = tcp+2, udp+2 {
		tcpListener, err := net.Listen("tcp", net.JoinHostPort("", fmt.Sprint(tcp)))
		if err != nil {
			continue
		}
		udpListener, err := net.ListenPacket("udp", net.JoinHostPort("", fmt.Sprint(udp)))
		_ = tcpListener.Close()
		if err != nil {
			continue
		}
		_ = udpListener.Close()
		return tcp, udp, nil
	}
	return 0, 0, errors.New("no free TCP/UDP voice port pair remains")
}

func writeEnvValue(path, key, value string) error {
	data, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	return os.WriteFile(path, deploy.SetEnvValue(data, key, value), 0o600)
}

func externalPostgres(env deploy.Env) bool {
	if host := env["SIDRA_POSTGRES_HOST"]; host != "" && host != "postgres" {
		return true
	}
	if raw := env["SIDRA_POSTGRES_URL"]; raw != "" {
		parsed, err := url.Parse(raw)
		return err != nil || parsed.Hostname() != "postgres"
	}
	return false
}

func updateEnvTag(path, tag string) error {
	data, err := os.ReadFile(path)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	updated := deploy.SetEnvValue(data, "SIDRA_IMAGE_TAG", tag)
	return os.WriteFile(path, updated, 0o600)
}
