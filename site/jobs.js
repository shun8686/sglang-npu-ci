const collator = new Intl.Collator('en', {numeric:true,sensitivity:'base'})
function jobCompare(a,b){
  const platform=t=>({A3:0,A5:1,'多机':2}[t[3]]??3)
  const suite=k=>k.includes('-acc-')?1:k.includes('-perf-')?2:0
  const clean=k=>k.replace(/^test_npu_/,'').replace(/^nightly-(acc-|perf-)?(test-)?/,'')
  return platform(a)-platform(b)||suite(a[1])-suite(b[1])||
    collator.compare(clean(a[1]),clean(b[1]))||collator.compare(a[1],b[1])
}
function sortedJobs(maps,index){
  const current=maps[index], catalog=new Map(), failures=new Map()
  for(const m of maps)for(const [k,t] of m){
    catalog.set(k,t)
    failures.set(k,(failures.get(k)||0)+Number(fail(t[2])))
  }
  const method=$('order').value, word=$('query').value.trim().toLowerCase()
  const rows=[...catalog.keys()].filter(k=>
    (group==='全部'||catalog.get(k)[3]===group)&&k.toLowerCase().includes(word)&&
    (!$('only').checked||fail(current.get(k)?.[2])))
  const score=k=>{
    const t=current.get(k)
    if(method==='count')return -failures.get(k)
    if(method==='name')return 0
    if(!t)return Infinity
    if(method==='failure')return fail(t[2])?0:1
    if(method==='duration')return -(t[4]??-1)
    return 0
  }
  return rows.sort((a,b)=>score(a)-score(b)||(method==='name'?collator.compare(a,b):jobCompare(catalog.get(a),catalog.get(b))))
}

function benchmarks(list){
  const metrics={accuracy:'精度',throughput:'吞吐',ttft:'TTFT',tpot:'TPOT'}
  const records=new Map()
  let empty=0, available=0
  for(const r of list)for(const t of r.tests){
    const sample=samples[t[0]]
    if(!sample)continue
    if(Object.keys(sample.values).length)available++; else empty++
    for(const [key,value] of Object.entries(sample.values)){
      const id=t[1]+'|'+key
      if(!records.has(id))records.set(id,[])
      records.get(id).push({r,t,key,value,limit:sample.baseline[key]})
    }
  }
  $('caption').textContent='多机 GPQA 与性能报告 · 每个指标取最近一次有效测量。点击配置查看 Job，展开历史对照每轮基线。'
  const format=(key,v)=>v==null?'—':key==='accuracy'?Number((v*100).toFixed(3))+'%':v+(key==='throughput'?'':' ms')
  const badge=({key,value,limit})=>{
    if(limit==null)return '无基线'
    const good=['ttft','tpot'].includes(key)?value<=limit:value>=limit
    return good?'<span class="flag ok">达标</span>':'<span class="flag bad">未达标</span>'
  }
  const sets=[...records.values()].sort((a,b)=>jobCompare(a[0].t,b[0].t))
  const measured=new Set(sets.flat().map(x=>x.r.id))
  $('report').innerHTML='<p>窗口内 '+measured.size+' 轮有测量，'+available+' 份有效报告，'+empty+' 份无测量值 · * 整轮未结束。吞吐保留报告原值，单位随用例而异。缺失报告不计零，单项达标不代表整个 Job 成功。</p>'+
    Object.entries(metrics).map(([key,title])=>{
      const series=sets.filter(a=>a[0].key===key)
      if(!series.length)return ''
      return '<h2 class="family">'+title+(['ttft','tpot'].includes(key)?' ↓':' ↑')+'</h2>'+
        table(['配置 / 历史','测量日期','实测','基线','单项'],series.map(a=>{
          const x=a.at(-1)
          const history=a.slice().reverse().map(y=>'<p>'+jobLink(y.r,y.t,day(y.r)+(y.r.result?'':' *'))+'　'+format(key,y.value)+' / '+format(key,y.limit)+'　'+badge(y)+'</p>').join('')
          return [jobLink(x.r,x.t,esc(x.t[1]))+'<details><summary>'+a.length+' 次测量</summary>'+history+'</details>',day(x.r)+(x.r.result?'':' *'),format(key,x.value),format(key,x.limit),badge(x)]
        }))
    }).join('')||''
  $('report').insertAdjacentHTML('beforeend','<a href="https://github.com/shun8686/sglang-npu-ci/tree/metrics-history">查看按月归档的原始数值 ↗</a>')
  if(sets.length)addChart(sets,format)
  if(!sets.length)$('report').innerHTML+='<p>暂无可读取的测量值。</p>'
}
