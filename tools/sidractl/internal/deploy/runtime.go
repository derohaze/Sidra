// SPDX-License-Identifier: AGPL-3.0-or-later

package deploy

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

// Runtime is the container engine plus the Compose entry point to use.
// Binary is "docker", "podman" or "podman-compose"; Prefix is "compose" for
// engines that expose Compose as a subcommand.
type Runtime struct {
	Name   string
	Binary string
	Prefix []string
}

// Deployment is everything sidractl needs to address one Compose project.
type Deployment struct {
	Dir         string
	EnvFile     string
	Compose     string
	ProjectName string
	Overlays    []string
	Runtime     Runtime
}

// DetectRuntime picks a container engine. preferred may be "", "auto",
// "docker" or "podman".
func DetectRuntime(preferred string) (Runtime, error) {
	switch strings.ToLower(strings.TrimSpace(preferred)) {
	case "", "auto":
		if path, err := exec.LookPath("docker"); err == nil {
			runtime := Runtime{Name: "docker", Binary: path, Prefix: []string{"compose"}}
			if runtime.available() {
				return runtime, nil
			}
		}
		if path, err := exec.LookPath("podman"); err == nil {
			runtime := Runtime{Name: "podman", Binary: path, Prefix: []string{"compose"}}
			if runtime.available() {
				return runtime, nil
			}
			if composePath, composeErr := exec.LookPath("podman-compose"); composeErr == nil {
				return Runtime{Name: "podman-compose", Binary: composePath}, nil
			}
		}
		return Runtime{}, errors.New("neither docker compose nor podman compose is available")
	case "docker":
		path, err := exec.LookPath("docker")
		if err != nil {
			return Runtime{}, errors.New("docker is not on PATH")
		}
		runtime := Runtime{Name: "docker", Binary: path, Prefix: []string{"compose"}}
		if !runtime.available() {
			return Runtime{}, errors.New("docker is installed but the compose plugin is missing")
		}
		return runtime, nil
	case "podman":
		if path, err := exec.LookPath("podman"); err == nil {
			runtime := Runtime{Name: "podman", Binary: path, Prefix: []string{"compose"}}
			if runtime.available() {
				return runtime, nil
			}
		}
		if path, err := exec.LookPath("podman-compose"); err == nil {
			return Runtime{Name: "podman-compose", Binary: path}, nil
		}
		return Runtime{}, errors.New("podman is not on PATH and podman-compose is unavailable")
	default:
		return Runtime{}, fmt.Errorf("unknown runtime %q (use auto, docker or podman)", preferred)
	}
}

func (r Runtime) available() bool {
	args := append(append([]string{}, r.Prefix...), "version")
	return exec.Command(r.Binary, args...).Run() == nil
}

// FindDeploymentDir locates the supported self-hosting Compose directory.
func FindDeploymentDir() (string, error) {
	if configured := os.Getenv("SIDRACTL_DEPLOY_DIR"); configured != "" {
		return filepath.Abs(configured)
	}
	current, err := os.Getwd()
	if err != nil {
		return "", err
	}
	for depth := 0; depth < 6; depth++ {
		for _, candidate := range []string{
			current,
			filepath.Join(current, "deploy", "self-hosting"),
		} {
			if hasComposeFile(candidate) {
				return candidate, nil
			}
		}
		parent := filepath.Dir(current)
		if parent == current {
			break
		}
		current = parent
	}
	defaultInstance, err := DefaultInstance()
	if err != nil {
		return "", err
	}
	if defaultInstance != "" {
		if !hasComposeFile(defaultInstance) {
			return "", fmt.Errorf("saved default instance %s is unavailable; pass --dir or run sidractl use <folder>", defaultInstance)
		}
		return filepath.Abs(defaultInstance)
	}
	return "", errors.New("no self-hosting deployment found; pass --dir or set SIDRACTL_DEPLOY_DIR")
}

// ResolveDeployment validates the directory and builds the execution context.
func ResolveDeployment(dir, runtimeName string, overlays []string, projectNames ...string) (Deployment, error) {
	if dir == "" {
		found, err := FindDeploymentDir()
		if err != nil {
			return Deployment{}, err
		}
		dir = found
	}
	absolute, err := filepath.Abs(dir)
	if err != nil {
		return Deployment{}, err
	}
	compose := ""
	for _, name := range []string{"docker-compose.yml", "compose.yaml", "docker-compose.yaml", "compose.yml"} {
		candidate := filepath.Join(absolute, name)
		if _, err := os.Stat(candidate); err == nil {
			compose = candidate
			break
		}
	}
	if compose == "" {
		return Deployment{}, fmt.Errorf("no docker-compose.yml in %s", absolute)
	}
	resolvedOverlays := make([]string, 0, len(overlays))
	for _, overlay := range overlays {
		if !filepath.IsAbs(overlay) {
			overlay = filepath.Join(absolute, overlay)
		}
		if _, err := os.Stat(overlay); err != nil {
			return Deployment{}, fmt.Errorf("overlay %s: %w", overlay, err)
		}
		resolvedOverlays = append(resolvedOverlays, overlay)
	}
	runtime, err := DetectRuntime(runtimeName)
	if err != nil {
		return Deployment{}, err
	}
	projectName := ""
	if len(projectNames) > 0 {
		projectName = strings.TrimSpace(projectNames[0])
	}
	return Deployment{
		Dir:         absolute,
		EnvFile:     filepath.Join(absolute, ".env"),
		Compose:     compose,
		ProjectName: projectName,
		Overlays:    resolvedOverlays,
		Runtime:     runtime,
	}, nil
}

