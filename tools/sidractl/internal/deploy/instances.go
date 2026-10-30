// SPDX-License-Identifier: AGPL-3.0-or-later

package deploy

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
)

type instanceRegistry struct {
	Instances []string `json:"instances"`
	Default   string   `json:"default"`
}

func (registry *instanceRegistry) remember(dir string) {
	for _, instance := range registry.Instances {
		if instance == dir {
			registry.Default = dir
			return
		}
	}
	registry.Instances = append(registry.Instances, dir)
	registry.Default = dir
}

func instanceRegistryPath() (string, error) {
	configDir, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(configDir, "sidractl", "instances.json"), nil
}

func loadInstanceRegistry(path string) (instanceRegistry, error) {
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return instanceRegistry{}, nil
	}
	if err != nil {
		return instanceRegistry{}, err
	}
	var registry instanceRegistry
	if err := json.Unmarshal(data, &registry); err != nil {
		return instanceRegistry{}, err
	}
	return registry, nil
}

func saveInstanceRegistry(path string, registry instanceRegistry) error {
	data, err := json.MarshalIndent(registry, "", "  ")
	if err != nil {
		return err
	}
	data = append(data, '\n')
	return writeInstanceRegistry(path, data)
}

func writeInstanceRegistry(path string, data []byte) error {
	directory := filepath.Dir(path)
	if err := os.MkdirAll(directory, 0o700); err != nil {
		return err
	}
	temporary, err := os.CreateTemp(directory, ".instances-*.tmp")
	if err != nil {
		return err
	}
	temporaryPath := temporary.Name()
	defer os.Remove(temporaryPath)
	if _, err := temporary.Write(data); err != nil {
		_ = temporary.Close()
		return err
	}
	if err := temporary.Close(); err != nil {
		return err
	}
	if err := os.Rename(temporaryPath, path); err != nil {
		return err
	}
	return nil
}

// RememberInstance records the installed directory for this OS account and makes it the default.
func RememberInstance(dir string) error {
	absolute, err := filepath.Abs(dir)
	if err != nil {
		return err
	}
	if !hasComposeFile(absolute) {
		return fmt.Errorf("no Compose file in %s", absolute)
	}
	path, err := instanceRegistryPath()
	if err != nil {
		return err
	}
	registry, err := loadInstanceRegistry(path)
	if err != nil {
		return fmt.Errorf("read saved instances: %w", err)
	}
	registry.remember(absolute)
	return saveInstanceRegistry(path, registry)
}

// DefaultInstance returns the selected instance for this OS account, if one exists.
func DefaultInstance() (string, error) {
	path, err := instanceRegistryPath()
	if err != nil {
		return "", err
	}
	registry, err := loadInstanceRegistry(path)
	if err != nil {
		return "", fmt.Errorf("read saved instances: %w", err)
	}
	return registry.Default, nil
}
