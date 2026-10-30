// SPDX-License-Identifier: AGPL-3.0-or-later

package deploy

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestRememberInstanceSelectsAndDeduplicatesDeployments(t *testing.T) {
	configDir := t.TempDir()
	if runtime.GOOS == "windows" {
		t.Setenv("APPDATA", configDir)
	} else {
		t.Setenv("XDG_CONFIG_HOME", configDir)
	}
	instanceDir := t.TempDir()
	if err := os.WriteFile(filepath.Join(instanceDir, "docker-compose.yml"), []byte("services: {}\n"), 0o600); err != nil {
		t.Fatal(err)
	}

	if err := RememberInstance(instanceDir); err != nil {
		t.Fatal(err)
	}
	if err := RememberInstance(instanceDir); err != nil {
		t.Fatal(err)
	}
	got, err := DefaultInstance()
	if err != nil {
		t.Fatal(err)
	}
	absolute, err := filepath.Abs(instanceDir)
	if err != nil {
		t.Fatal(err)
	}
	if got != absolute {
		t.Fatalf("DefaultInstance() = %q, want %q", got, absolute)
	}
	registry, err := loadInstanceRegistry(filepath.Join(configDir, "sidractl", "instances.json"))
	if err != nil {
		t.Fatal(err)
	}
	if len(registry.Instances) != 1 || registry.Instances[0] != absolute {
		t.Fatalf("remembered instances = %v, want only %q", registry.Instances, absolute)
	}
}
