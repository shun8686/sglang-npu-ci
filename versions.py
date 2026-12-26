"""Recover declared runner sizes and image versions from each scheduled SHA."""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import re
import subprocess


def parse_workflow(text):
    cann, runners, multi = {}, {}, {}
    for platform, version in re.findall(r'image_(a[35])=[^\s"\']*?cann(\d+(?:\.\d+){1,3}(?:[a-z]+\d+)?)', text, re.I):
        cann[platform.upper()] = version
    for block in re.split(r'(?m)^  (?=[\w-]+:\s*$)', text):
        suite = re.search(r'(?m)^\s*(?:test_suite|self_name|name):\s*(nightly-[\w-]+)\s*$', block)
        size = re.search(r'(?m)^\s*runner(?:_config)?:\s*linux-[\w]+-a[35]-(?:\d+t-)?(\d+)-?\s*$', block)
        if "nightly-test-npu-e2e-multi-node.yml" in block:
            image = re.search(r"outputs\.image_(a[35])",block)
            if image:
                for key in re.findall(r"(?m)^\s*- name: ([\w.-]+)\s*$",block):
                    multi[key] = image[1].upper()
        if suite and size:
            runners[suite[1]] = int(size[1])
    return {"cann":cann,"runners":runners,"multi":multi}


def enrich(runs):
    path = Path(".history/workflows.json")
    saved = json.loads(path.read_bytes()) if path.exists() else {}
    def fetch(r):
        sha = r["sha"]
        if sha in saved and "multi" in saved[sha]:
            return saved[sha]
        try:
            content = subprocess.check_output(["gh","api","-H","Accept: application/vnd.github.raw+json",
                f"repos/sgl-project/sglang/contents/.github/workflows/nightly-test-npu.yml?ref={sha}"],
                timeout=20,stderr=subprocess.DEVNULL)
            return parse_workflow(content.decode())
        except (subprocess.SubprocessError,UnicodeError):
            return None
    with ThreadPoolExecutor(max_workers=3) as pool:
        for r, details in zip(runs, pool.map(fetch, runs)):
            if details:
                r["config"] = details
    path.write_text(json.dumps({r["sha"]:r["config"] for r in runs if r.get("config")}),encoding="utf8")
    print("Workflow configurations:", sum(bool(r.get("config",{}).get("cann")) for r in runs))
