"""Generate downloadable Nightly reports from the same snapshot as Pages."""
from datetime import datetime, timedelta, timezone
from pathlib import Path
from statistics import median
import re

FAIL = {"failure","timed_out","startup_failure"}
ROOT = "https://github.com/sgl-project/sglang/actions/runs/"


def day(run):
    return datetime.fromisoformat(run["date"]).astimezone(timezone(timedelta(hours=8))).date()


def card_count(run, test):
    name = re.sub(r" (?:\(\d+\)|\[id \d+\])$", "", test[1])
    configured = run.get("config",{}).get("runners",{}).get(name)
    if configured:
        return configured, "runner"
    match = re.search(r"-(\d+)-npu-a[35]$", name) if test[3] in ("A3","A5") else re.search(r"_(\d+)p(?:_|$)", name)
    return (int(match[1]),"name") if match else (None,None)


def analyze(runs, samples):
    history = {}
    for r in runs:
        r["cost"],r["checks"] = {},[]
        for t in r["tests"]:
            jid = str(t[0])
            if t[2] != "success" and t[2] not in FAIL:
                continue
            cards, source = card_count(r,t)
            if cards and t[4] is not None:
                r["cost"][jid] = [cards,source]
            sample = samples.get(jid,{})
            for k,value in sample.get("values",{}).items():
                if k not in ("ttft","tpot","throughput"):
                    continue
                limit = sample.get("baseline",{}).get(k)
                config = r.get("config",{})
                platform = config.get("multi",{}).get(t[1]) if t[3]=="多机" else t[3]
                version = config.get("cann",{}).get(platform)
                key = (t[1], k, platform, version, limit)
                previous = history.setdefault(key,[])
                window = previous[-7:] if version else []
                ref = median(window) if len(window)>=5 else None
                delta = 100*(value-ref)/ref if ref and ref>0 else None
                miss = limit is not None and (value<limit if k=="throughput" else value>limit)
                drift = delta is not None and (delta < -5 if k=="throughput" else delta>10)
                r["checks"].append([t[0],k,value,limit,ref,delta,miss,drift,len(window)])
                if r["result"] and t[2]=="success" and value>0:
                    previous.append(value)


def totals(group):
    tests = [t for r in group for t in r["tests"]]
    passed = sum(t[2]=="success" for t in tests)
    failed = sum(t[2] in FAIL for t in tests)
    return passed, failed, 100*passed/(passed+failed) if passed+failed else None


def markdown(group, earlier, en, weekly):
    def tr(c,e):
        return e if en else c
    a,b,rate = totals(group)
    prev = totals(earlier)[2]
    title = tr("七日周报","Weekly report") if weekly else tr("日报","Daily report")
    date = day(group[-1])
    start = date-timedelta(days=6) if weekly else date
    period = f"{start} – {date}" if weekly else str(date)
    lines = [f"# SGLang NPU · {title} · {period}", "",
             tr("北京时间 · 已结束的定时运行","UTC+8 · Completed scheduled runs")+f" · {len(group)}", "",
             tr("通过率","Pass rate")+" "+(f"{rate:.1f}%" if rate is not None else "—")+f" ({a}/{a+b})"]
    if prev is not None and rate is not None:
        lines += [tr("与前一周期相比（百分点）","Change vs previous period (pp)")+f" {rate-prev:+.1f} · {len(earlier)} runs"]
    hours=0
    counts={}
    alerts=[]
    lines += ["","## "+tr("运行记录","Runs"),""]
    for r in group:
        p,f,_=totals([r])
        lines.append(f"- [{day(r)} · {r['sha'][:8]}]({ROOT}{r['id']}) · {p}/{p+f}")
        for t in r["tests"]:
            cost = r["cost"].get(str(t[0]))
            if cost:
                hours+=cost[0]*t[4]/60
            if t[2] in FAIL:
                counts.setdefault(t[1],[]).append(f"{ROOT}{r['id']}/job/{t[0]}")
        for jid,k,v,limit,ref,delta,miss,drift,n in r["checks"]:
            if miss or drift:
                alerts.append(f"- [{day(r)} · {jid}]({ROOT}{r['id']}/job/{jid}) · {k} {v} · "+(f"baseline {limit} " if miss else "")+(f"median {ref} ({delta:+.1f}%)" if drift else ""))
    lines+=["",tr("估算卡时（仅可识别规格）","Estimated card-hours (known sizes only)")+f" {hours:.1f}",
            "","## "+tr("失败任务","Failed jobs"),""]
    lines += [f"- [{k}]({links[-1]}) × {len(links)}" for k,links in sorted(counts.items(),key=lambda t:-len(t[1]))] or ["—"]
    lines += ["","## "+tr("性能告警","Performance alerts"),"",* (alerts or ["—"]),""]
    return "\n".join(lines)


def publish(runs, samples, root=Path("site")):
    analyze(runs,samples)
    done = [r for r in runs if r["result"]]
    if not done:
        return
    for days,slug in [(1,"daily"),(7,"weekly")]:
        end = day(done[-1])
        group = [r for r in done if (end-day(r)).days<days]
        earlier = [r for r in done if days<=(end-day(r)).days<days*2]
        for en in (False,True):
            folder = root/"en" if en else root
            folder.mkdir(exist_ok=True)
            (folder/(slug+".md")).write_text(markdown(group,earlier,en,days==7),encoding="utf8")
