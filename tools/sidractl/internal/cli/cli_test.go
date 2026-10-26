// SPDX-License-Identifier: AGPL-3.0-or-later

package cli

import (
	"bytes"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/derohaze/sidra/tools/sidractl/internal/deploy"
)

func run(t *testing.T, args ...string) (code int, stdout, stderr string) {
	t.Helper()
	var out, errOut bytes.Buffer
	code = Run(args, &out, &errOut)
	return code, out.String(), errOut.String()
}

func TestVersionAndHelpDoNotNeedADeployment(t *testing.T) {
	code, stdout, _ := run(t, "version")
	if code != 0 || !strings.Contains(stdout, "sidractl") {
		t.Fatalf("version: code=%d stdout=%q", code, stdout)
	}
	code, stdout, _ = run(t, "help")
	if code != 0 || !strings.Contains(stdout, "doctor") {
		t.Fatalf("help: code=%d stdout=%q", code, stdout)
	}
}

func TestExternalPostgresDetection(t *testing.T) {
	tests := []struct {
		name string
		env  deploy.Env
		want bool
	}{
		{name: "bundled default", env: deploy.Env{}, want: false},
		{name: "bundled host", env: deploy.Env{"SIDRA_POSTGRES_HOST": "postgres"}, want: false},
		{name: "external host", env: deploy.Env{"SIDRA_POSTGRES_HOST": "db.example.com"}, want: true},
		{name: "bundled url", env: deploy.Env{"SIDRA_POSTGRES_URL": "postgres://sidra:secret@postgres:5432/sidra"}, want: false},
		{name: "external url", env: deploy.Env{"SIDRA_POSTGRES_URL": "postgres://sidra:secret@db.example.com:5432/sidra"}, want: true},
		{name: "invalid url", env: deploy.Env{"SIDRA_POSTGRES_URL": "not a database url"}, want: true},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if got := externalPostgres(test.env); got != test.want {
				t.Fatalf("externalPostgres() = %t, want %t", got, test.want)
			}
		})
	}
}

func TestDocumentedCommandsAreRouted(t *testing.T) {
	commands := []string{"init", "install", "doctor", "status", "logs", "start", "stop", "restart", "upgrade", "rollback", "backup", "restore", "search", "config"}
	_, stdout, _ := run(t, "help")
	for _, command := range commands {
		if !strings.Contains(stdout, "  "+command) {
			t.Errorf("help does not list %s", command)
		}
	}
}

func TestInitWritesASecretEnvAndRefusesToOverwriteIt(t *testing.T) {
	dir := t.TempDir()
	code, _, stderr := run(t, "--dir", dir, "init", "--domain", "chat.example.com")
	if code != 0 {
		t.Fatalf("init failed: %s", stderr)
	}
	envPath := filepath.Join(dir, ".env")
	data, err := os.ReadFile(envPath)
	if err != nil {
		t.Fatal(err)
	}
	env := deploy.ParseEnv(data)
	if missing := env.MissingRequired(); len(missing) > 0 {
		t.Fatalf("generated env is missing: %v", missing)
	}
	info, err := os.Stat(envPath)
	if err != nil {
		t.Fatal(err)
	}
	if runtime.GOOS != "windows" && info.Mode().Perm() != 0o600 {
		t.Errorf(".env permissions = %o, want 600", info.Mode().Perm())
	}

	before := string(data)
	code, _, stderr = run(t, "--dir", dir, "init", "--domain", "other.example.com")
	if code != 1 || !strings.Contains(stderr, "already exists") {
		t.Fatalf("second init: code=%d stderr=%q", code, stderr)
	}
	after, err := os.ReadFile(envPath)
	if err != nil {
		t.Fatal(err)
	}
	if string(after) != before {
		t.Fatal("a refused init must not modify the existing .env")
	}
}

func TestInitRejectsAURLAsDomain(t *testing.T) {
	dir := t.TempDir()
	code, _, stderr := run(t, "--dir", dir, "init", "--domain", "https://chat.example.com")
	if code != 1 || !strings.Contains(stderr, "bare hostname") {
		t.Fatalf("code=%d stderr=%q", code, stderr)
	}
	if _, err := os.Stat(filepath.Join(dir, ".env")); !os.IsNotExist(err) {
		t.Fatal("a rejected init must not create .env")
	}
}

func TestInstallNeedsADomainBeforeItStarts(t *testing.T) {
	dir := t.TempDir()
	code, _, stderr := run(t, "--dir", dir, "install")
	if code != 2 || !strings.Contains(stderr, "needs --domain") {
		t.Fatalf("code=%d stderr=%q", code, stderr)
	}
}

func TestUnknownCommandIsRejected(t *testing.T) {
	code, _, stderr := run(t, "frobnicate")
	if code != 2 || !strings.Contains(stderr, "unknown command") {
		t.Fatalf("code=%d stderr=%q", code, stderr)
	}
}

func TestUpdateEnvTagKeepsOtherSettings(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, ".env")
	if err := os.WriteFile(path, []byte("SIDRA_DOMAIN=chat.example.com\nSIDRA_IMAGE_TAG=v1\nPOSTGRES_PASSWORD=secret\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := updateEnvTag(path, "v2"); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	env := deploy.ParseEnv(data)
	if env["SIDRA_IMAGE_TAG"] != "v2" {
		t.Errorf("tag = %q", env["SIDRA_IMAGE_TAG"])
	}
	if env["SIDRA_DOMAIN"] != "chat.example.com" || env["POSTGRES_PASSWORD"] != "secret" {
		t.Error("unrelated settings were lost")
	}
}