func hasComposeFile(dir string) bool {
	for _, name := range []string{"docker-compose.yml", "compose.yaml", "docker-compose.yaml", "compose.yml"} {
		if _, err := os.Stat(filepath.Join(dir, name)); err == nil {
			return true
		}
	}
	return false
}

// Args returns the full Compose argument list, including every -f overlay and
// the env file where the runtime supports --env-file.
func (d Deployment) Args(command ...string) []string {
	args := append([]string{}, d.Runtime.Prefix...)
	if d.ProjectName != "" {
		args = append(args, "-p", d.ProjectName)
	}
	args = append(args, "-f", d.Compose)
	for _, overlay := range d.Overlays {
		args = append(args, "-f", overlay)
	}
	if d.Runtime.Name == "docker" || d.Runtime.Name == "podman" {
		args = append(args, "--env-file", d.EnvFile)
	}
	return append(args, command...)
}

func (d Deployment) command(args ...string) *exec.Cmd {
	cmd := exec.Command(d.Runtime.Binary, args...)
	cmd.Dir = d.Dir
	cmd.Env = make([]string, 0, len(os.Environ())+1)
	for _, entry := range os.Environ() {
		name, _, _ := strings.Cut(entry, "=")
		if !strings.EqualFold(name, "PWD") {
			cmd.Env = append(cmd.Env, entry)
		}
	}
	cmd.Env = append(cmd.Env, "PWD="+d.Dir)
	return cmd
}

// Run streams a Compose command's stdout and stderr to the given writers.
func (d Deployment) Run(stdout, stderr io.Writer, command ...string) error {
	cmd := d.command(d.Args(command...)...)
	cmd.Stdout = stdout
	cmd.Stderr = stderr
	cmd.Stdin = os.Stdin
	return cmd.Run()
}

// Output captures stdout; stderr is included in the error for diagnosis.
func (d Deployment) Output(command ...string) (string, error) {
	var stdout, stderr bytes.Buffer
	cmd := d.command(d.Args(command...)...)
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		return "", fmt.Errorf("%s: %w", strings.TrimSpace(stderr.String()), err)
	}
	return stdout.String(), nil
}

// RunWithStdin feeds stdin to a Compose command, used by restore.
func (d Deployment) RunWithStdin(stdin io.Reader, stdout, stderr io.Writer, command ...string) error {
	cmd := d.command(d.Args(command...)...)
	cmd.Stdin = stdin
	cmd.Stdout = stdout
	cmd.Stderr = stderr
	return cmd.Run()
}

// RunToFile streams a Compose custom-format PostgreSQL dump to a temporary file,
// verifies its header, then atomically publishes it without replacing a file.
func (d Deployment) RunToFile(path string, command ...string) error {
	temporary, err := os.CreateTemp(filepath.Dir(path), ".sidra-backup-*.tmp")
	if err != nil {
		return err
	}
	temporaryPath := temporary.Name()
	defer os.Remove(temporaryPath)
	cmd := d.command(d.Args(command...)...)
	cmd.Stdout = temporary
	cmd.Stderr = os.Stderr
	runErr := cmd.Run()
	closeErr := temporary.Close()
	if runErr != nil {
		return runErr
	}
	if closeErr != nil {
		return closeErr
	}
	file, err := os.Open(temporaryPath)
	if err != nil {
		return err
	}
	header := make([]byte, 5)
	_, readErr := io.ReadFull(file, header)
	closeErr = file.Close()
	if readErr != nil || closeErr != nil || string(header) != "PGDMP" {
		return fmt.Errorf("command did not produce a valid PostgreSQL custom-format archive")
	}
	if err := os.Link(temporaryPath, path); err != nil {
		return err
	}
	return nil
}

// PostgresTarget returns the connection details Compose gives the postgres
// service. They are only used by backup and restore.
func (d Deployment) PostgresTarget(env Env) (user, database string) {
	return env.Value("SIDRA_POSTGRES_USERNAME", "sidra"), env.Value("SIDRA_POSTGRES_DATABASE", "sidra")
}
