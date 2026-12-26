"""Generate a static 90-run snapshot. Requires gh and Python 3.11."""
from concurrent.futures import ThreadPoolExecutor
import json
from insights import elapsed, enrich_pr, archive_metrics
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

BASE = "repos/sgl-project/sglang/actions/"


def api(path, repo="sglang"):
    url = BASE.replace("/sglang/", f"/{repo}/") + path
    for attempt in range(3):
        try:
            return json.loads(subprocess.check_output(["gh", "api", url], timeout=45))
        except subprocess.SubprocessError:
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)


def jobs_for(run_id, first=False):
    endpoint = f"runs/{run_id}/" + ("attempts/1/" if first else "") + "jobs"
    jobs = []
    for page in range(1, 101):
        part = api(f"{endpoint}?per_page=100&page={page}")
        jobs.extend([j[k] for k in ("id", "name", "conclusion", "status", "started_at",
                                     "completed_at", "created_at")] for j in part["jobs"])
        if len(jobs) >= part["total_count"]:
            break
        if not part["jobs"]:
            raise RuntimeError("Incomplete pagination")
    if len({j[0] for j in jobs}) != part["total_count"]:
        raise RuntimeError("Inconsistent job list")
    return jobs


def snapshot(r):
    run = dict(id=r["id"], date=r["created_at"], sha=r["head_sha"],
               result=r["conclusion"], attempt=r["run_attempt"])
    latest = jobs_for(r["id"])
    if run["attempt"] > 1:
        run["first"] = normalize(dict(run, result=None, jobs=jobs_for(r["id"], True)))["tests"]
    return normalize(dict(run, jobs=latest))


def collect():
    runs = api("workflows/nightly-test-npu.yml/runs?event=schedule&branch=main&per_page=90")
    cache = Path(".history")
    cache.mkdir(exist_ok=True)

    def fetch(r):
        path = cache / f"{r['id']}.json"
        if path.exists() and r["conclusion"]:
            saved = json.loads(path.read_bytes())
            if "created" in saved["run"] and saved["updated"] == r["updated_at"] and saved["run"]["attempt"] == r["run_attempt"]:
                return saved["run"]
        run = snapshot(r)
        if r["conclusion"] and run["tests"]:
            path.write_text(json.dumps(dict(updated=r["updated_at"], run=run)), encoding="utf8")
        return run

    with ThreadPoolExecutor(max_workers=3) as pool:
        data = list(pool.map(fetch, runs["workflow_runs"]))
    keep = {str(r["id"]) for r in data}
    for path in cache.glob("*.json"):
        if path.stem.isdigit() and path.stem not in keep:
            path.unlink()
    return data


def normalize(run):
    tests = []
    waits, created = {}, {}
    for jid, name, result, status, start, end, *rest in run.pop("jobs"):
        if not name.startswith(("nightly-", "multi-node")) or " / " not in name:
            continue
        parent, key = name.rsplit(" / ", 1)
        if key == "run" or key.startswith("run ("):
            key = parent + key[3:]
        group = ("多机" if name.startswith("multi-node") else
                 "A5" if "-a5" in key else "A3" if "-a3" in key else "其他")
        minutes = None
        if start and end:
            minutes = round((datetime.fromisoformat(end)-datetime.fromisoformat(start)).total_seconds()/60)
        if rest and (result or status) not in ("skipped", "cancelled"):
            created[str(jid)] = rest[0]
            waits[str(jid)] = elapsed(rest[0], start)
        tests.append([jid, key, result or status, group, minutes])
    if len({t[0] for t in tests}) != len(tests):
        raise ValueError("Duplicate job ids")
    repeated = {t[1] for t in tests if sum(x[1] == t[1] for x in tests) > 1}
    for t in tests:
        if t[1] in repeated:
            t[1] += f" [id {t[0]}]"

    if run["result"] == "success" and not tests:
        raise ValueError("Check job naming rules")
    if len({t[1] for t in tests}) != len(tests):
        raise ValueError('Duplicate job names')
    return dict(**run, tests=tests, waits=waits, created=created)




