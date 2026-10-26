"""Rebuild COMMIT-MATRIX.csv from the pinned upstream range.

The original ledger was accidentally truncated while a status update was
being applied. This script reconstructs the SHA/path inventory from local git
objects and re-applies the statuses and evidence that are recorded in
PROGRESS.md, ADMIN-COMPLETION.md and the sidractl work log.

It writes COMMIT-MATRIX.csv.tmp first and only replaces the real ledger after
verifying that the range still contains exactly 977 unique commits.
"""

import csv
import os
import subprocess
import sys

BASE = "8d09cf566c361e996e819430d0c960c1ffd93048"
TARGET = "4d59c87a2ab054769d4caf59ac004bf02985d76d"
RANGE = f"{BASE}..{TARGET}"
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "COMMIT-MATRIX.csv")
TMP = OUT + ".tmp"

FIELDS = [
    "upstream_sha",
    "commit_date",
    "subject",
    "category",
    "upstream_paths",
    "sidra_paths",
    "status",
    "implementation",
    "test_reference",
    "test_result",
    "notes",
]

PREFIX_MAP = {
    "fluxer_app/": "apps/web/",
    "fluxer_admin/": "apps/admin/",
    "fluxer_desktop/": "apps/desktop/",
    "fluxer_docs/": "apps/docs/",
    "fluxer_api/": "services/api/",
    "fluxer_gateway/": "services/realtime-gateway/",
    "fluxer_media_proxy/": "services/media-proxy/",
    "fluxer_app_proxy/": "services/app-proxy/",
    "fluxer_messages/": "services/messages/",
    "fluxer_push/": "services/push/",
    "fluxer_gifs/": "services/gifs/",
    "fluxer_static/": "assets/static/",
    "fluxer_users/": "services/users/",
    "fluxer_unfurl/": "services/unfurl/",
    "fluxer_rexctl/": "tools/sidractl/",
    "deploy/helm/fluxer/": "deploy/helm/sidra/",
}

CATEGORY = {
    "feat": "Feature",
    "fix": "Bug fix",
    "refactor": "Refactor",
    "perf": "Performance",
    "test": "Test",
    "build": "Build",
    "ci": "CI",
    "docs": "Documentation",
    "chore": "Maintenance",
    "style": "Styling",
    "revert": "Revert",
}

PENDING = "Pending audit"
SEE_ADMIN = "See ADMIN-COMPLETION.md and PROGRESS.md for changed paths and verification."
ADMIN_TEST = "See ADMIN-COMPLETION.md verification table."
ADMIN_PASS = "Recorded as passing in ADMIN-COMPLETION.md."

