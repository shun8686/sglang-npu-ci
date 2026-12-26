const metricNames={accuracy:'精度',throughput:'吞吐',ttft:'TTFT',tpot:'TPOT'}
const logLabels={oom:'设备内存不足',disk:'磁盘空间不足',dependency:'依赖导入失败',collective:'HCCL 通信异常',network:'网络连接异常',timeout:'超时',assert:'测试断言失败'}
function misses(t){
  const s=samples[t[0]]
  if(!s)return []
  return Object.keys(s.values).filter(k=>s.baseline[k]!=null&&
    (['ttft','tpot'].includes(k)?s.values[k]>s.baseline[k]:s.values[k]<s.baseline[k]))
}
function diagnose(t){
  if(t[2]==='timed_out')return ['超时','GitHub 超时结论']
  if(t[2]==='startup_failure')return ['启动失败','GitHub 启动结论']
  const keys=misses(t)
  if(keys.length){
    const s=samples[t[0]]
    return [keys.includes('accuracy')?'精度未达标':'性能未达标',
      keys.map(k=>metricNames[k]+' '+s.values[k]+' / '+s.baseline[k]).join(' · ')]
  }
  const code=typeof hints==='undefined'?null:hints[t[0]]
  return logLabels[code]?[logLabels[code],'日志关键词']:['待排查',code?'未匹配规则':'暂无可用证据']
}
function runDiff(i){
  return changes(runs.map(x=>new Map(x.tests.map(t=>[t[1],t]))),i)
}
function drawSummary(r,diff){
  const failures=diff.filter(d=>d.bad), recovered=diff.length-failures.length
  const pending=failures.filter(d=>diagnose(d.t)[0]==='待排查').length
  const values=r.tests.filter(t=>Object.keys(samples[t[0]]?.values||{}).length)
  const bad=values.filter(t=>misses(t).length).length
  const cards=[
    ['failures','失败分析',failures.length+' 个失败',pending+' 个待排查'],
    ['benchmarks','精度与性能',bad+' 个未达标',values.length+' 个 Job 有测量'],
    ['daily','每日简报',diff.filter(d=>d.kind==='新增失败').length+' 个新增失败',recovered+' 个恢复 · 可下载']
  ]
  if(!values.length)cards[1][2]='暂无读数'
  $('summary').innerHTML=cards.map(([url,title,value,detail])=>'<a href="#'+url+'"><b>'+title+' ↗</b><strong>'+value+'</strong><small>'+detail+'</small></a>').join('')
}
function brief(page){
  const r=runs[idx], diff=runDiff(idx), bad=diff.filter(d=>d.bad)
  const date=time(r.date).slice(0,10), s=stats(r.tests)
  const groups=new Map()
  const rows=bad.map(d=>{
    const [reason,source]=diagnose(d.t)
    groups.set(reason,(groups.get(reason)||0)+1)
    return [jobLink(r,d.t,esc(d.key)),reason,source,d.kind,regression(d)]
  })
  $('caption').textContent=date+' · '+r.sha.slice(0,8)+' · '+(labels[r.result]||r.result||'进行中')+' · 北京时间'
  const picker='<div class="line"><select id="briefDate" aria-label="简报日期">'+$('dates').innerHTML+'</select><a href="'+base+r.id+'">GitHub 运行 ↗</a></div>'
  if(page==='failures'){
    const logs=bad.filter(d=>hints[d.t[0]]).length
    $('report').innerHTML=picker+'<p>本轮 '+bad.length+' 个失败 Job，其中 '+logs+' 个有日志扫描记录。没有日志时仅使用结论和测量值。</p><div class="reason">'+[...groups].map(([key,n])=>'<span class="flag other">'+key+' × '+n+'</span>').join('')+'</div>'+
      '<p>优先采用 GitHub 异常结论和实测 / 基线，再参考近期日志关键词。分类是排查线索，同一任务可能有多个异常。首次失败为窗口内观测，候选 PR 来自最近七个相邻提交区间的提交信息，仅供排查。★ NPU / Ascend / CANN / HCCL / Model keywords.</p>'+
      (rows.length?table(['失败 Job','分类','依据','变化','首次观测与候选 PR'],rows):'<div class="panel">本轮未观察到失败的测试 Job。</div>')
  }else{
    const lines=['# SGLang NPU Nightly · '+date+(r.result?'':'（进行中）'),'',
      'main · '+r.sha.slice(0,8)+' · 第 '+r.attempt+' 次尝试 · '+(labels[r.result]||r.result||'未结束'),
      '整轮记录 '+base+r.id,'','## 测试结果','',
      '通过率 '+pct(s.rate)+'，'+s.n+' 通过，'+s.m+' 失败，'+(r.tests.length-s.total)+' 其他。']
    for(const group of new Set(r.tests.map(t=>t[3]))){
      const q=stats(r.tests.filter(t=>t[3]===group))
      lines.push('- '+group+'　'+q.n+' / '+q.total+'　'+pct(q.rate))
    }
    lines.push('','## 失败与恢复','')
    for(const d of diff)lines.push('- '+d.kind+'　['+d.key+']('+base+r.id+'/job/'+d.t[0]+')'+(d.bad?'　'+diagnose(d.t).join(' · '):''))
    if(!diff.length)lines.push('未观察到失败或恢复。')
    const measured=r.tests.filter(t=>Object.keys(samples[t[0]]?.values||{}).length)
    lines.push('','## 精度与性能','',measured.length+' 个 Job 有读数，'+measured.filter(t=>misses(t).length).length+' 个至少一项未达到报告基线。')
    for(const t of measured)for(const k of misses(t))lines.push('- '+t[1]+'　'+metricNames[k]+' 实测 '+samples[t[0]].values[k]+' / 基线 '+samples[t[0]].baseline[k])
    lines.push('','按最近 '+runs.length+' 轮窗口的同名 Job 比较。分类仅供排查，缺测不计零。','快照 '+time(stamp)+' 北京时间')
    const text=lines.join('\n')
    $('report').innerHTML=picker+'<div class="line"><button id="copyDaily">复制 Markdown</button><a id="saveDaily" download="npu-'+date+'.md">下载 Markdown ↓</a></div><pre id="dailyText"></pre>'
    $('dailyText').textContent=text
    $('saveDaily').href='data:text/markdown;charset=utf-8,'+encodeURIComponent(text)
    $('copyDaily').onclick=async()=>{
      const button=$('copyDaily')
      try{await navigator.clipboard.writeText(text);button.textContent='已复制'}
      catch{window.getSelection().selectAllChildren($('dailyText'));button.textContent='已选中，请手动复制'}
    }
  }
  $('briefDate').value=idx
  $('briefDate').onchange=e=>{idx=Number(e.target.value);dates();render();brief(page)}
}

