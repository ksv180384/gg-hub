"""Look up the public Release images workflow for the exact deployment commit."""

import json
import sys
from http.client import HTTPException
from urllib.request import Request, urlopen


def release_status(repository, sha):
    endpoint = f"https://api.github.com/repos/{repository}/actions/workflows/release.yml/runs"
    request = Request(
        f"{endpoint}?head_sha={sha}&branch=main&per_page=1",
        headers={"Accept": "application/vnd.github+json", "User-Agent": "gg-hub-deploy"},
    )
    try:
        with urlopen(request, timeout=5) as response:
            runs = json.load(response)["workflow_runs"]
        if not runs or runs[0]["head_sha"] != sha:
            return "unknown"
        run = runs[0]
        if run["status"] == "completed":
            return run["conclusion"] or "unknown"
        if run["status"] in {"queued", "in_progress", "waiting", "pending", "requested"}:
            return "active"
    except (OSError, HTTPException, ValueError, KeyError, TypeError):
        pass
    return "unknown"


if __name__ == "__main__":
    print(release_status(*sys.argv[1:]))
