// SPDX-License-Identifier: AGPL-3.0-or-later

package deploy

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"time"
)

// StatePath is the per-deployment file that remembers which image tag is
// running and which one to return to on rollback.
func StatePath(dir string) string {
	return filepath.Join(dir, ".sidractl", "state.json")
}

// State is deliberately small: it is a recovery hint, never the source of
// truth. The Compose project remains authoritative for what is running.
type State struct {
	CurrentTag  string `json:"current_tag"`
	PreviousTag string `json:"previous_tag"`
	UpdatedAt   string `json:"updated_at"`
}

// LoadState returns an empty State when the file does not exist yet.
func LoadState(path string) (State, error) {
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return State{}, nil
	}
	if err != nil {
		return State{}, err
	}
	var state State
	if err := json.Unmarshal(data, &state); err != nil {
		return State{}, err
	}
	return state, nil
}

// SaveState creates the state directory with owner-only permissions and
// replaces the state file atomically.
func SaveState(path string, state State) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	state.UpdatedAt = time.Now().UTC().Format(time.RFC3339)
	data, err := json.MarshalIndent(state, "", "  ")
	if err != nil {
		return err
	}
	data = append(data, '\n')
	temporary := path + ".tmp"
	if err := os.WriteFile(temporary, data, 0o600); err != nil {
		return err
	}
	return os.Rename(temporary, path)
}
