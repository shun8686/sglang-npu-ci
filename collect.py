"""Generate a static seven-run snapshot. Requires gh and Python 3.11."""
import json
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

BASE = "repos/sgl-project/sglang/actions/"


def api(path):
    return json.loads(subprocess.check_output(["gh", "api", BASE + path]))


def collect():
    runs = api("workflows/nightly-test-npu.yml/runs?event=schedule&branch=main&per_page=7")
    for r in runs["workflow_runs"]:
        jobs = []
        for page in range(1, 101):
            part = api(f"runs/{r['id']}/jobs?filter=latest&per_page=100&page={page}")
            jobs.extend([j[k] for k in ("id", "name", "conclusion", "status", "started_at",
                                         "completed_at")] for j in part["jobs"])
            if len(jobs) >= part["total_count"]:
                break
            if not part["jobs"]:
                raise RuntimeError("Incomplete pagination")
        if not jobs or len({j[0] for j in jobs}) != part["total_count"]:
            raise RuntimeError("Inconsistent job list")
        yield dict(id=r["id"], date=r["created_at"], sha=r["head_sha"],
                   result=r["conclusion"], attempt=r["run_attempt"], jobs=jobs)


def normalize(run):
    tests = []
    for jid, name, result, status, start, end in run.pop("jobs"):
        if not name.startswith(("nightly-", "multi-node")) or " / " not in name:
            continue
        key = name.split(" / ")[-1]
        group = ("多机" if name.startswith("multi-node") else
                 "A5" if "-a5" in key else "A3" if "-a3" in key else "其他")
        minutes = None
        if start and end:
            minutes = round((datetime.fromisoformat(end)-datetime.fromisoformat(start)).total_seconds()/60)
        tests.append([jid, key, result or status, group, minutes])
    if run["result"] == "success" and not tests:
        raise ValueError("Check job naming rules")
    return dict(**run, tests=tests)


if __name__ == "__main__":
    raw = ([json.loads(p.read_bytes()) for p in sorted(Path(".").glob("night-*.json"))]
           if "--sample" in sys.argv else collect())
    data = sorted(map(normalize, raw), key=lambda r: r["date"])
    if not data:
        raise ValueError("No scheduled runs")
    stamp = datetime.now(timezone.utc).isoformat() if "--sample" not in sys.argv else "2026-12-26T03:12:00Z"
    Path("site/data.js").write_text("const runs=" + json.dumps(data, ensure_ascii=False)
        + ";const stamp=" + json.dumps(stamp) + ";", encoding="utf8")
    for r in data:
        print(r["date"], len(r["tests"]), sum(t[2]=="success" for t in r["tests"]))
