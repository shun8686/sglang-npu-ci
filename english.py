from pathlib import Path
import re
root=Path("site")
src=[p for p in root.iterdir() if p.suffix in (".js",".html") and p.name not in ("data.js","extra.js","operations.js")]
def phrases():
    return sorted(set(re.findall(r"[一-龥]+"," ".join(p.read_text(encoding="utf8") for p in src))))

def build_english():
    langs=dict(line.split("=",1) for line in Path("en.txt").read_text(encoding="utf8").splitlines() if "=" in line)
    def convert(m):
        word=m[0]
        if word not in langs:
            print("Translation missing",word)
        return langs.get(word,word)
    out=root/"en"
    out.mkdir(exist_ok=True)
    for p in src:
        text=p.read_text(encoding="utf8")
        if p.suffix==".html":
            text=text.replace('lang="zh-CN"','lang="en"').replace('href="en/index.html">English','href="../index.html">中文')
            for f in ['overview.css','extra.js','data.js','operations.js']:
                text=text.replace('"'+f+'"','"../'+f+'"')
            text=text.replace("const $=id", """for(const r of archive)for(const t of [...r.tests,...(r.first||[])]){
  if(t[3]==='\\u591a\\u673a')t[3]='Multi-node'
  if(t[3]==='\\u5176\\u4ed6')t[3]='Other'
}
const $=id""")
        text=re.sub(r"[一-龥]+",convert,text).replace("，",", ").replace("。",". ").replace("（"," (").replace("）",")")
        text=text.replace(" attempts · "," · ").replace("failed Job,","failed jobs,").replace("Job with measurements","jobs with measurements").replace("Model families inferred from multi-node Job names","Model families inferred from multi-node job names").replace("One passing metric does not guarantee a passing Job Success","A passing metric does not guarantee a successful job")
        (out/p.name).write_text(text,encoding="utf8")
