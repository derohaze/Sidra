// SPDX-License-Identifier: AGPL-3.0-or-later

package cli

import (
	"bytes"
	"errors"
	"flag"
	"fmt"
	"hash/fnv"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"

	"github.com/derohaze/sidra/tools/sidractl/internal/deploy"
)

const (
	autoUpgradeDefaultTime = "04:00"
	autoUpgradeWindow      = 30
	autoUpgradeLogName     = "auto-upgrade.log"
)

func runAutoUpgrade(deployment deploy.Deployment, args []string, stdout, stderr io.Writer) int {
	command := "status"
	if len(args) > 0 {
		command, args = args[0], args[1:]
	}
	switch command {
	case "status":
		if len(args) != 0 {
			fmt.Fprintln(stderr, "sidractl: usage: sidractl auto-upgrade status")
			return 2
		}
		return showAutoUpgrade(deployment, stdout, stderr)
	case "on":
		flags := flag.NewFlagSet("auto-upgrade on", flag.ContinueOnError)
		flags.SetOutput(stderr)
		at := flags.String("at", autoUpgradeDefaultTime, "daily start time in the machine's local time zone")
		if err := flags.Parse(args); err != nil || flags.NArg() != 0 {
			return 2
		}
		return enableAutoUpgrade(deployment, *at, stdout, stderr)
	case "off":
		if len(args) != 0 {
			fmt.Fprintln(stderr, "sidractl: usage: sidractl auto-upgrade off")
			return 2
		}
		return disableAutoUpgrade(deployment, stdout, stderr)
	default:
		fmt.Fprintln(stderr, "sidractl: usage: sidractl auto-upgrade [status|on|off]")
		return 2
	}
}

func enableAutoUpgrade(deployment deploy.Deployment, at string, stdout, stderr io.Writer) int {
	if runtime.GOOS != "linux" {
		fmt.Fprintln(stderr, "sidractl: automatic upgrades currently require Linux with cron installed")
		return 1
	}
	start, err := time.Parse("15:04", at)
	if err != nil {
		fmt.Fprintln(stderr, "sidractl: --at must be a local time such as 04:00")
		return 2
	}
	env, err := deploy.LoadEnv(deployment.EnvFile)
	if err != nil {
		fmt.Fprintln(stderr, "sidractl:", err)
		return 1
	}
	domain, err := deploy.NormalizeDomain(env.Value("SIDRA_DOMAIN", ""))
	if err != nil {
		fmt.Fprintln(stderr, "sidractl: SIDRA_DOMAIN:", err)
		return 1
	}
	if err := os.MkdirAll(filepath.Dir(deploy.StatePath(deployment.Dir)), 0o700); err != nil {
		fmt.Fprintln(stderr, "sidractl: could not create upgrade log directory:", err)
		return 1
	}
	binary, err := os.Executable()
	if err != nil {
		fmt.Fprintln(stderr, "sidractl: could not find the sidractl executable:", err)
		return 1
	}
	minute := autoUpgradeMinute(domain, start.Hour()*60+start.Minute())
	entry, key, err := autoUpgradeCronEntry(deployment, binary, minute)
	if err != nil {
		fmt.Fprintln(stderr, "sidractl:", err)
		return 1
	}
	current, err := readCrontab()
	if err != nil {
		fmt.Fprintln(stderr, "sidractl: could not read the current user's crontab:", err)
		return 1
	}
	if err := writeCrontab(replaceAutoUpgradeEntry(current, entry, key)); err != nil {
		fmt.Fprintln(stderr, "sidractl: could not install the automatic upgrade schedule:", err)
		return 1
	}
	when := time.Date(2000, 1, 1, minute/60, minute%60, 0, 0, time.Local).Format("15:04")
	fmt.Fprintf(stdout, "Daily upgrades enabled at %s local time (staggered by domain %s).\n", when, domain)
	fmt.Fprintln(stdout, "sidractl takes a PostgreSQL backup before each upgrade and logs the result under .sidractl/.")
	return 0
}

func disableAutoUpgrade(deployment deploy.Deployment, stdout, stderr io.Writer) int {
	if runtime.GOOS != "linux" {
		fmt.Fprintln(stderr, "sidractl: automatic upgrades currently require Linux with cron installed")
		return 1
	}
	current, err := readCrontab()
	if err != nil {
		fmt.Fprintln(stderr, "sidractl: could not read the current user's crontab:", err)
		return 1
	}
	updated := replaceAutoUpgradeEntry(current, "", autoUpgradeKey(deployment))
	if updated == current {
		fmt.Fprintln(stdout, "Automatic upgrades are already off.")
		return 0
	}
	if err := writeCrontab(updated); err != nil {
		fmt.Fprintln(stderr, "sidractl: could not remove the automatic upgrade schedule:", err)
		return 1
	}
	fmt.Fprintln(stdout, "Automatic upgrades disabled.")
	return 0
}

