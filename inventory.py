"""Read upstream declarations as data. Never import test code."""
import ast
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
import json
from pathlib import Path
import re
import subprocess
import urllib.request
import urllib.error

MAP = "https://sglang-npu.obs.cn-southwest-2.myhuaweicloud.com/coverage/pr/test_case_map.json"


def declarations(root):
    suites, files, errors = {}, set(), 0
    for path in (root/"test/registered/npu").rglob("*.py"):
        if path.is_symlink():
            continue
        try:
            tree = ast.parse(path.read_text(encoding="utf-8-sig"))
        except (SyntaxError, UnicodeError):
            errors += 1
            continue
        for call in ast.walk(tree):
            if not isinstance(call, ast.Call) or getattr(call.func,"id","") != "register_npu_ci":
                continue
            kw = {v.arg:getattr(v.value,"value",None) for v in call.keywords}
            suite = kw.get("suite")
            if not isinstance(suite,str) or not suite or kw.get("disabled"):
                continue
            files.add(path)
            suites.setdefault(suite,set()).add(path)
    wf = (root/".github/workflows/nightly-test-npu.yml").read_text(encoding="utf8")
    targets = {}
    for section in re.split(r"(?m)^  (?=[\w-]+:\s*$)",wf):
        if "nightly-test-npu-e2e-multi-node.yml" not in section:
            continue
        image = re.search(r"image_config.outputs.image_(a[35])",section.replace("image-config","image_config"))
        for name in re.findall(r"(?m)^\s*- name: ([\w.-]+)\s*$", section):
            targets[name] = [image[1].upper() if image else "—", "hicache" in section.lower()]
    sha = subprocess.check_output(["git","-C",str(root),"rev-parse","HEAD"],text=True).strip()
    return dict(suites={s:len(v) for s,v in sorted(suites.items())}, files=len(files),
                targets=targets, errors=errors, sha=sha)


def selection():
    path = Path(".history/map-counts.json")
    old = json.loads((path if path.exists() else Path("selection-summary.json")).read_bytes())
    try:
        req = urllib.request.Request(MAP,headers={"If-Modified-Since":old["modified"]} if old else {})
        with urllib.request.urlopen(req, timeout=30) as response:
            raw = json.loads(response.read(125_000_000))
            files = set()
            matched = 0
            for entry in raw.values():
                if isinstance(entry,dict) and isinstance(entry.get("files"),dict) and entry["files"]:
                    matched += 1
                    files.update(entry["files"])
            modified = response.headers["Last-Modified"]
            result = dict(modified=modified,date=parsedate_to_datetime(modified).isoformat(),
                          count=matched, sources=len(files))
            path.write_text(json.dumps(result),encoding="utf8")
            return result
    except urllib.error.HTTPError as e:
        if e.code == 304:
            return old
    except (OSError,ValueError,TypeError,AttributeError):
        pass
    return dict(old, stale=True)


def candidates(data):
    path = Path(".history/pr-links.json")
    cache = json.loads(path.read_bytes()) if path.exists() else {}
    def load(pair):
        a,b = pair
        key = a["sha"]+"..."+b["sha"]
        if key in cache and "topics" in cache[key]:
            return key,cache[key]
        try:
            response = json.loads(subprocess.check_output(["gh","api",
                "repos/sgl-project/sglang/compare/"+key],timeout=40))
            numbers = sorted({int(n) for item in response["commits"]
                for n in re.findall(r"(?:\(#|Merge pull request #)(\d+)",item["commit"]["message"].splitlines()[0])})
            topics = {}
            for c in response["commits"]:
                title = c["commit"]["message"].splitlines()[0]
                tags = re.findall(r"ascend|npu|cann|deepseek|glm|qwen|kimi|mooncake|hicache|hccl",title.lower())
                for number in re.findall(r"(?:\(#|Merge pull request #)(\d+)",title):
                    if tags:
                        topics[number] = sorted(set(tags))
            return key,dict(pr=numbers,topics=topics,total=response["total_commits"],seen=len(response["commits"]))
        except (subprocess.SubprocessError,KeyError,ValueError,IndexError):
            return key,None
    recent = data[-8:]
    with ThreadPoolExecutor(max_workers=2) as pool:
        links={k:v for k,v in pool.map(load,zip(recent,recent[1:])) if v}
    path.write_text(json.dumps(links),encoding="utf8")
    return links


def collect_extra(data,root=Path("upstream")):
    info=declarations(root) if root.exists() else {}
    info.update(mapping=selection(),links=candidates(data))
    Path("site/extra.js").write_text("const extra="+json.dumps(info)+";",encoding="utf8")
    print("Inventory",info.get("files"),len(info.get("targets",{})),info["mapping"],len(info["links"]))