function addChart(sets,format){
  const panel=document.createElement('div')
  panel.className='panel'
  panel.innerHTML='<h2>实测与基线</h2><div class="chartPick"><select id="metricPick" aria-label="指标"></select><select id="casePick" aria-label="测试配置"></select></div><p id="readout"></p><div class="scroll" id="plot"></div><small>绿色实线为实测，橙色虚线为报告基线。横轴仅列有测量的日期，点击实测点查看 Job。</small>'
  const details=document.createElement('div')
  details.className='chartDetails'
  details.append(...$('report').childNodes)
  $('report').replaceChildren(panel,details)
  const metric=$('metricPick'), config=$('casePick')
  for(const [k,v] of Object.entries(metricNames)){
    if(sets.some(a=>a[0].key===k))metric.add(new Option(v,k))
  }
  function plot(){
    const series=sets[Number(config.value)]
    const last=series.at(-1)
    $('readout').textContent=day(last.r)+(last.r.result?'':' *')+' · 实测 '+format(last.key,last.value)+' · 基线 '+format(last.key,last.limit)+' · '+series.length+' 次测量'
    const values=series.flatMap(p=>[p.value,p.limit]).filter(Number.isFinite)
    const lo=Math.min(...values),hi=Math.max(...values)
    const pad=(hi-lo)*0.2||Math.abs(hi)*0.05||1
    const y=v=>205-175*(v-lo+pad)/(hi-lo+2*pad)
    const x=i=>series.length===1?460:136+i*650/(series.length-1)
    let svg=''
    for(let i=0;i<=(hi===lo?0:2);i++){
      const v=lo+(hi-lo)*i/2
      svg+='<path d="M118 '+y(v)+'H810" stroke="#dfe6eb"/><text x="110" text-anchor="end" y="'+(y(v)+5)+'">'+format(last.key,+v.toPrecision(6))+'</text>'
    }
    for(const field of ['limit','value']){
      const color=field==='limit'?'#b96914':'#078373'
      series.forEach((p,i)=>{
        if(p[field]==null)return
        const prev=series[i-1]
        if(prev?.[field]!=null)svg+='<line x1="'+x(i-1)+'" y1="'+y(prev[field])+'" x2="'+x(i)+'" y2="'+y(p[field])+'" stroke="'+color+'" stroke-width="2.5" '+(field==='limit'?'stroke-dasharray="6 5"':'')+'/>'
        svg+='<a href="'+base+p.r.id+'/job/'+p.t[0]+'"><title>'+day(p.r)+' · '+(field==='limit'?'基线 ':'实测 ')+format(p.key,p[field])+'</title><circle cx="'+x(i)+'" cy="'+y(p[field])+'" r="5" fill="'+color+'"/></a>'
        if(field==='value'&&(i===series.length-1||i%Math.ceil(series.length/7)===0&&series.length-1-i>=Math.ceil(series.length/14)))svg+='<text x="'+x(i)+'" y="231" text-anchor="middle">'+day(p.r)+'</text>'
      })
    }
    $('plot').innerHTML='<svg viewBox="0 0 840 250" style="width:100%;min-width:540px;fill:#536581" aria-label="实测与基线趋势">'+svg+'</svg>'
  }
  config.onchange=plot
  metric.onchange=()=>{
    const previous=config.selectedOptions[0]?.text
    config.replaceChildren()
    sets.forEach((s,i)=>{
      if(s[0].key===metric.value)config.add(new Option(s[0].t[1],i,false,s[0].t[1]===previous))
    })
    plot()
  }
  metric.onchange()
}
