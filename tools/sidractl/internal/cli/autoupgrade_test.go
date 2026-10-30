// SPDX-License-Identifier: AGPL-3.0-or-later

package cli

import (
	"strings"
	"testing"

	"github.com/derohaze/sidra/tools/sidractl/internal/deploy"
)

func TestAutoUpgradeMinuteSpreadsDomainsWithinWindow(t *testing.T) {
	base := 4 * 60
	first := autoUpgradeMinute("chat.example.com", base)
	if first < base || first >= base+autoUpgradeWindow {
		t.Fatalf("scheduled minute = %d, want within [%d, %d)", first, base, base+autoUpgradeWindow)
	}
	if got := autoUpgradeMinute("chat.example.com", base); got != first {
		t.Fatalf("same domain schedule changed: %d != %d", got, first)
	}
	if got := autoUpgradeMinute("other.example.com", base); got == first {
		t.Fatalf("domain schedule did not vary: both use minute %d", first)
	}
	if got := autoUpgradeMinute("chat.example.com", 23*60+50); got >= 24*60 {
		t.Fatalf("schedule escaped the daily clock: %d", got)
	}
}

func TestAutoUpgradeCrontabUpdatePreservesOtherDeployments(t *testing.T) {
	deployment := deploy.Deployment{Dir: "/srv/sidra", ProjectName: "sidra-one"}
	key := autoUpgradeKey(deployment)
	current := "# operator job\n1 2 * * * /usr/local/bin/backup\n"
	old := "0 4 * * * old-command # sidractl-auto-upgrade:" + key + "\n"
	updated := replaceAutoUpgradeEntry(current+old, "5 4 * * * new-command # sidractl-auto-upgrade:"+key, key)
	if !strings.Contains(updated, "# operator job") || !strings.Contains(updated, "/usr/local/bin/backup") {
		t.Fatalf("unrelated crontab entries were lost: %q", updated)
	}
	if strings.Contains(updated, "old-command") || strings.Count(updated, "sidractl-auto-upgrade:"+key) != 1 {
		t.Fatalf("schedule was not replaced exactly once: %q", updated)
	}
	if disabled := replaceAutoUpgradeEntry(updated, "", key); strings.Contains(disabled, "sidractl-auto-upgrade:"+key) {
		t.Fatalf("schedule remained after disable: %q", disabled)
	}
}

func TestAutoUpgradeCronEntryBacksUpBeforeUpgrade(t *testing.T) {
	deployment := deploy.Deployment{Dir: "/srv/sidra", ProjectName: "sidra-one", Runtime: deploy.Runtime{Name: "podman"}, Overlays: []string{"/srv/sidra/compose.proxy.yml", "/srv/sidra/compose.monitoring.yml"}}
	entry, _, err := autoUpgradeCronEntry(deployment, "/usr/local/bin/sidractl", 245)
	if err != nil {
		t.Fatal(err)
	}
	backupAt := strings.Index(entry, " backup --keep 7 --jobs 2 ")
	upgradeAt := strings.Index(entry, " upgrade --yes ")
	if backupAt < 0 || upgradeAt < 0 || backupAt > upgradeAt {
		t.Fatalf("cron entry must back up before upgrading: %q", entry)
	}
	if !strings.Contains(entry, "--project-name 'sidra-one'") {
		t.Fatalf("project selection missing from schedule: %q", entry)
	}
	for _, expected := range []string{"--runtime 'podman'", "--overlay '/srv/sidra/compose.proxy.yml'", "--overlay '/srv/sidra/compose.monitoring.yml'"} {
		if !strings.Contains(entry, expected) {
			t.Fatalf("deployment option %q missing from schedule: %q", expected, entry)
		}
	}
	if !strings.Contains(entry, "auto-upgrade.log") || !strings.Contains(entry, "SIDRA_AUTO_UPGRADE_EXIT") {
		t.Fatalf("schedule does not record logs and failure status: %q", entry)
	}
}

func TestAutoUpgradeDisabledOnFreshState(t *testing.T) {
	deployment := deploy.Deployment{Dir: "/srv/sidra", ProjectName: "sidra-one"}
	if entry := findAutoUpgradeEntry("# unrelated\n", autoUpgradeKey(deployment)); entry != "" {
		t.Fatalf("fresh deployment has unexpected auto-upgrade entry: %q", entry)
	}
}
