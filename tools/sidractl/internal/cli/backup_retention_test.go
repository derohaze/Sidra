// SPDX-License-Identifier: AGPL-3.0-or-later

package cli

import (
	"os"
	"path/filepath"
	"sync"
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
		if err := os.WriteFile(filepath.Join(dir, name), []byte("PGDMPbackup"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	archiveDir := filepath.Join(dir, "sidra-postgres-20261026-120000.dir")
	if err := os.Mkdir(archiveDir, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(archiveDir, "toc.dat"), []byte("toc"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "sidra-postgres-partial.dump"), []byte("partial"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(filepath.Join(dir, "sidra-postgres-partial.dir"), 0o700); err != nil {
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
		"sidra-postgres-partial.dump",
		"sidra-postgres-partial.dir",
	} {
		if _, err := os.Stat(filepath.Join(dir, name)); err != nil {
			t.Errorf("file %s should remain: %v", name, err)
		}
	}
}

func TestPruneBackupsWithZeroKeepsEveryFile(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "sidra-postgres-20261025-120000.dump")
	if err := os.WriteFile(path, []byte("PGDMPbackup"), 0o600); err != nil {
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

func TestBackupRunIDsAreUniqueAcrossConcurrentRuns(t *testing.T) {
	const count = 64
	ids := make(chan string, count)
	var wait sync.WaitGroup
	for range count {
		wait.Add(1)
		go func() {
			defer wait.Done()
			id, err := backupRunID()
			if err != nil {
				t.Errorf("create backup id: %v", err)
				return
			}
			ids <- id
		}()
	}
	wait.Wait()
	close(ids)
	seen := make(map[string]struct{}, count)
	for id := range ids {
		if _, exists := seen[id]; exists {
			t.Fatalf("duplicate backup run id %q", id)
		}
		seen[id] = struct{}{}
	}
	if len(seen) != count {
		t.Fatalf("got %d backup run IDs, want %d", len(seen), count)
	}
}

func TestIncompleteDirectoryBackupIsNotPublishedAndOldBackupRemains(t *testing.T) {
	dir := t.TempDir()
	oldBackup := filepath.Join(dir, "sidra-postgres-old.dir")
	if err := os.Mkdir(oldBackup, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(oldBackup, "toc.dat"), []byte("old toc"), 0o600); err != nil {
		t.Fatal(err)
	}
	staged := filepath.Join(dir, ".stage")
	if err := os.Mkdir(staged, 0o700); err != nil {
		t.Fatal(err)
	}
	final := filepath.Join(dir, "sidra-postgres-new.dir")
	if err := publishDirectoryBackup(staged, final); err == nil {
		t.Fatal("incomplete directory backup was published")
	}
	if _, err := os.Stat(final); !os.IsNotExist(err) {
		t.Fatalf("partial final backup exists: %v", err)
	}
	if !validDirectoryBackup(oldBackup) {
		t.Fatal("previous complete backup was lost")
	}
	if _, err := os.Stat(filepath.Join(dir, ".stage")); err != nil {
		t.Fatalf("staged data should remain available for caller cleanup: %v", err)
	}
}