func showAutoUpgrade(deployment deploy.Deployment, stdout, stderr io.Writer) int {
	if runtime.GOOS != "linux" {
		fmt.Fprintln(stderr, "sidractl: automatic upgrades currently require Linux with cron installed")
		return 1
	}
	current, err := readCrontab()
	if err != nil {
		fmt.Fprintln(stderr, "sidractl: could not read the current user's crontab:", err)
		return 1
	}
	entry := findAutoUpgradeEntry(current, autoUpgradeKey(deployment))
	if entry == "" {
		fmt.Fprintln(stdout, "Automatic upgrades are off.")
		return 0
	}
	fields := strings.Fields(entry)
	fmt.Fprintf(stdout, "Automatic upgrades are on (daily at %s:%s local time).\n", fields[1], fields[0])
	logPath := filepath.Join(deployment.Dir, ".sidractl", autoUpgradeLogName)
	if info, err := os.Stat(logPath); err == nil {
		fmt.Fprintf(stdout, "Last run: %s\n", info.ModTime().Local().Format(time.RFC3339))
		if status := lastAutoUpgradeStatus(logPath); status != "" {
			fmt.Fprintf(stdout, "Last exit: %s\n", status)
			if status != "0" {
				fmt.Fprintf(stderr, "sidractl: the last automatic upgrade failed; inspect %s\n", logPath)
				return 1
			}
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		fmt.Fprintln(stderr, "sidractl: could not inspect upgrade log:", err)
		return 1
	}
	return 0
}

func autoUpgradeCronEntry(deployment deploy.Deployment, binary string, minute int) (entry, key string, err error) {
	if minute < 0 || minute >= 24*60 {
		return "", "", fmt.Errorf("invalid daily schedule minute %d", minute)
	}
	logPath := filepath.Join(deployment.Dir, ".sidractl", autoUpgradeLogName)
	commandPrefix := shellQuote(binary) + " --dir " + shellQuote(deployment.Dir)
	if deployment.Runtime.Name != "" {
		commandPrefix += " --runtime " + shellQuote(deployment.Runtime.Name)
	}
	if deployment.ProjectName != "" {
		commandPrefix += " --project-name " + shellQuote(deployment.ProjectName)
	}
	for _, overlay := range deployment.Overlays {
		commandPrefix += " --overlay " + shellQuote(overlay)
	}
	command := commandPrefix + " backup --keep 7 --jobs 2 >> " + shellQuote(logPath) + " 2>&1 && " +
		commandPrefix + " upgrade --yes >> " + shellQuote(logPath) + " 2>&1; result=$?; echo SIDRA_AUTO_UPGRADE_EXIT=$result >> " +
		shellQuote(logPath) + "; exit $result"
	key = autoUpgradeKey(deployment)
	entry = fmt.Sprintf("%d %d * * * %s # sidractl-auto-upgrade:%s", minute%60, minute/60, command, key)
	return entry, key, nil
}

func autoUpgradeMinute(domain string, startMinute int) int {
	hash := fnv.New32a()
	_, _ = hash.Write([]byte(strings.ToLower(domain)))
	return (startMinute + int(hash.Sum32()%autoUpgradeWindow)) % (24 * 60)
}

func autoUpgradeKey(deployment deploy.Deployment) string {
	hash := fnv.New32a()
	_, _ = hash.Write([]byte(filepath.Clean(deployment.Dir) + "\x00" + deployment.ProjectName))
	return fmt.Sprintf("%08x", hash.Sum32())
}

func replaceAutoUpgradeEntry(current, entry, key string) string {
	marker := "# sidractl-auto-upgrade:" + key
	lines := strings.Split(strings.TrimSuffix(current, "\n"), "\n")
	kept := make([]string, 0, len(lines)+1)
	for _, line := range lines {
		if strings.Contains(line, marker) {
			continue
		}
		if line != "" || current != "" {
			kept = append(kept, line)
		}
	}
	if entry != "" {
		kept = append(kept, entry)
	}
	if len(kept) == 0 {
		return ""
	}
	return strings.Join(kept, "\n") + "\n"
}

func findAutoUpgradeEntry(current, key string) string {
	marker := "# sidractl-auto-upgrade:" + key
	for _, line := range strings.Split(current, "\n") {
		if strings.Contains(line, marker) {
			return line
		}
	}
	return ""
}

func shellQuote(value string) string {
	return "'" + strings.ReplaceAll(value, "'", "'\\''") + "'"
}

func readCrontab() (string, error) {
	output, err := exec.Command("crontab", "-l").CombinedOutput()
	if err != nil {
		if strings.Contains(strings.ToLower(string(output)), "no crontab") {
			return "", nil
		}
		return "", fmt.Errorf("%w: %s", err, strings.TrimSpace(string(output)))
	}
	return string(output), nil
}

func writeCrontab(contents string) error {
	command := exec.Command("crontab", "-")
	command.Stdin = bytes.NewBufferString(contents)
	var output bytes.Buffer
	command.Stdout = &output
	command.Stderr = &output
	if err := command.Run(); err != nil {
		return fmt.Errorf("%w: %s", err, strings.TrimSpace(output.String()))
	}
	return nil
}

func lastAutoUpgradeStatus(path string) string {
	data, err := os.ReadFile(path)
	if err != nil {
		return ""
	}
	marker := "SIDRA_AUTO_UPGRADE_EXIT="
	index := strings.LastIndex(string(data), marker)
	if index < 0 {
		return ""
	}
	value := strings.Fields(string(data[index+len(marker):]))
	if len(value) == 0 {
		return ""
	}
	if _, err := strconv.Atoi(value[0]); err != nil {
		return ""
	}
	return value[0]
}
