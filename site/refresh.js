function localizeArchive(rows){
  if(!isEN)return
  for(const r of rows)for(const t of [...r.tests,...(r.first||[])]){
    if(t[3]==='\u591a\u673a')t[3]='Multi-node'
    if(t[3]==='\u5176\u4ed6')t[3]='Other'
  }
}

function startRefresh(){
  if(!['http:','https:'].includes(location.protocol))return
  const root=new URL('.',document.querySelector('script[src$="data.js"]').src)
  const interval=5*60*1000
  let lastCheck=Date.now(),busy=false,pinned=false
  document.addEventListener('change',e=>{
    if(['dates','matrixDate','briefDate'].includes(e.target.id))pinned=true
  },true)

  function applySnapshot(next){
    const selected=pinned?runs[idx].id:null
    const compare=['leftRun','rightRun'].map(id=>runs[$(id)?.value]?.id)
    const metric=$('metricPick')?.value,series=$('casePick')?.selectedOptions[0]?.text
    const x=scrollX,y=scrollY
    const panels=()=>document.querySelectorAll('.scroll,.records')
    const offsets=Array.from(panels(),el=>[el.scrollLeft,el.scrollTop])
    const opened=Array.from(document.querySelectorAll('details'),el=>el.open)
    localizeArchive(next.archive)
    ;({archive,stamp,feeds,samples,hints,extra}=next)
    runs=archive.slice(-Number($('range').value))
    idx=runs.findIndex(r=>r.id===selected)
    if(idx<0){
      pinned=false
      idx=runs.findLastIndex(r=>r.result)
    }
    dates()
    drawFeeds()
    render()
    if(!$('analysis').hidden){
      report($('report').dataset.view)
      if($('leftRun')){
        compare.forEach((id,i)=>{
          const pos=runs.findIndex(r=>r.id===id)
          if(pos>=0)$(i?'rightRun':'leftRun').value=pos
        })
        $('leftRun').onchange()
      }
      const pick=$('metricPick'),config=$('casePick')
      if(pick && Array.from(pick.options).some(o=>o.value===metric)){
        pick.value=metric
        pick.onchange()
        const option=Array.from(config.options).find(o=>o.text===series)
        if(option){config.value=option.value;config.onchange()}
      }
    }
    document.querySelectorAll('details').forEach((el,i)=>el.open=!!opened[i])
    panels().forEach((el,i)=>{if(offsets[i])el.scroll(...offsets[i])})
    window.scrollTo(x,y)
  }

  async function read(file){
    const url=new URL(file,root)
    url.searchParams.set('t',lastCheck)
    const response=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(30000)})
    if(!response.ok)throw Error(file+' '+response.status)
    return response.json()
  }
  async function check(){
    if(document.hidden||busy)return
    updateTimestamp()
    busy=true
    lastCheck=Date.now()
    try{
      const version=await read('version.json')
      if(!(Date.parse(version)>Date.parse(stamp)))return
      const next=await read('snapshot.json')
      if(next?.stamp!==version||!Array.isArray(next.archive)||!next.archive.length||
         !['feeds','samples','hints','extra'].every(k=>next[k]&&typeof next[k]==='object'))return
      applySnapshot(next)
    }catch(error){
      console.warn('Dashboard refresh failed',error)
    }finally{
      busy=false
    }
  }
  setInterval(check,interval)
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden && Date.now()-lastCheck>=interval)check()
  })
}
