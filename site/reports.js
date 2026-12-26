function startReports(){
  $('range').onchange=()=>{
    const id=runs[idx].id
    runs=archive.slice(-Number($('range').value))
    idx=runs.findIndex(r=>r.id===id)
    if(idx<0)idx=runs.findLastIndex(r=>r.result)
    dates()
    render()
    route()
  }
  $('scope').onchange=route
  window.addEventListener('hashchange',route)
  route()
}
function route(){
  const tabs=[...document.querySelectorAll('aside a')]
  const tab=tabs.find(a=>a.hash===location.hash)||tabs[0]
  const page=tab.hash.slice(1)
  for(const a of tabs)a.classList.toggle('selected',a===tab)
  $('night').hidden=page!=='nightly'
  $('flow').hidden=page!=='workflows'
  $('range').hidden=['workflows','pr','weekly'].includes(page)
  $('grid').hidden=page!=='matrix'
  $('analysis').hidden=['nightly','workflows','matrix'].includes(page)
  $('scope').hidden=['models','benchmarks','daily','failures','pr','day0','coverage','weekly','compare','alertsView'].includes(page)
  $('title').textContent=tab.textContent
  if(!$('analysis').hidden)report(page)
  if(page==='matrix')focusColumn()
  window.scrollTo(0,0)
}
function stats(tests){
  const n=tests.filter(t=>t[2]==='success').length
  const m=tests.filter(t=>fail(t[2])).length
  return {n,m,total:n+m,rate:n+m?Math.round(1000*n/(n+m))/10:null}
}
const pct=v=>v==null?'—':v+'%'
const jobLink=(r,t,label)=>'<a href="'+base+r.id+'/job/'+t[0]+'">'+label+' ↗</a>'
function table(head,rows){
  return '<div class="panel scroll"><table><thead><tr>'+head.map(s=>'<th>'+s+'</th>').join('')+'</tr></thead><tbody>'+
    (rows.length?rows.map(row=>'<tr>'+row.map(s=>'<td>'+s+'</td>').join('')+'</tr>').join(''):'<tr><td>暂无可比样本</td></tr>')+'</tbody></table></div>'
}
function report(page){
  $('report').dataset.view=page
  if(page==='weekly')return weeklyPage()
  if(page==='alertsView')return alertPage()
  if(page==='cost')return costPage()
  if(page==='compare')return comparePage()
  if(page==='day0'||page==='coverage')return inventoryPage(page)
  if(page==='pr')return prPage()
  if(page==='runners')return runnerPage()
  const list=runs.filter(r=>r.result)
  if(page==='daily'||page==='failures')return brief(page)
  if(page==='benchmarks')return benchmarks(runs)
  const subset=t=>page==='models'||$('scope').value==='全部'||t[3]===$('scope').value
  const records=list.map(r=>({r,tests:r.tests.filter(subset)}))
  const span=list.length?time(list[0].date).slice(0,10)+' 至 '+time(list.at(-1).date).slice(0,10)+' · '+list.length+' 轮已结束 · ':''
  if(page==='trend'){
    $('caption').textContent=span+'按轮展示，空白表示无有效样本。点击数据点查看运行。'
    const points=records.map(({r,tests})=>({r,...stats(tests)}))
    const sum=stats(records.flatMap(x=>x.tests))
    let svg='',last=null
    for(const v of [0,25,50,75,100]){
      const y=230-v*2
      svg+='<path d="M55 '+y+'H865" stroke="#dce5ec"/><text x="6" y="'+(y+4)+'">'+v+'%</text>'
    }
    points.forEach(({r,rate,n,total},i)=>{
      const x=60+i*800/Math.max(1,points.length-1), y=230-2*rate
      if(i===points.length-1||i%Math.ceil(points.length/6)===0&&points.length-i>Math.floor(points.length/12))
        svg+='<text x="'+x+'" y="258" text-anchor="middle">'+day(r)+'</text>'
      if(rate===null){last=null;return}
      if(last)svg+='<path d="M'+last+'L'+x+' '+y+'" stroke="#087f75" stroke-width="2.5"/>'
      svg+='<a href="'+base+r.id+'"><title>'+day(r)+' · '+n+'/'+total+' · '+rate+'%</title><circle cx="'+x+'" cy="'+y+'" r="4" fill="#087f75"/></a>'
      last=x+' '+y
    })
    $('report').innerHTML='<div class="panel"><h2>测试 Job 通过率</h2><strong>'+pct(sum.rate)+'</strong><p>'+sum.n+' 通过 / '+sum.total+' 有效结果 · 各轮测试组合可能不同</p><div class="scroll"><svg viewBox="0 0 900 275" style="min-width:580px;width:100%;fill:#536581">'+svg+'</svg></div></div>'+
      table(['日期','通过','失败','通过率','尝试次数'],points.reverse().map(p=>['<a href="'+base+p.r.id+'">'+day(p.r)+' ↗</a>',p.n,p.m,pct(p.rate),p.r.attempt]))
    return
  }
  const byName=new Map(), recovered=[], models=new Map()
  for(const {r,tests} of records){
    const first=new Map((r.first||[]).map(t=>[t[1],t]))
    for(const t of tests){
      const key=t[1], orig=first.get(key)
      if(orig&&fail(orig[2])&&t[2]==='success')
        recovered.push([esc(key),day(r),jobLink(r,orig,'首跑失败'),jobLink(r,t,'最新通过')])
      if(!stats([t]).total)continue
      if(!key.includes(' [id ')){
        if(!byName.has(key))byName.set(key,[])
        byName.get(key).push({r,t})
      }
      const match=key.match(/(?:^|_)(deepseek|glm|kimi|qwen|minimax|hunyuan|mimo|llama|gpt|internvl|ernie|baichuan|seed|step|bailing)(?=_|[0-9])/i)
      if(!match||t[3]!=='多机')continue
      const family=match[1].toUpperCase()
      if(!models.has(family))models.set(family,new Map())
      models.get(family).set(key,{r,t})
    }
  }
  if(page==='models'){
    $('caption').textContent=span+'从多机 Job 名识别模型家族。每个配置取最近一次有效结果，未列出的配置无法据此判断支持情况。'
    $('report').innerHTML=[...models].sort(([a],[b])=>a.localeCompare(b)).map(([family,items])=>{
      const rows=[...items.values()].sort((a,b)=>Number(fail(b.t[2]))-Number(fail(a.t[2]))||jobCompare(a.t,b.t))
      const sum=stats(rows.map(x=>x.t))
      return '<h2 class="family">'+family+'　<small>'+sum.n+' / '+sum.total+' 配置最近通过</small></h2>'+
        table(['配置 / 测试任务','最近执行','结论','耗时'],rows.map(({r,t})=>[jobLink(r,t,esc(t[1])),day(r),tag(t[2]),t[4]==null?'—':t[4]+' min']))
    }).join('')||'<p>未识别到多机模型样本</p>'
    return
  }
  $('caption').textContent=span+'同轮重跑与跨轮波动分开统计。代码或环境变化也可能引起波动。'
  const rows=[]
  for(const [name,items] of byName){
    const flips=items.slice(1).filter(({t},i)=>fail(t[2])!==fail(items[i].t[2])).length
    if(!flips)continue
    const sum=stats(items.map(x=>x.t)), {r,t}=items.at(-1)
    rows.push([jobLink(r,t,esc(name)),flips,sum.m+'/'+sum.total,pct(sum.rate),day(r)+' '+tag(t[2])])
  }
  $('report').innerHTML='<h2 class="family">同轮重跑恢复 · '+recovered.length+' 个 Job</h2><p>窗口内 '+list.filter(r=>r.attempt>1).length+' 轮有重跑。仅匹配首跑失败且最新通过的同名任务。</p>'+
    table(['任务','日期','首次','最新'],recovered.reverse())+'<h2>跨轮状态变化</h2><p>相邻有效结果在成功和失败之间切换的次数。跳过缺测和无法匹配的同名分片。</p>'+
    table(['任务','切换次数','失败 / 样本','通过率','最近结果'],rows.sort((a,b)=>b[1]-a[1]))
}

function focusColumn(){
  requestAnimationFrame(()=>{
    const box=$('scroll'), cell=$('head').querySelector('.chosen')
    if(cell)box.scrollLeft=cell.getBoundingClientRect().left-box.getBoundingClientRect().left+box.scrollLeft-(box.clientWidth+box.querySelector('th').offsetWidth)/2
  })
}
