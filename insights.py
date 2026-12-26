"""PR workflow summaries and long-lived, monthly metric records."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
import json
from pathlib import Path
import subprocess


def elapsed(start, end):
    if not start or not end:
        return None
    seconds = (datetime.fromisoformat(end) - datetime.fromisoformat(start)).total_seconds()
    return round(seconds) if seconds >= 0 else None


def enrich_pr(rows, api, jobs_for):
    cache = Path(".history/pr.json")
    saved = json.loads(cache.read_bytes()) if cache.exists() else {}
    finished = [r for r in rows if r["result"] in ("success", "failure", "timed_out")]
    selected = {r["id"] for r in finished[:20]}

    def load(r):
        key = str(r["id"])
        prev = saved.get(key, {})
        if prev.get("attempt") == r["attempt"] and prev.get("result") == r["result"]:
            r.update({k: prev[k] for k in ("first", "tasks") if k in prev})
            if r["id"] not in selected:
                r.pop("tasks", None)
        try:
            if r["attempt"] == 1:
                r["first"] = r["result"]
            elif not r.get("first"):
                r["first"] = api(f"runs/{key}/attempts/1")["conclusion"]
            if r["id"] in selected and "tasks" not in r:
                jobs = jobs_for(r["id"])
                r["tasks"] = [[j[0], j[1], j[2], elapsed(j[4], j[5])]
                              for j in jobs if j[2] in ("success", "failure", "timed_out")
                              and j[4] and j[5]]
        except (KeyError, ValueError, RuntimeError, subprocess.SubprocessError):
            print("PR detail unavailable", key)

    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(load, finished))
    cache.write_text(json.dumps({str(r["id"]): r for r in finished}), encoding="utf8")


def archive_metrics(runs, samples, root=Path("records")):
    root.mkdir(exist_ok=True)
    months = {}
    for r in runs:
        for t in r["tests"]:
            key = str(t[0])
            sample = samples.get(key)
            if not sample or not sample["values"]:
                continue
            month = datetime.fromisoformat(r["date"]).strftime("%Y-%m")
            months.setdefault(month, {})[key] = dict(run=r["id"], date=r["date"],
                sha=r["sha"], job=t[1], result=t[2], sample=sample)
    for month, records in months.items():
        path = root / f"{month}.json"
        existing = json.loads(path.read_bytes()) if path.exists() else {}
        existing.update(records)
        path.write_text(json.dumps(existing, sort_keys=True, indent=2) + "\n", encoding="utf8")
