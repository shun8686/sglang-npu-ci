const sources = {
  pr: ['PR CI', '拉取请求 · 仅工作流结论'],
  daily: ['PR 定时巡检', '每日两次 · main'],
  image: ['Nightly 镜像', '定时构建 · main'],
  release: ['Release 镜像', '版本标签推送'],
  coverage: ['精准选测基线', '定时采集 · 非行覆盖率'],
  kernel: ['NPU 算子', 'sgl-kernel-npu · 定时测试']
}
const labels = {success:'成功',failure:'失败',action_required:'待审批',cancelled:'已取消',
  queued:'排队中',in_progress:'运行中',waiting:'等待中',pending:'待执行',timed_out:'超时',skipped:'跳过'}
const root = k => k==='kernel' ? base.replace('/sglang/', '/sgl-kernel-npu/') : base
const tag = s => '<span class="flag '+(s==='action_required'?'live':cls(s))+'">'+(labels[s]||esc(s))+'</span>'
const shortTime = r => time(r.date).slice(5,16)
function drawFeeds(){
  const data = typeof feeds==='undefined'?{}:feeds
  $('feeds').innerHTML = Object.entries(sources).map(([key,[title,hint]])=>{
    const list = data[key]
    const head = '<h2>'+title+'</h2><small>'+hint+'</small>'
    if(!list?.length) return '<article>'+head+'<p>'+(list?'暂无记录':'采集不可用')+'</p></article>'
    const counts = new Map()
    for(const r of list) counts.set(r.result,(counts.get(r.result)||0)+1)
    const last = list[0], good = list.find(r=>r.result==='success')
    const history = list.slice(0,14).reverse().map(r=>
        '<a class="'+(r.result==='action_required'?'live':cls(r.result))+'" href="'+root(key)+r.id+'" title="'+shortTime(r)+' · '+r.result+'" aria-label="'+shortTime(r)+' '+r.result+'"></a>').join('')
    const stats = [...counts].map(([s,n])=>(labels[s]||esc(s))+' '+n).join(' · ')
    const rows = list.map(r=>'<a class="record" href="'+root(key)+r.id+'"><span>'+shortTime(r)+'　'+(r.pr?'#'+r.pr:r.sha)+'</span>'+tag(r.result)+'</a>').join('')
    return '<article>'+head+'<div class="recent"><a href="'+root(key)+last.id+'">'+shortTime(last)+' ↗</a>'+tag(last.result)+'</div>'+
      '<div class="bars">'+history+'</div><p>'+stats+'</p><small>最近成功　'+(good?'<a href="'+root(key)+good.id+'">'+shortTime(good)+'</a>':'窗口内无')+'</small>'+
      '<details><summary>查看 '+list.length+' 次运行</summary><div class="records">'+rows+'</div></details></article>'
  }).join('')
  updateTimestamp()
}

function updateTimestamp(){
  $('updated').textContent = '北京时间 · '+time(stamp).slice(0,16)+' 更新'
  if(Date.now()-Date.parse(stamp)>7200000) $('updated').textContent+=' · 数据超过 2 小时未更新'
}

function changes(history, index){
  const result=[]
  for(const [key,t] of history[index]){
    if(!fail(t[2]) && t[2]!=='success') continue
    const prior=[]
    for(let i=index-1;i>=0;i--){
      const status=history[i].get(key)?.[2]
      if(status==='success'||fail(status)) prior.push({i,status})
    }
    const prev=prior[0]
    const bad=fail(t[2])
    if(!bad && !fail(prev?.status)) continue
    const good=prior.find(x=>x.status==='success')
    const count=1+(good?prior.indexOf(good):prior.length)
    const kind=!bad?'恢复':!prev?'首次观测失败':count===1?'新增失败':'连续失败 × '+count
    result.push({key,t,kind,good,bad})
  }
  return result.sort((a,b)=>Number(b.bad)-Number(a.bad)||jobCompare(a.t,b.t))
}
function drawChanges(history,index){
  const r=runs[index], diff=changes(history,index)
  drawSummary(r,diff)
  $('alerts').innerHTML=diff.map(({key,t,kind,good,bad})=>{
    const from=good&&runs[good.i]
    const compare=bad&&from&&from.sha!==r.sha?'<a href="https://github.com/sgl-project/sglang/compare/'+from.sha+'...'+r.sha+'">'+from.sha.slice(0,8)+' → '+r.sha.slice(0,8)+' ↗</a>':''
    return '<div class="alert"><span class="flag '+(bad?'bad':'ok')+'">'+kind+'</span><a href="'+base+r.id+'/job/'+t[0]+'">'+esc(key)+' ↗</a><small>'+compare+'</small></div>'
  }).join('')||'<p>本轮暂无可识别的失败或恢复。</p>'
  $('alertNote').textContent=day(r)+' · 回看窗口内最近可比结果，略过缺测和跳过项。右侧为上次通过至本轮的代码差异。'
}
