from pathlib import Path
import shutil
import subprocess
import sys


ROOT = Path(__file__).resolve().parent
COMPOSE_FILE = ROOT / ".devcontainer" / "docker-compose.yml"


def main() -> int:
    if shutil.which("docker") is None:
        print("Docker CLI was not found; Sidra services are still running.", file=sys.stderr)
        return 1

    try:
        stop_result = subprocess.run(
            ["docker", "compose", "-f", str(COMPOSE_FILE), "stop"],
            cwd=ROOT,
            check=False,
        )
    except OSError as error:
        print(f"Could not stop Sidra services: {error}", file=sys.stderr)
        return 1

    if stop_result.returncode != 0:
        return stop_result.returncode

    print("Stopped Sidra development services. Containers and data are preserved.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