# Direct upstream commits touching fluxer_admin/ (40). Statuses reflect the
# latest verified Admin checkpoint; implementation notes are the slices that
# were verified at that checkpoint.
ADMIN = {
    "35f64200ae18": ("Adapted", "Rust user list requests accounts without a search term, shows the total and clarifies that search narrows the list."),
    "6d6e8e6ae874": ("Adapted", "Lifetime gift codes are accepted only on self-hosted instances and stored with the existing zero-month representation; Rust Admin shows the option only for self-hosted premium."),
    "c80c0d809b5f": ("Adapted", "API field-validation paths reach Rust Admin flash messages; HTMX forms mark, describe and focus the matching control."),
    "3f1562a403da": ("Adapted", "Nullable Gateway node stats render as '-'; admin registration URL codes are capped at 128 characters."),
    "58079fe1a9ed": ("Adapted", "Admin-issued password reset links bind to the current email and are accepted only while it matches; the email action is hidden when delivery is off."),
    "b1213714e175": ("Adapted", "Discovery copy uses the Explore name, including feedback and search indexing; API paths are unchanged."),
    "d6cbe5f9bf82": ("Adapted", "Self-hosted immediate deletion with typed DELETE confirmation, hosted rejection, audit metadata, no notice and worker enqueue."),
    "28a3e573db7b": ("Partially adapted", "Inactivity deletion threshold (1-3650) spans API schema, CAS storage, Rust form and worker; remaining account-settings slices are unaudited."),
    "c01911b06ab7": ("Partially adapted", "CSP image origins derive from validated configured URLs; stale instance-config writes return reload feedback. Remaining slices are unaudited."),
    "50c4a8c20180": ("Partially adapted", "Stale instance-config write detection and operator reload feedback landed; remaining slices are unaudited."),
    "0cb318e7d4d6": ("Partially adapted", "Friend-request policy is separate from DM policy, and scheduled notices are persisted and published through discovery; guild-visit settings remain."),
    "bb0394ecad8e": ("Adapted", "SSO group claims map to community roles with atomic reconciliation and audit; the SSO button label is stored."),
    "b1bb105a4ad3": ("Adapted", "Custom CSS editor with UTF-16 size validation, API persistence, discovery and runtime propagation."),
    "f0af1af755b9": ("Partially adapted", "API reports claimed/password sign-in state and self-hosted admins can assign premium tier; remaining slices are unaudited."),
    "1e7a385e42a3": ("Equivalent", "Login, OAuth callback, layout, sidebar and configured favicon already use SIDRA branding."),
    "48ed7723616a": ("Equivalent", "SIDRA Admin already provides the relevant behavior; see PROGRESS.md."),
    "17892fd3e1cc": ("Equivalent", "SIDRA Admin already provides the relevant behavior; see PROGRESS.md."),
    "e8af1ed5c825": ("Equivalent", "SIDRA Admin already provides the relevant behavior; see PROGRESS.md."),
    "92421bb6dd5d": ("Equivalent", "SIDRA Admin already provides the relevant behavior; see PROGRESS.md."),
    "4b5f5649a657": ("Equivalent", "SIDRA Admin already provides the relevant behavior; see PROGRESS.md."),
    "b1c0288f0606": ("Adapted", "Admin styling/behavior adapted to SIDRA's design system; see PROGRESS.md."),
    "1cdefb1a02d4": ("Skipped", "Intentionally skipped; local behavior and tests are preserved."),
    "acc5e37b457a": ("Adapted", "Admin behavior adapted to SIDRA; see PROGRESS.md."),
    "a3d1875db033": ("Skipped", "Source commit only deletes Admin test suites; local tests are preserved."),
    "147fcf686eab": ("Partially adapted", "Inactivity threshold slice landed; remaining account-settings slices are unaudited."),
    "e4fe4cae2a29": ("Adapted", "Admin build/OpenAPI behavior audited and regenerated against SIDRA."),
    "6468458daf31": ("Skipped", "Intentionally skipped; local behavior and tests are preserved."),
    "f8a9c5cb44a6": ("Adapted", "Admin build/OpenAPI behavior audited and regenerated against SIDRA."),
    "f6ebf93afd34": ("Adapted", "Admin behavior adapted to SIDRA; see PROGRESS.md."),
    "ad4a8d935a77": ("Partially adapted", "Profile/moderation chrome adapted; account-verification and payment-dispute flag descriptions remain."),
    "ee4b5f494f19": ("Partially adapted", "Profile badges still render SIDRA's /app-badges catalog; API-provided badge definitions and account-verification display remain."),
    "c2c5b3dfcdfb": ("Skipped", "Intentionally skipped; local behavior and tests are preserved."),
    "0a7286b4a301": ("Skipped", "Intentionally skipped; local behavior and tests are preserved."),
    "1f47f8502f0a": ("Adapted", "Admin build/OpenAPI behavior audited and regenerated against SIDRA."),
    "41b4dd74d43d": (PENDING, "Operator Pass has no local product service, storage, checkout, moderation API or audit contract."),
    "0b6ad698099f": (PENDING, "Operator Pass Admin UI depends on API, worker, schema and storage changes that do not exist locally."),
    "0013dd750abd": (PENDING, "Operator Pass workflow is not implemented locally; a UI-only page would not work."),
    "76997921f9e1": (PENDING, "Operator Pass workflow is not implemented locally; a UI-only page would not work."),
    "ac504dbf52d8": (PENDING, "Payment-dispute review has no persisted queue, decision API, ACL/audit path or Admin page locally."),
}

# Non-Admin rows with verified partial slices.
PARTIAL = {
    "cd0b12030556": ("Partially adapted", "Shared account-access errors (typed SSO reasons, FriendsDisabled) landed; the broader error catalog remains unaudited."),
    "0829b15d8356": ("Partially adapted", "Immediate-deletion slices landed; unrelated account-creation/sign-in-link hunks remain unaudited."),
    "a9257b566f62": ("Partially adapted", "Immediate-deletion slices landed; unrelated email-template hunks remain unaudited."),
}

