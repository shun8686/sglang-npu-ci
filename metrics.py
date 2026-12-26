"""Read only numerical metrics from small multi-node Actions artifacts."""
import io
import json
import math
import subprocess
import zipfile
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor

FIELDS = ("accuracy", "throughput", "ttft", "tpot")


def extract(blob):
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        files = [f for f in z.infolist() if f.filename.split("/")[-1] == "metrics.json"]
        if len(files) != 1 or files[0].file_size > 65536:
            return {}
        doc = json.loads(z.read(files[0]))
    def numbers(section):
        values = doc.get(section) or {}
        return {k: v for k, v in values.items() if k in FIELDS
                and type(v) in (float, int) and abs(v) < 1e12 and math.isfinite(v)}
    return dict(values=numbers("metrics"), baseline=numbers("baselines"))


def download(item):
    jid, aid = item
    try:
        blob = subprocess.check_output(["gh", "api",
            f"repos/sgl-project/sglang/actions/artifacts/{aid}/zip"], timeout=40,
            stderr=subprocess.DEVNULL)
        data = extract(blob)
        if data:
            return jid, dict(data, artifact=aid)
    except (subprocess.SubprocessError, ValueError, AttributeError, OSError,
            zipfile.BadZipFile, RuntimeError, RecursionError):
        pass
    return jid, None


def measurements(runs, api):
    cache = Path(".history/metrics.json")
    result = {}
    for path in [Path("baseline-samples.json"), cache]:
        if path.exists():
            result.update(json.loads(path.read_bytes()))
    for month in {r["date"][:7] for r in runs}:
        stored = Path("records") / f"{month}.json"
        if stored.exists():
            result.update({k: v["sample"] for k, v in json.loads(stored.read_bytes()).items()})
    valid = {str(t[0]) for r in runs for t in r["tests"]}
    result = {k: v for k, v in result.items() if k in valid}
    missed = 0
    for r in reversed(runs[-7:]):
        names = {t[1]: str(t[0]) for t in r["tests"] if t[3] == "多机"
                 and t[2] in ("success", "failure") and str(t[0]) not in result
                 and ("gpqa" in t[1] or "_in" in t[1])}
        if not names:
            continue
        try:
            artifacts = api(f"runs/{r['id']}/artifacts?per_page=100")["artifacts"]
            lookup = {a["name"]: a["id"] for a in artifacts
                      if not a["expired"] and a["size_in_bytes"] <= 8_000_000}
            items = []
            for key, jid in names.items():
                aid = lookup.get(f"npu-metrics-{key}-attempt-{r['attempt']}")
                if aid:
                    items.append((jid, aid))
            with ThreadPoolExecutor(max_workers=3) as pool:
                for jid, data in pool.map(download, items):
                    if data is not None:
                        result[jid] = data
                    else:
                        missed += 1
            cache.write_text(json.dumps(result), encoding="utf8")
            if missed >= 5:
                break
        except (KeyError, subprocess.SubprocessError):
            missed += 1
            break
    print("Metric reports:", len(result), "unreadable:", missed)
    return result
