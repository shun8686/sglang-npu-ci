const isEN=document.documentElement.lang==='en'
const tx=(zh,en)=>isEN?en:zh
function themeSetup(){
  const btn=$('theme')
  function apply(dark){
    document.documentElement.classList.toggle('dark',dark)
    btn.setAttribute('aria-pressed',String(dark))
    btn.textContent=dark?'☀':'☾'
    btn.title=btn.ariaLabel=dark?tx('浅色模式','Light mode'):tx('深色模式','Dark mode')
  }
  let mode
  try{mode=localStorage.getItem('npu-theme')}catch{}
  apply(mode?mode==='dark':matchMedia('(prefers-color-scheme:dark)').matches)
  btn.onclick=()=>{
    const dark=!document.documentElement.classList.contains('dark')
    apply(dark)
    try{localStorage.setItem('npu-theme',dark?'dark':'light')}catch{}
  }
}
function costRows(list){
  return list.flatMap(r=>r.tests.flatMap(t=>{
    const spec=r.cost?.[t[0]]
    return spec?[{r,t,cards:spec[0],source:spec[1],hours:spec[0]*t[4]/60}]:[]
  }))
}
const sumHours=rows=>rows.reduce((n,x)=>n+x.hours,0)
const roundH=rows=>sumHours(rows).toFixed(1)
function costPage(){
  const scope=$('scope').value
  const list=runs.filter(r=>r.result)
  const all=costRows(list).filter(x=>scope===tx('全部','All')||scope===x.t[3])
  const total=stats(list.flatMap(r=>r.tests.filter(t=>scope===tx('全部','All')||scope===t[3]))).total
  const lost=all.filter(x=>fail(x.t[2])), estimated=all.filter(x=>x.source==='name')
  $('caption').textContent=tx('已结束轮次的最新测试 Job。卡数乘执行分钟再除以 60，优先用 Runner 规格，其次用任务名卡数或多机 P 数。包含准备时间，不含排队和此前重跑，不代表实际计费。','Latest test jobs from completed runs. Cards × execution minutes / 60. Runner size takes precedence over job names and multi-node P counts. Includes setup, excludes queue time and earlier attempts. Not billing data.')
  const groups=new Map()
  for(const x of all){
    const k=x.t[1]
    if(!groups.has(k))groups.set(k,[])
    groups.get(k).push(x)
  }
  $('report').innerHTML=tiles([
    [tx('估算卡时','Est. card-hours'),roundH(all),list.length+tx(' 轮',' runs')],
    [tx('失败任务卡时','Failed jobs'),roundH(lost),ratio(sumHours(lost),sumHours(all))],
    [tx('估算覆盖','Coverage'),ratio(all.length,total),all.length+' / '+total+' Jobs'],
    [tx('按名称估算','From job names'),roundH(estimated),estimated.length+' Jobs']
  ])+'<h2>'+tx('平台分布','By platform')+'</h2>'+table([tx('平台','Platform'),'Jobs',tx('卡时','Card-hours'),tx('失败卡时','Failed hours')],[...new Set(all.map(x=>x.t[3]))].map(g=>[g,all.filter(x=>x.t[3]===g).length,roundH(all.filter(x=>x.t[3]===g)),roundH(lost.filter(x=>x.t[3]===g))]))+
    '<h2>'+tx('卡时排行','Card-hour ranking')+'</h2>'+table(['Job',tx('卡数','Cards'),tx('来源','Source'),'Jobs',tx('卡时','Hours'),tx('失败卡时','Failed hours')],[...groups.values()].sort((a,b)=>sumHours(b)-sumHours(a)).map(a=>{
      const x=a.at(-1)
      return [jobLink(x.r,x.t,esc(x.t[1])),[...new Set(a.map(y=>y.cards))].join('/'),[...new Set(a.map(y=>y.source))].join('/'),a.length,roundH(a),roundH(a.filter(y=>fail(y.t[2])))]
    }))
}
function alertMetric(c){
  if(!c)return '—'
  const [,,value,limit,ref,delta,miss,warn,n]=c
  const signal=[miss?tx('未达标','Baseline miss'):'',warn?tx('回退','Regression'):''].filter(Boolean).join(' + ')
  const history=ref==null?tx('历史不足','Short history')+' (n='+n+')':tx('中位数','Median')+' '+Number(ref.toFixed(4))
  const change=delta==null?'':' ('+(delta>0?'+':'')+delta.toFixed(1)+'%)'
  const status=signal?' <span class="flag bad">'+signal+'</span>':delta==null?'':' ✓'
  return '<strong>'+value+'</strong>'+status+'<br><small>'+tx('基线','Baseline')+' '+(limit??'—')+
    '</small><br><small>'+history+change+'</small>'
}
function alertPage(){
  const checks=runs.slice().reverse().flatMap(r=>(r.checks||[]).map(c=>({r,c})))
  const misses=checks.filter(x=>x.c[6]), drift=checks.filter(x=>x.c[7])
  $('caption').textContent=tx('每行代表一次 Job 执行，各指标独立判断。历史参照取相同任务、配置 CANN 和基线下最近 7 次成功正值的中位数，至少 5 次。吞吐降幅超过 5% 或延迟升幅超过 10% 时提示。仅在看板内提示。','One row per job execution. Metrics are checked independently. Reference is the median of up to 7 prior positive measurements from successful jobs with the same name, configured CANN and baseline. At least 5 required. Flags throughput drops over 5% or latency increases over 10%. Dashboard only.')
  const metrics=['ttft','tpot','throughput']
  const groups=new Map()
  for(const {r,c} of checks){
    const key=r.id+':'+c[0]
    if(!groups.has(key))groups.set(key,{r,t:r.tests.find(t=>t[0]===c[0]),values:{},alert:false})
    const row=groups.get(key)
    row.values[c[1]]=c
    row.alert ||= c[6]||c[7]
  }
  const rows=[...groups.values()].sort((a,b)=>Number(b.alert)-Number(a.alert))
  $('report').innerHTML=tiles([[tx('指标观测','Observations'),checks.length,'TTFT / TPOT / throughput'],[tx('基线未达标','Baseline misses'),misses.length,tx('报告阈值','Reported threshold')],[tx('历史回退','Regressions'),checks.some(x=>x.c[5]!=null)?drift.length:'—',tx('相对中位数','vs median')],[tx('历史可比','Comparable'),checks.filter(x=>x.c[5]!=null).length,tx('至少五个样本','5+ samples')]])+
    table(['Job',tx('日期','Date'),...metrics.map(k=>metricNames[k])],rows.map(({r,t,values})=>[
      jobLink(r,t,esc(t[1])),day(r),...metrics.map(k=>alertMetric(values[k]))
    ]))
}
function cann(r){
  const c=r.config?.cann||{}
  return 'A3 '+(c.A3||'—')+' / A5 '+(c.A5||'—')
}
function comparePage(){
  $('caption').textContent=tx('选择两个提交，按同名 Job 对照。CANN 来自对应 SHA 的默认镜像配置，实际环境可能不同。','Compare matching jobs across two commits. CANN is inferred from the default images at each SHA. Runtime environments may differ.')
  const options=runs.map((r,i)=>'<option value="'+i+'">'+day(r)+' · '+r.sha.slice(0,8)+' · '+cann(r)+'</option>').reverse().join('')
  $('report').innerHTML='<div class="chartPick"><label>A <select id="leftRun">'+options+'</select></label><label>B <select id="rightRun">'+options+'</select></label></div><div id="diff"></div>'
  $('leftRun').value=Math.max(0,idx-1)
  $('rightRun').value=idx
  function draw(){
    const a=runs[$('leftRun').value],b=runs[$('rightRun').value]
    const asMap=r=>new Map(r.tests.map(t=>[t[1],t]))
    const left=asMap(a),right=asMap(b)
    const keys=[...new Set([...left.keys(),...right.keys()])]
    const cell=(r,t)=>t?jobLink(r,t,tag(t[2])):'—'
    const status=k=>[left.get(k)?.[2],right.get(k)?.[2]]
    const worse=k=>status(k)[0]==='success'&&fail(status(k)[1])
    const better=k=>fail(status(k)[0])&&status(k)[1]==='success'
    const common=keys.filter(k=>status(k).every(v=>fail(v)||v==='success'))
    const delta=[]
    const rows=keys.sort((x,y)=>Number(worse(y))-Number(worse(x))||Number(better(y))-Number(better(x))||collator.compare(x,y)).map(k=>{
      const u=left.get(k),v=right.get(k)
      const change=u?.[4]!=null&&v?.[4]!=null?v[4]-u[4]:null
      const m=samples[u?.[0]]?.values||{},n=samples[v?.[0]]?.values||{}
      for(const key of Object.keys(m))if(n[key]!=null)delta.push([esc(k),metricNames[key],m[key],n[key],m[key]===0?'—':((n[key]/m[key]-1)*100).toFixed(2)+'%'])
      return [esc(k),cell(a,u),cell(b,v),change==null?'—':(change>0?'+':'')+change]
    })
    $('diff').innerHTML=tiles([[tx('可比任务','Comparable'),common.length,'A ∩ B'],[tx('新增失败','New failures'),keys.filter(worse).length,'A → B'],[tx('恢复','Recovered'),keys.filter(better).length,'A → B'],[tx('单侧出现','One side only'),keys.filter(k=>!left.has(k)||!right.has(k)).length,'Jobs']])+
      '<a href="https://github.com/sgl-project/sglang/compare/'+a.sha+'...'+b.sha+'">GitHub Diff ↗</a>'+
      table(['Job','A','B','Δ min'],rows)+'<h2>'+tx('同名指标对比','Matching metrics')+'</h2>'+table(['Job',tx('指标','Metric'),'A','B','Δ %'],delta)
  }
  $('leftRun').onchange=$('rightRun').onchange=draw
  draw()
}
function weeklyPage(){
  $('caption').textContent=tx('每次构建自动更新。以最近完成的北京时间日期为终点，统计连续七个自然日，和前七日对照。','Updated on every build. Seven calendar days ending with the last completed run in UTC+8, compared with the previous seven days.')
  const done=archive.filter(r=>r.result)
  if(!done.length){$('report').textContent='—';return}
  const date=r=>time(r.date).slice(0,10)
  const end=Date.parse(date(done.at(-1)))
  const age=r=>(end-Date.parse(date(r)))/86400000
  const week=done.filter(r=>age(r)<7), prev=done.filter(r=>age(r)>=7&&age(r)<14)
  const s=stats(week.flatMap(r=>r.tests)), p=stats(prev.flatMap(r=>r.tests))
  const days=list=>list.map(r=>{
    const q=stats(r.tests)
    return [jobLinkRun(r),r.sha.slice(0,8),pct(q.rate),q.m,roundH(costRows([r])),(r.checks||[]).filter(c=>c[6]||c[7]).length]
  })
  function jobLinkRun(r){return '<a href="'+base+r.id+'">'+date(r)+' ↗</a>'}
  const alerts=week.flatMap(r=>r.checks||[]).filter(c=>c[6]||c[7]).length
  $('report').innerHTML='<div class="line"><a href="daily.md" download>'+tx('下载最新日报','Latest daily report')+' ↓</a><a href="weekly.md" download>'+tx('下载七日周报','Weekly report')+' ↓</a></div>'+
    tiles([[tx('七日通过率','7-day pass rate'),pct(s.rate),s.n+' / '+s.total],[tx('前七日','Prior week'),pct(p.rate),p.n+' / '+p.total],[tx('估算卡时','Est. card-hours'),roundH(costRows(week)),week.length+' runs'],[tx('性能告警','Performance alerts'),alerts,'TTFT / TPOT / throughput']])+
    table([tx('日期','Date'),'SHA',tx('通过率','Pass rate'),tx('失败','Failures'),tx('卡时','Hours'),tx('告警','Alerts')],days(week).reverse())
}
