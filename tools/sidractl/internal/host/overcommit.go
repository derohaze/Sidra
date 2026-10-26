// SPDX-License-Identifier: AGPL-3.0-or-later

package host

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"runtime"
	"strconv"
	"strings"
)

const (
	memoryOvercommitPath = "/proc/sys/vm/overcommit_memory"
	OvercommitSetting    = "vm.overcommit_memory = 1"
	OvercommitFile       = "/etc/sysctl.d/61-sidra-overcommit.conf"
)

func MemoryOvercommitEnabled() (bool, error) {
	if runtime.GOOS != "linux" {
		return false, fmt.Errorf("memory overcommit is only available on Linux")
	}
	return memoryOvercommitEnabledAt(memoryOvercommitPath)
}

func memoryOvercommitEnabledAt(path string) (bool, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return false, err
	}
	return parseMemoryOvercommitValue(data)
}

func parseMemoryOvercommitValue(data []byte) (bool, error) {
	value, err := strconv.Atoi(strings.TrimSpace(string(data)))
	if err != nil {
		return false, fmt.Errorf("invalid value: %w", err)
	}
	return value == 1, nil
}

func EnableMemoryOvercommit(ctx context.Context) error {
	if runtime.GOOS != "linux" {
		return fmt.Errorf("memory overcommit is only available on Linux")
	}
	if err := os.WriteFile(OvercommitFile, []byte(OvercommitSetting+"\n"), 0o644); err != nil {
		return fmt.Errorf("write %s (run sidractl with sudo): %w", OvercommitFile, err)
	}
	output, err := exec.CommandContext(ctx, "sysctl", "-p", OvercommitFile).CombinedOutput()
	if err != nil {
		return fmt.Errorf("apply %s: %w: %s", OvercommitFile, err, strings.TrimSpace(string(output)))
	}
	return nil
}
