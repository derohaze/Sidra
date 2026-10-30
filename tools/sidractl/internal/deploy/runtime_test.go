// SPDX-License-Identifier: AGPL-3.0-or-later

package deploy

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestDeploymentCommandUsesDeploymentDirectoryForPwd(t *testing.T) {
	t.Setenv("PWD", "/caller/directory")
	deploymentDir := t.TempDir()
	command := (Deployment{Dir: deploymentDir}).command("config")

	var pwdEntries []string
	for _, entry := range command.Env {
		if strings.HasPrefix(strings.ToUpper(entry), "PWD=") {
			pwdEntries = append(pwdEntries, entry)
		}
	}
	if len(pwdEntries) != 1 || pwdEntries[0] != "PWD="+deploymentDir {
		t.Fatalf("command PWD entries = %v, want only deployment directory %q", pwdEntries, deploymentDir)
	}
}

func TestRunToFileHelperProcess(t *testing.T) {
	mode := os.Getenv("SIDRA_RUN_TO_FILE_HELPER")
	if mode == "" {
		return
	}
	if mode == "fail" {
		_, _ = os.Stdout.Write([]byte("partial"))
		os.Exit(1)
	}
	if mode == "invalid" {
		_, _ = os.Stdout.Write([]byte("partial"))
		os.Exit(0)
	}
	_, _ = os.Stdout.Write([]byte("PGDMPvalid archive"))
	os.Exit(0)
}

func runToFileTestRuntime(t *testing.T, mode string) Runtime {
	t.Helper()
	t.Setenv("SIDRA_RUN_TO_FILE_HELPER", mode)
	executable, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	return Runtime{Binary: executable, Prefix: []string{"-test.run=TestRunToFileHelperProcess", "--"}}
}

func TestRunToFilePublishesOnlyVerifiedCustomDump(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "backup.dump")
	deployment := Deployment{Dir: dir, Runtime: runToFileTestRuntime(t, "valid")}
	if err := deployment.RunToFile(path, "exec"); err != nil {
		t.Fatal(err)
	}
	contents, err := os.ReadFile(path)
	if err != nil || !strings.HasPrefix(string(contents), "PGDMP") {
		t.Fatalf("published archive = %q, err = %v", contents, err)
	}

	failedPath := filepath.Join(dir, "failed.dump")
	deployment.Runtime = runToFileTestRuntime(t, "fail")
	if err := deployment.RunToFile(failedPath, "exec"); err == nil {
		t.Fatal("failed command unexpectedly published an archive")
	}
	if _, err := os.Stat(failedPath); !os.IsNotExist(err) {
		t.Fatalf("failed archive path remains: %v", err)
	}
}

func TestRunToFileRejectsInvalidArchive(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "backup.dump")
	deployment := Deployment{Dir: dir, Runtime: runToFileTestRuntime(t, "invalid")}
	if err := deployment.RunToFile(path, "exec"); err == nil {
		t.Fatal("invalid archive was published")
	}
	if _, err := os.Stat(path); !os.IsNotExist(err) {
		t.Fatalf("invalid archive path remains: %v", err)
	}
}
