"""Classify recent failure signals without retaining log content."""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import re
import subprocess

RULES = {
    "oom": rb"(?:torch\.(?:npu\.)?OutOfMemoryError|(?:npu|device) out of memory|acl_error_rt_memory_allocation)",
    "disk": rb"(?:OSError: \[Errno 28\]|write failed: no space left on device)",
    "dependency": rb"(?:ModuleNotFoundError: No module named|ImportError: cannot import name)",
    "collective": rb"(?:HCCL error:|HcclCommInitRootInfo failed|HCCL_E_TIMEOUT)",
    "network": rb"(?:ConnectionRefusedError:|requests\.exceptions\.ConnectionError:|Temporary failure in name resolution)",
    "timeout": rb"(?:TimeoutError:|subprocess.TimeoutExpired:|##\[error\]The job running on runner .+ exceeded)",
    "assert": rb"(?:AssertionError:|FAILED .* - AssertionError)",
}


def classify(blob):
    for key, pattern in RULES.items():
        if re.search(pattern, blob, re.I):
            return key
    return "unknown"


def signal(jid):
    try:
        blob = subprocess.check_output(
            ["gh", "api", f"repos/sgl-project/sglang/actions/jobs/{jid}/logs"],
            stderr=subprocess.DEVNULL, timeout=25)
        return jid, classify(blob[-2_000_000:]) if blob else None
    except subprocess.SubprocessError:
        return jid, None


def signals(data):
    cache = Path(".history/signals.json")
    seed = Path("failure-samples.json")
    old = json.loads(seed.read_bytes()) if seed.exists() else {}
    if cache.exists():
        old.update(json.loads(cache.read_bytes()))
    ids = [str(t[0]) for r in reversed(data[-7:]) for t in r["tests"] if t[2] == "failure"]
    out = {jid: old[jid] for jid in ids if jid in old}
    pending = [jid for jid in ids if jid not in out][:18]
    with ThreadPoolExecutor(max_workers=2) as workers:
        for jid, label in workers.map(signal, pending):
            if label:
                out[jid] = label
    cache.write_text(json.dumps(out), encoding="utf8")
    print("Classified logs:", len(out), "of", len(ids))
    return out