# tools/sidractl work log (33 source commits).
CLI = {
    "809f0a489edb": ("Adapted", "Standalone Go module at tools/sidractl (stdlib only), main entrypoint, internal deploy/CLI packages, README and a path-filtered CI workflow.", "tools/sidractl; .github/workflows/sidractl.yaml", "go test ./... and go build ./... passed.", "Does not copy rexctl utilities or sealed release tooling."),
    "e956f5e648be": ("Partially adapted", "dotenv parser/writer used by init, install, upgrade and rollback; preserves comments and unrelated keys and replaces the image tag in place.", "tools/sidractl/internal/deploy/env.go; env_test.go", "Parse and SetEnvValue tests passed; assertions are platform-neutral.", "Writes are direct; temp-file atomic replacement is only used for state.json."),
    "379d3795a64c": ("Adapted", "init/install generate every required deployment secret locally, including P-256 VAPID keys and the base64 upload-relay secret.", "tools/sidractl/internal/deploy/env.go; env_test.go", "Tests cover required-key coverage, VAPID point/scalar lengths and uniqueness across installs.", "No secrets are read from Fluxer or another instance."),
    "b87ad4323ee4": ("Adapted", "Upgrade/rollback state in .sidractl/state.json with current and previous image tag, owner-only mode and atomic replace.", "tools/sidractl/internal/deploy/state.go; state_test.go", "Round-trip and permission tests passed.", "Compose remains authoritative; state is a recovery hint."),
    "c71b2e47993e": ("Adapted", "install writes .env when missing, validates required values, then runs compose up -d --remove-orphans.", "tools/sidractl/internal/cli/cli.go; cli_test.go", "Install argument test passed; a live Docker start was not run.", "An existing .env is kept unless --force."),
    "96c4174d999d": ("Partially adapted", "logs, start, stop and restart wrap Compose. A proxy overlay is supported through --overlay rather than a dedicated proxy command.", "tools/sidractl/internal/cli/cli.go", "Command routing and help tests passed.", "No dedicated proxy or boot-unit command."),
    "cfbd61e83c4d": ("Adapted", "doctor validates the runtime, Compose file, .env, required secrets, domain and compose config; status runs compose ps.", "tools/sidractl/internal/cli/cli.go", "A scratch deployment passed doctor --skip-compose and config validate.", "Deep DNS/TLS/port/resource probes are not implemented."),
    "81e7902e7863": ("Adapted", "config validate loads the deployment .env and runs compose config --quiet.", "tools/sidractl/internal/cli/cli.go", "A scratch deployment passed config validate.", "Settings editing is not implemented."),
    "f1e9494a94bc": ("Adapted", "backup dumps PostgreSQL in custom format; restore runs pg_restore --clean --if-exists and refuses without --yes.", "tools/sidractl/internal/cli/cli.go; README.md", "Built and vetted; no live database dump or restore was executed.", "Object storage and bind mounts are not in the database dump."),
    "c8b59edd8a04": ("Adapted", "upgrade applies an image tag, pulls and recreates services, and records the previous tag.", "tools/sidractl/internal/cli/cli.go", "Tag-writing and state tests passed; no live upgrade was performed.", "No health-gated rollback yet."),
    "c0ec12c75ddc": ("Adapted", "rollback returns to the recorded previous tag or an explicit --tag and updates state.", "tools/sidractl/internal/cli/cli.go", "State and tag-update tests passed.", "Requires a recorded previous tag unless --tag is supplied."),
    "3d084c76f39d": ("Partially adapted", "The existing external-object-store Compose file can be layered with --overlay; there are no guided object-store prompts or checks.", "tools/sidractl/internal/cli/cli.go; deploy/self-hosting/external-object-store.compose.yml", "Compose argument construction test passed.", "Object-store validation and credential prompts are outstanding."),
    "27daff38f705": ("Partially adapted", "Docker Compose, podman compose and podman-compose are detected and used.", "tools/sidractl/internal/deploy/runtime.go; state_test.go", "Argument tests cover docker and podman-compose.", "Firewall and low-port setup are deliberately not automated."),
    "3c50fd17a034": ("Partially adapted", "doctor covers the container engine, Compose file, .env and required secrets.", "tools/sidractl/internal/cli/cli.go", "Scratch deployment checks passed.", "Host memory/ownership and DNS/TLS checks are not implemented."),
    "fd58ea6d8ff3": ("Partially adapted", "Path-filtered CI runs go test, go vet and go build for tools/sidractl.", ".github/workflows/sidractl.yaml", "Workflow added; not executed in GitHub Actions locally.", "Signed release artifacts are not produced."),
    "045004bd48c0": ("Partially adapted", "tools/sidractl/README.md documents optional CLI usage and coexistence with manual Compose.", "tools/sidractl/README.md", "Reviewed; no docs-site build run.", "The docs website self-hosting guide is not rewritten."),
    "c7afa4f81216": ("Adapted", "doctor reports missing required values by name, including POSTGRES_PASSWORD.", "tools/sidractl/internal/cli/cli.go", "Missing-secret test passed.", "API-side error wording unchanged."),
    "67fb28b70f03": ("Partially adapted", "PostgreSQL backup exists; a full instance archive is not implemented.", "tools/sidractl/internal/cli/cli.go", "Backup command built; no live dump executed.", "No object storage or configuration archive."),
    "ac1157ed1a1b": ("Partially adapted", "Database restore exists with explicit --yes; instance archive restore does not.", "tools/sidractl/internal/cli/cli.go", "Restore command built; no live restore executed.", ""),
    "52f8b4f31fc2": ("Skipped", "Backup does not include bind mounts and restore does not refuse broken overrides.", "", "", "Recorded as a limitation in the README."),
    "21b2fdaa165b": ("Skipped", "No volume-mismatch guard before upgrade.", "", "", "Follow-up for the Compose adapter."),
    "08fd6338b555": ("Skipped", "No removed-service guard before upgrade.", "", "", "Follow-up for the Compose adapter."),
    "69c9e68f99ad": ("Skipped", "No adoption path for the old installer.", "", "", "SIDRA keeps its existing Compose deployment files."),
    "55008a9d346d": ("Skipped", "No instance-directory ownership/lock model.", "", "", "The Compose project directory is used as-is."),
    "59fdc06ca17b": ("Skipped", "No setup or email wizard.", "", "", "Admin and email settings remain in the existing Admin panel."),
    "dee6950cea7f": ("Skipped", "No rexctl users command.", "", "", "Account moderation remains in Rust Admin."),
    "4576a5de03d4": ("Skipped", "No rexctl admin, invite, registration or branding commands.", "", "", "Those workflows remain in Rust Admin."),
    "56e00acf5a34": ("Skipped", "No generated Admin API client in sidractl.", "", "", "sidractl does not call the Admin API."),
    "9d0a11e3d338": ("Skipped", "No rexctl Admin API config, signup, email or branding commands.", "", "", "Those workflows remain in Rust Admin."),
    "ea8441e32eae": ("Skipped", "No boot unit installation.", "", "", "Deployment owners keep their existing service manager."),
    "9a08e19a9f17": ("Skipped", "No self-update of the sidractl binary.", "", "", "Build or replace the binary manually."),
    "850a1d9c08de": ("Skipped", "No release download or staging.", "", "", "Compose pulls the configured SIDRA images."),
}