# Workflow, event, number of runs, repository.
SOURCES = {
    "pr": ("pr-test-npu", "pull_request", 100, "sglang"),
    "daily": ("nightly-pr-test-npu", "schedule", 14, "sglang"),
    "image": ("release-docker-npu-nightly", "schedule", 14, "sglang"),
    "release": ("release-docker-npu", "push", 10, "sglang"),
    "coverage": ("coverage-collection-npu", "schedule", 14, "sglang"),
    "kernel": ("daily-test-kernels", "schedule", 14, "sgl-kernel-npu"),
}


def summary(key):
    name, event, limit, repo = SOURCES[key]
    path = f"workflows/{name}.yml/runs?event={event}&per_page={limit}"
    if event == "schedule":
        path += "&branch=main"
    try:
        items = api(path, repo)["workflow_runs"]
        return [dict(id=r["id"], date=r["created_at"], sha=r["head_sha"][:8],
                     seconds=elapsed(r["created_at"],r.get("updated_at")) if r.get("updated_at") and r["conclusion"] else None,
                     result=r["conclusion"] or r["status"], attempt=r["run_attempt"],
                     pr=(r["pull_requests"] or [{}])[0].get("number") if key == "pr" else None)
                for r in items]
    except (subprocess.SubprocessError, KeyError, ValueError, TypeError) as error:
        print(f"::warning::{key} unavailable: {type(error).__name__}")
        return None


def overview():
    with ThreadPoolExecutor(max_workers=3) as pool:
        return dict(zip(SOURCES, pool.map(summary, SOURCES)))


if __name__ == "__main__":
    raw = ([json.loads(p.read_bytes()) for p in sorted(Path(".").glob("night-*.json"))]
           if "--sample" in sys.argv else collect())
    data = sorted((normalize(r) if "jobs" in r else r for r in raw), key=lambda r: r["date"])
    if not data:
        raise ValueError("No scheduled runs")
    from versions import enrich
    from reporting import publish
    if '--sample' not in sys.argv:
        enrich(data)
    from metrics import measurements
    from signals_ci import signals
    hints = {} if '--sample' in sys.argv else signals(data)
    samples = {} if '--sample' in sys.argv else measurements(data, api)
    feeds = {} if "--sample" in sys.argv else overview()
    if feeds and not any(feeds.values()):
        raise RuntimeError('All workflow feeds unavailable. Keep previous deployment.')
    if feeds.get("pr"):
        enrich_pr(feeds["pr"], api, jobs_for)
    if samples:
        archive_metrics(data, samples)
    publish(data, samples)
    stamp = datetime.now(timezone.utc).isoformat() if "--sample" not in sys.argv else "2026-12-26T03:12:00Z"
    from inventory import collect_extra
    from english import build_english
    extra = {} if "--sample" in sys.argv else collect_extra(data)
    snapshot = dict(archive=data, stamp=stamp, feeds=feeds, samples=samples, hints=hints, extra=extra)
    payload = json.dumps(snapshot, ensure_ascii=False, allow_nan=False)
    # The script supports offline viewing. Live updates read the same snapshot as JSON.
    Path("site/extra.js").write_text("let extra=" + json.dumps(extra) + ";", encoding="utf8")
    initial = {k: v for k, v in snapshot.items() if k != "extra"}
    Path("site/data.js").write_text("let {archive,stamp,feeds,samples,hints}=" + json.dumps(initial, ensure_ascii=False) + ";", encoding="utf8")
    Path("site/snapshot.json").write_text(payload, encoding="utf8")
    Path("site/version.json").write_text(json.dumps(stamp), encoding="utf8")
    build_english()
    for r in data:
        print(r["date"], len(r["tests"]), sum(t[2]=="success" for t in r["tests"]))
