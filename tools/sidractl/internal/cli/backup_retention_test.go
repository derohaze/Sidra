// SPDX-License-Identifier: AGPL-3.0-or-later

package cli

import (
	"os"
	"path/filepath"
	"testing"
)

func TestPruneBackupsKeepsNewestSIDRADumpsOnly(t *testing.T) {
	dir := t.TempDir()
	for _, name := range []string{
		"sidra-postgres-20261023-120000.dump",
		"sidra-postgres-20261024-120000.dump",
		"sidra-postgres-20261025-120000.dump",
		"other.dump",
	} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("backup"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Mkdir(filepath.Join(dir, "sidra-postgres-20261026-120000.dir"), 0o700); err != nil {
		t.Fatal(err)
	}

	removed, err := pruneBackups(dir, 2)
	if err != nil {
		t.Fatal(err)
	}
	if removed != 2 {
		t.Fatalf("removed = %d, want 2", removed)
	}
	for _, name := range []string{
		"sidra-postgres-20261023-120000.dump",
		"sidra-postgres-20261024-120000.dump",
	} {
		if _, err := os.Stat(filepath.Join(dir, name)); !os.IsNotExist(err) {
			t.Errorf("older backup %s still exists", name)
		}
	}
	for _, name := range []string{
		"sidra-postgres-20261025-120000.dump",
		"sidra-postgres-20261026-120000.dir",
		"other.dump",
	} {
		if _, err := os.Stat(filepath.Join(dir, name)); err != nil {
			t.Errorf("file %s should remain: %v", name, err)
		}
	}
}

func TestPruneBackupsWithZeroKeepsEveryFile(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "sidra-postgres-20261025-120000.dump")
	if err := os.WriteFile(path, []byte("backup"), 0o600); err != nil {
		t.Fatal(err)
	}

	removed, err := pruneBackups(dir, 0)
	if err != nil {
		t.Fatal(err)
	}
	if removed != 0 {
		t.Fatalf("removed = %d, want 0", removed)
	}
	if _, err := os.Stat(path); err != nil {
		t.Fatalf("backup should remain: %v", err)
	}
}