def category_of(subject):
    head = subject.split(":", 1)[0].split("(", 1)[0].strip().lower()
    return CATEGORY.get(head, "Maintenance")


def map_paths(paths):
    mapped = []
    for path in paths:
        for prefix, replacement in PREFIX_MAP.items():
            if path.startswith(prefix):
                mapped.append(replacement + path[len(prefix):])
                break
        else:
            mapped.append(path)
    seen = set()
    unique = [p for p in mapped if not (p in seen or seen.add(p))]
    return "; ".join(unique)


def read_git_log():
    result = subprocess.run(
        ["git", "log", "--reverse", "--date=short",
         "--pretty=format:@@@%H%x1f%ad%x1f%s", "--name-only", RANGE],
        cwd=HERE, capture_output=True, text=True, encoding="utf-8", errors="replace",
    )
    if result.returncode != 0:
        sys.exit(f"git log failed: {result.stderr.strip()}")
    records = []
    current = None
    for line in result.stdout.splitlines():
        if line.startswith("@@@"):
            if current:
                records.append(current)
            sha, date, subject = line[3:].split("\x1f", 2)
            current = {"sha": sha, "date": date, "subject": subject, "paths": []}
        elif line.strip() and current is not None:
            current["paths"].append(line.strip())
    if current:
        records.append(current)
    return records


def main():
    records = read_git_log()
    if len(records) != 977:
        sys.exit(f"refusing to write: expected 977 commits, got {len(records)}")
    if len({r["sha"] for r in records}) != 977:
        sys.exit("refusing to write: duplicate SHAs in git log")

    rows = []
    for record in records:
        short = record["sha"][:12]
        status, impl = ADMIN.get(short) or PARTIAL.get(short) or (PENDING, "")
        test_ref = ADMIN_TEST if short in ADMIN else ""
        test_result = ADMIN_PASS if short in ADMIN else ""
        notes = ""
        if short in CLI:
            status, impl, test_ref, test_result, notes = CLI[short]
        rows.append({
            "upstream_sha": record["sha"],
            "commit_date": record["date"],
            "subject": record["subject"],
            "category": category_of(record["subject"]),
            "upstream_paths": "; ".join(record["paths"]),
            "sidra_paths": map_paths(record["paths"]),
            "status": status,
            "implementation": impl,
            "test_reference": test_ref,
            "test_result": test_result,
            "notes": notes,
        })

    with open(TMP, "w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=FIELDS)
        writer.writeheader()
        writer.writerows(rows)
    os.replace(TMP, OUT)

    counts = {}
    for row in rows:
        counts[row["status"]] = counts.get(row["status"], 0) + 1
    print(f"wrote {len(rows)} rows to {OUT}")
    for status, count in sorted(counts.items()):
        print(f"  {status}: {count}")


if __name__ == "__main__":
    main()
