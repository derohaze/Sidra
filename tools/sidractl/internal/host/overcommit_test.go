// SPDX-License-Identifier: AGPL-3.0-or-later

package host

import (
	"os"
	"path/filepath"
	"testing"
)

func TestMemoryOvercommitEnabledReadsKernelSetting(t *testing.T) {
	path := filepath.Join(t.TempDir(), "overcommit_memory")
	if err := os.WriteFile(path, []byte("1\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	value, err := memoryOvercommitEnabledAt(path)
	if err != nil || !value {
		t.Fatalf("parseMemoryOvercommitValue() = %t, %v; want true, nil", value, err)
	}
}

func TestParseMemoryOvercommitValue(t *testing.T) {
	tests := []struct {
		name  string
		value string
		want  bool
	}{
		{name: "always", value: "1\n", want: true},
		{name: "heuristic", value: "0\n"},
		{name: "strict", value: "2\n"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			got, err := parseMemoryOvercommitValue([]byte(test.value))
			if err != nil || got != test.want {
				t.Fatalf("parseMemoryOvercommitValue() = %t, %v; want %t, nil", got, err, test.want)
			}
		})
	}
}
