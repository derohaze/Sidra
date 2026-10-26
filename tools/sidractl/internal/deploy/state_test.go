// SPDX-License-Identifier: AGPL-3.0-or-later

package deploy

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func TestStateRoundTripCreatesOwnerOnlyStorage(t *testing.T) {
	dir := t.TempDir()
	path := StatePath(dir)
	state, err := LoadState(path)
	if err != nil {
		t.Fatal(err)
	}
	if state != (State{}) {
		t.Fatalf("a missing state file must load as empty, got %+v", state)
	}

	want := State{CurrentTag: "v2", PreviousTag: "v1"}
	if err := SaveState(path, want); err != nil {
		t.Fatal(err)
	}
	got, err := LoadState(path)
	if err != nil {
		t.Fatal(err)
	}
	if got.CurrentTag != "v2" || got.PreviousTag != "v1" || got.UpdatedAt == "" {
		t.Fatalf("state did not survive the round trip: %+v", got)
	}

	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	if runtime.GOOS != "windows" && info.Mode().Perm() != 0o600 {
		t.Errorf("state permissions = %o, want 600", info.Mode().Perm())
	}
}

func TestComposeArgsIncludeFilesOverlaysAndEnvFile(t *testing.T) {
	deployment := Deployment{
		Dir:      "/srv/sidra",
		EnvFile:  "/srv/sidra/.env",
		Compose:  "/srv/sidra/docker-compose.yml",
		Overlays: []string{"/srv/sidra/docker-compose.proxy.yml"},
		Runtime:  Runtime{Name: "docker", Binary: "docker", Prefix: []string{"compose"}},
	}
	args := strings.Join(deployment.Args("up", "-d"), " ")
	want := "compose -f /srv/sidra/docker-compose.yml -f /srv/sidra/docker-compose.proxy.yml --env-file /srv/sidra/.env up -d"
	if args != want {
		t.Fatalf("args = %q, want %q", args, want)
	}

	podmanCompose := deployment
	podmanCompose.Runtime = Runtime{Name: "podman-compose", Binary: "podman-compose"}
	if args := strings.Join(podmanCompose.Args("ps"), " "); strings.Contains(args, "--env-file") {
		t.Fatalf("podman-compose relies on .env in the project directory, got %q", args)
	}
}

func TestResolveDeploymentRequiresAComposeFileAndExistingOverlay(t *testing.T) {
	dir := t.TempDir()
	if _, err := ResolveDeployment(dir, "docker", nil); err == nil {
		t.Fatal("a directory without a Compose file must be rejected")
	}
	if err := os.WriteFile(filepath.Join(dir, "docker-compose.yml"), []byte("services: {}\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := ResolveDeployment(dir, "docker", []string{"missing.yml"}); err == nil {
		t.Fatal("a missing overlay must be rejected")
	}
}

func TestPostgresTargetUsesComposeDefaults(t *testing.T) {
	deployment := Deployment{}
	user, database := deployment.PostgresTarget(Env{})
	if user != "sidra" || database != "sidra" {
		t.Fatalf("defaults = %q/%q", user, database)
	}
	user, database = deployment.PostgresTarget(Env{
		"SIDRA_POSTGRES_USERNAME": "custom",
		"SIDRA_POSTGRES_DATABASE": "db",
	})
	if user != "custom" || database != "db" {
		t.Fatalf("configured target = %q/%q", user, database)
	}
}
