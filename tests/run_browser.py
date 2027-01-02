"""Run the same isolated browser suites locally and in GitHub Actions."""
import os
from pathlib import Path
import subprocess
import sys

SUITES = (
    "quick", "name_columns", "pickers", "operations", "guards", "scenarios",
    "regression", "content", "content_live", "flows", "edges", "round2",
    "membership_admin", "deadlines", "login_return",
)


def main():
    root = Path(os.getenv("UX_OUT", "ux-results/regression"))
    failed = []
    for suite in SUITES:
        print(f"Testing {suite}", flush=True)
        folder = root / suite
        folder.mkdir(parents=True, exist_ok=True)
        result = subprocess.run(
            [sys.executable, "-B", f"tests/ux_{suite}.py"],
            env=dict(os.environ, UX_OUT=str(folder), PYTHONUTF8="1"),
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        )
        (folder / "test.log").write_bytes(result.stdout)
        print(result.stdout.decode("utf-8", errors="replace"), flush=True)
        if result.returncode:
            failed.append(suite)
    if failed:
        sys.exit("Failed browser suites: " + ", ".join(failed))


if __name__ == "__main__":
    main()
