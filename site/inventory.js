window.addEventListener('hashchange',syncLang)
window.addEventListener('DOMContentLoaded',syncLang)
function syncLang(){
  const link=document.getElementById('lang')
  link.href=link.getAttribute('href').split('#')[0]+location.hash
}
function heatmap(rows){
  const bins=Array.from({length:7},()=>Array.from({length:12},()=>[]))
  let n=0
  for(const {r,t,wait} of rows){
    const ts=r.created?.[t[0]]
    if(!ts)continue
    const date=new Date(Date.parse(ts)+28800000)
    bins[(date.getUTCDay()+6)%7][Math.floor(date.getUTCHours()/2)].push(wait)
    n++
  }
  const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
  return '<div class="panel"><h2>等待热力图 · P95</h2><p>北京时间 · '+n+' 个样本 · 按创建时间分桶，每格两小时。颜色越深等待越长，灰色为无样本。</p><div class="scroll"><table id="heat"><thead><tr><th>UTC+8</th>'+
    bins[0].map((_,i)=>'<th>'+String(i*2).padStart(2,'0')+':00</th>').join('')+'</tr></thead><tbody>'+
    bins.map((row,i)=>'<tr><th>'+days[i]+'</th>'+row.map(a=>{
      const v=quantile(a,.95)
      const level=v===null?0:v<30?1:v<60?2:v<300?3:v<900?4:5
      return '<td class="level'+level+'">'+duration(v)+'<br><small>n='+a.length+'</small></td>'
    }).join('')+'</tr>').join('')+'</tbody></table></div></div>'
}
function regression(d){
  let first=idx
  for(let j=idx-1;j>(d.good?.i??-1);j--){
    if(runs[j].tests.some(t=>t[1]===d.key&&fail(t[2])))first=j
  }
  const r=runs[first], start=d.good&&runs[d.good.i]
  const root='https://github.com/sgl-project/sglang/'
  const link='<a href="'+root+'commit/'+r.sha+'">'+day(r)+' · '+r.sha.slice(0,8)+'</a>'
  if(!start||start.sha===r.sha)return link
  const key=start.sha+'...'+r.sha, data=extra.links?.[key]
  const compare='<a href="'+root+'compare/'+key+'">Diff ↗</a>'
  if(!data?.pr.length)return link+' · '+compare
  const score=n=>Math.max(0,...(data.topics?.[n]||[]).map(topic=>/^(ascend|npu|cann|hccl)$/.test(topic)?1:d.key.toLowerCase().includes(topic)?2:0))
  const ordered=[...data.pr].sort((a,b)=>score(b)-score(a))
  return link+'<details><summary>'+data.pr.length+' PR · '+data.seen+'/'+data.total+' commits</summary><div class="prList">'+
    ordered.map(n=>'<a href="'+root+'pull/'+n+'">'+(score(n)?'★ ':'')+'#'+n+'</a>').join(' ')+' '+compare+'</div></details>'
}
function inventoryPage(page){
  if(!extra.sha){$('caption').textContent='采集不可用';$('report').innerHTML='';return}
  const root='https://github.com/sgl-project/sglang/blob/'+extra.sha+'/'
  const valid=t=>t[2]==='success'||fail(t[2])
  const observed=new Map(), suites=new Map()
  for(const r of runs)for(const t of r.tests){
    if(!valid(t))continue
    if(t[3]==='多机')observed.set(t[1],{r,t})
    else{
      const k=t[1].replace(/ (?:\(\d+\)|\[id \d+\])$/,'')
      if(!suites.has(k))suites.set(k,new Set())
      suites.get(k).add(r.id)
    }
  }
  $('caption').textContent='main · '+extra.sha.slice(0,8)+' · 最近 '+runs.length+' 轮'
  if(page==='coverage'){
    const all=Object.entries(extra.suites), nightly=all.filter(([k])=>k.startsWith('nightly-'))
    const hit=nightly.filter(([k])=>suites.has(k)).length, m=extra.mapping
    $('report').innerHTML=tiles([
      ['注册文件',extra.files,all.length+' 个套件'],
      ['Nightly 套件执行率',ratio(hit,nightly.length),hit+' / '+nightly.length],
      ['精准选测条目',m.count??'—','OBS · test_case_map'],
      ['关联源码路径',m.sources??'—',m.date?time(m.date).slice(0,16):'采集不可用']
    ])+'<p>'+(m.stale?'OBS · 采集不可用 · ':'')+'<a href="https://github.com/sgl-project/sglang/tree/'+extra.sha+'/test/registered/npu">test/registered/npu ↗</a> · '+extra.errors+' 解析失败</p>'+
    '<p>仅统计未禁用的静态注册。套件内至少一个分片有有效结果即算命中，不代表全部用例执行。选测映射独立统计，不是行覆盖率。</p>'+
    table(['套件','注册文件','命中轮数'],all.sort((a,b)=>Number(b[0].startsWith('nightly-'))-Number(a[0].startsWith('nightly-'))||collator.compare(a[0],b[0])).map(([k,n])=>[esc(k),n,k.startsWith('nightly-')?(suites.get(k)?.size||0):'—']))
    return
  }
  const targets=Object.entries(extra.targets).sort((a,b)=>collator.compare(a[0].replace(/^test_npu_/,''),b[0].replace(/^test_npu_/,'')))
  const seen=targets.filter(([k])=>observed.has(k)), passed=seen.filter(([k])=>observed.get(k).t[2]==='success')
  $('report').innerHTML=tiles([['多机配置',targets.length,'Nightly'],['有结果',seen.length,'Job'],['最近通过',passed.length,'Job'],['未观测',targets.length-seen.length,'Job']])+
    '<p><a href="'+root+'.github/workflows/nightly-test-npu.yml">Nightly YAML ↗</a> · 按当前多机矩阵跟踪，平台取自镜像配置，量化与拓扑取自任务名。空白不代表不支持，不能据此认定首发达标。</p>'+
    table(['配置','A3','A5','量化','PD / Mix','HiCache','最近执行'],targets.map(([k,[platform,hc]])=>{
      const o=observed.get(k), result=o?tag(o.t[2]):'—'
      return [o?jobLink(o.r,o.t,esc(k)):esc(k),platform==='A3'?result:'—',platform==='A5'?result:'—',k.match(/w\d+a\d+/i)?.[0].toUpperCase()||'—',k.match(/\d+p\d+d|mix/i)?.[0]||'—',hc?'✓':'—',o?day(o.r):'—']
    }))
}
