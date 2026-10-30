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
	commands := []string{"init", "install", "doctor", "status", "logs", "start", "stop", "restart", "upgrade", "rollback", "backup", "auto-upgrade", "restore", "search", "config", "use"}
	_, stdout, _ := run(t, "help")
	for _, command := range commands {
		if !strings.Contains(stdout, "  "+command) {
			t.Errorf("help does not list %s", command)
		}
	}
}

func TestUseSelectsInstanceWithoutContainerRuntime(t *testing.T) {
	configDir := t.TempDir()
	if runtime.GOOS == "windows" {
		t.Setenv("APPDATA", configDir)
	} else {
		t.Setenv("XDG_CONFIG_HOME", configDir)
	}
	t.Setenv("SIDRACTL_DEPLOY_DIR", "")
	instanceDir := t.TempDir()
	if err := os.WriteFile(filepath.Join(instanceDir, "docker-compose.yml"), []byte("services: {}\n"), 0o600); err != nil {
		t.Fatal(err)
	}

	code, stdout, stderr := run(t, "use", instanceDir)
	if code != 0 || stderr != "" || !strings.Contains(stdout, "by default for this account") {
		t.Fatalf("use: code=%d stdout=%q stderr=%q", code, stdout, stderr)
	}
	selected, err := deploy.DefaultInstance()
	if err != nil {
		t.Fatal(err)
	}
	absolute, err := filepath.Abs(instanceDir)
	if err != nil {
		t.Fatal(err)
	}
	if selected != absolute {
		t.Fatalf("selected instance = %q, want %q", selected, absolute)
	}
}

func TestParseRestoreArgs(t *testing.T) {
	tests := []struct {
		name      string
		args      []string
		path      string
		confirmed bool
		wantErr   bool
	}{
		{name: "documented order", args: []string{"./backup.dump", "--yes"}, path: "./backup.dump", confirmed: true},
		{name: "confirmation first", args: []string{"--yes", "./backup.dump"}, path: "./backup.dump", confirmed: true},
		{name: "missing confirmation", args: []string{"./backup.dump"}, path: "./backup.dump"},
		{name: "extra file", args: []string{"./backup.dump", "--yes", "extra.dump"}, wantErr: true},
		{name: "unknown option", args: []string{"./backup.dump", "--force"}, wantErr: true},
		{name: "duplicate confirmation", args: []string{"./backup.dump", "--yes", "--yes"}, wantErr: true},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			path, confirmed, err := parseRestoreArgs(test.args)
			if (err != nil) != test.wantErr {
				t.Fatalf("parseRestoreArgs() error = %v, wantErr %t", err, test.wantErr)
			}
			if err == nil && (path != test.path || confirmed != test.confirmed) {
				t.Fatalf("parseRestoreArgs() = (%q, %t), want (%q, %t)", path, confirmed, test.path, test.confirmed)
			}
		})
	}
}

func TestTrustedProxyValidationUsesRuntimeSetting(t *testing.T) {
	if err := validateTrustedProxies(deploy.Env{
		"SIDRA_EDGE_TRUSTED_PROXIES":  "10.0.0.0/8",
		"FLUXER_EDGE_TRUSTED_PROXIES": "not-an-address",
	}); err != nil {
		t.Fatalf("valid runtime proxy setting was rejected: %v", err)
	}
	if err := validateTrustedProxies(deploy.Env{
		"SIDRA_EDGE_TRUSTED_PROXIES":  "not-an-address",
		"FLUXER_EDGE_TRUSTED_PROXIES": "10.0.0.0/8",
	}); err == nil {
		t.Fatal("invalid runtime proxy setting was accepted")
	}
}

func TestSidractlComposeHelper(t *testing.T) {
	if os.Getenv("SIDRACTL_HELPER_PROCESS") != "1" {
		return
	}
	for _, arg := range os.Args {
		if arg == os.Getenv("SIDRACTL_HELPER_FAIL_ON") && arg != "" {
			os.Exit(1)
		}
	}
	os.Exit(0)
}

func TestUpgradeFailureKeepsRollbackState(t *testing.T) {
	dir := t.TempDir()
	envPath := filepath.Join(dir, ".env")
	if err := os.WriteFile(envPath, []byte("SIDRA_IMAGE_TAG=v1\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	statePath := deploy.StatePath(dir)
	if err := deploy.SaveState(statePath, deploy.State{CurrentTag: "v1"}); err != nil {
		t.Fatal(err)
	}
	deployment := deploy.Deployment{
		Dir: dir, EnvFile: envPath, Compose: filepath.Join(dir, "compose.yml"),
		Runtime: deploy.Runtime{
			Name:   "test",
			Binary: os.Args[0],
			Prefix: []string{"-test.run=TestSidractlComposeHelper", "--"},
		},
	}
	t.Setenv("SIDRACTL_HELPER_PROCESS", "1")
	t.Setenv("SIDRACTL_HELPER_FAIL_ON", "pull")
	var out, errOut bytes.Buffer
	code := runUpgrade(deployment, []string{"--tag", "v2"}, &out, &errOut)
	stderr := errOut.String()
	if code != 1 || !strings.Contains(stderr, "pull failed") {
		t.Fatalf("failed upgrade: code=%d stderr=%q", code, stderr)
	}
	state, err := deploy.LoadState(statePath)
	if err != nil {
		t.Fatal(err)
	}
	if state.PreviousTag != "v1" || state.CurrentTag != "v2" {
		t.Fatalf("rollback state = %#v, want previous v1 and current v2", state)
	}
	env, err := deploy.LoadEnv(envPath)
	if err != nil {
		t.Fatal(err)
	}
	if env.Value("SIDRA_IMAGE_TAG", "") != "v2" {
		t.Fatalf("image tag after failed upgrade = %q, want v2", env.Value("SIDRA_IMAGE_TAG", ""))
	}

	t.Setenv("SIDRACTL_HELPER_FAIL_ON", "")
	out.Reset()
	errOut.Reset()
	code = runRollback(deployment, []string{"--no-pull"}, &out, &errOut)
	stderr = errOut.String()
	if code != 0 {
		t.Fatalf("rollback after failed upgrade: code=%d stderr=%q", code, stderr)
	}
	env, err = deploy.LoadEnv(envPath)
	if err != nil {
		t.Fatal(err)
	}
	if env.Value("SIDRA_IMAGE_TAG", "") != "v1" {
		t.Fatalf("image tag after rollback = %q, want v1", env.Value("SIDRA_IMAGE_TAG", ""))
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
