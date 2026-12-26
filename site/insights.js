function quantile(values,p){
  const list=values.filter(Number.isFinite).sort((a,b)=>a-b)
  return list.length?list[Math.ceil(p*list.length)-1]:null
}
const duration=v=>v==null?'—':v<60?v+' 秒':+(v/60).toFixed(1)+' 分'
const ratio=(n,d)=>d?pct(Math.round(n*1000/d)/10):'—'
const tiles=items=>'<div class="tiles">'+items.map(([title,value,sub])=>'<article><small>'+title+'</small><strong>'+value+'</strong><small>'+sub+'</small></article>').join('')+'</div>'
function prStats(){
  const list=feeds.pr||[]
  const done=list.filter(r=>fail(r.result)||r.result==='success')
  const initial=done.filter(r=>fail(r.first)||r.first==='success')
  const firstPass=initial.filter(r=>r.first==='success').length
  const success=done.filter(r=>r.result==='success').length
  const retry=done.filter(r=>r.attempt>1).length
  const seconds=done.map(r=>r.seconds).filter(Number.isFinite)
  return {list,done,initial,firstPass,success,retry,seconds}
}
function prPage(){
  const {list,done,initial,firstPass,success,retry,seconds}=prStats()
  $('caption').textContent='最近 '+list.length+' 次 pull_request 运行 · 同一 PR 可有多次运行。工作流成功可能只执行了检查步骤。'
  if(!list.length){$('report').innerHTML='<p>暂无 PR 数据</p>';return}
  const tasks=done.flatMap(r=>(r.tasks||[]).filter(t=>Number.isFinite(t[3])).map(t=>({r,t})))
  const count=s=>list.filter(r=>r.result===s).length
  const bars=[0,120,300,600,1800].map((low,i,a)=>{
    const n=seconds.filter(v=>v>=low&&v<(a[i+1]??Infinity)).length
    return '<div class="bin"><span>'+['小于 2 分','2–5 分','5–10 分','10–30 分','30 分及以上'][i]+'</span><div><i style="width:'+100*n/Math.max(1,seconds.length)+'%"></i></div><b>'+n+'</b></div>'
  }).join('')
  $('report').innerHTML=tiles([
    ['首跑通过率',ratio(firstPass,initial.length),firstPass+' / '+initial.length+' 次已知首跑'],
    ['最新通过率',ratio(success,done.length),success+' / '+done.length+' 次有效运行'],
    ['重跑率',ratio(retry,done.length),retry+' 次有重跑'],
    ['总历时 P95',duration(quantile(seconds,.95)),'P50 '+duration(quantile(seconds,.5))]
  ])+'<p>待审批 '+count('action_required')+' · 取消 '+count('cancelled')+' · 其他或进行中 '+(list.length-done.length-count('action_required')-count('cancelled'))+' · 这些运行不进入通过率和重跑率。</p>'+
    '<div class="panel"><h2>工作流总历时分布</h2><p>创建至最后更新，包含等待和重跑 · '+seconds.length+' 次有效观测</p>'+bars+'</div>'+
    '<h2>慢任务前十</h2><p>最近 '+done.filter(r=>r.tasks).length+' 次有明细的运行，共 '+tasks.length+' 个 Job。含构建与检查，按执行时长排序。</p>'+
    table(['任务','运行日期','结果','执行时长'],tasks.sort((a,b)=>b.t[3]-a.t[3]).slice(0,10).map(({r,t})=>[jobLink(r,t,esc(t[1])),shortTime(r),tag(t[2]),duration(t[3])]))+
    '<h2>最近运行</h2>'+table(['PR / 提交','北京时间','首跑','最新','尝试','总历时'],list.map(r=>['<a href="'+base+r.id+'">'+(r.pr?'#'+r.pr:r.sha)+' ↗</a>',shortTime(r),r.first?tag(r.first):'—',tag(r.result),r.attempt,duration(r.seconds)]))
}
function runnerRows(group){
  return runs.flatMap(r=>r.tests.filter(t=>(group==='全部'||group===t[3])&&
    (t[2]==='success'||fail(t[2]))).map(t=>({r,t,wait:r.waits?.[t[0]]})))
}
function runnerPage(){
  const rows=runnerRows($('scope').value), measured=rows.filter(x=>Number.isFinite(x.wait))
  const waits=measured.map(x=>x.wait), n=rows.filter(x=>x.t[2]==='timed_out').length
  $('caption').textContent='Nightly 最近 '+runs.length+' 轮 · 等待指 Job 从创建到启动的时间，可能含调度与依赖等待。这里只展示已结束的测试 Job。'
  const byGroup=[...new Set(rows.map(x=>x.t[3]))].sort().map(g=>{
    const values=rows.filter(x=>x.t[3]===g), seconds=values.map(x=>x.wait).filter(Number.isFinite)
    return [g,seconds.length+' / '+values.length,duration(quantile(seconds,.5)),duration(quantile(seconds,.95)),values.filter(x=>x.t[2]==='timed_out').length]
  })
  $('report').innerHTML=tiles([
    ['等待 P50',duration(quantile(waits,.5)),waits.length+' 个有效样本'],
    ['等待 P95',duration(quantile(waits,.95)),'等待 ≥ 5 分钟 '+waits.filter(x=>x>=300).length+' 个'],
    ['执行 P95',duration(quantile(rows.filter(x=>x.t[4]!=null).map(x=>x.t[4]*60),.95)),'按整分钟统计'],
    ['GitHub 超时率',ratio(n,rows.length),n+' / '+rows.length+' 个 Job']
  ])+heatmap(measured)+'<h2>平台对比</h2><p>超时只计 timed_out 结论。等待时长不能直接反映设备利用率或容量。</p>'+
    table(['平台','等待样本 / Job','等待 P50','等待 P95','超时数'],byGroup)+
    '<h2>等待最长的 20 个任务</h2>'+table(['Job','日期','平台','等待','执行','结果'],measured.sort((a,b)=>b.wait-a.wait).slice(0,20).map(({r,t,wait})=>[jobLink(r,t,esc(t[1])),day(r),t[3],duration(wait),t[4]==null?'—':t[4]+' 分',tag(t[2])]))
}
function overviewLinks(){
  const {initial,firstPass,list}=prStats()
  const waits=runnerRows('全部').map(x=>x.wait).filter(Number.isFinite)
  const sources=Object.values(feeds).filter(a=>a?.length)
  const points=runs.filter(r=>r.result).map(r=>({r,s:stats(r.tests)}))
  const sum=stats(runs.filter(r=>r.result).flatMap(r=>r.tests))
  const strip=points.map(({r,s})=>'<a href="'+base+r.id+'" title="'+day(r)+' · '+pct(s.rate)+'" aria-label="'+day(r)+' '+pct(s.rate)+'"><i style="height:'+(s.rate??0)+'%"></i></a>').join('')
  $('pulse').innerHTML='<div class="pulseHead"><a href="#trend">最近 '+runs.length+' 轮 · 已结束测试 Job 通过率 ↗</a><b>'+pct(sum.rate)+'</b></div><div class="strip">'+strip+'</div><small>'+(points.length?day(points[0].r)+' — '+day(points.at(-1).r):'暂无数据')+' · '+sum.n+' / '+sum.total+' 通过</small>'
  $('operations').innerHTML=[
    ['pr','PR 首跑通过率',ratio(firstPass,initial.length),list.length+' 次运行 · '+initial.length+' 次可比'],
    ['runners','Nightly 等待 P95',duration(quantile(waits,.95)),waits.length+' 个样本 · 最近 '+runs.length+' 轮'],
    ['workflows','工作流动态',sources.filter(a=>a[0].result==='success').length+' / '+sources.length+' 成功','按各工作流最新一次结果']
  ].map(([id,title,v,label])=>'<a href="#'+id+'"><b>'+title+' ↗</b><strong>'+v+'</strong><small>'+label+'</small></a>').join('')
}
