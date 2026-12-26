const assert = require('node:assert/strict')
const vm = require('node:vm')
const fs = require('node:fs')
const test = require('node:test')

for(const isEN of [false,true])test('snapshot refresh '+(isEN?'EN':'ZH'), async()=>{
  const run=id=>({id,result:'success',tests:[[id,'job','success','\u591a\u673a']]})
  let tick,version='2026-12-01T00:00:00Z',payload,requests=0,draws=0,checks=0
  const events={}
  const panel={scrollLeft:123,scrollTop:45,scroll(x,y){this.scrollLeft=x;this.scrollTop=y}}
  const fields={analysis:{hidden:true},range:{value:'7'},query:{value:'npu'}}
  const ctx={
    URL,AbortSignal,isEN,location:{protocol:'https:'},
    document:{
      addEventListener:(name,fn)=>events[name]=fn,
      querySelector:()=>({src:'https://example.org/dashboard/data.js'}),
      querySelectorAll:q=>q.includes('.scroll')?[panel]:[]
    },
    setInterval(fn,ms){assert.equal(ms,300000);tick=fn},
    fetch:async url=>{
      requests++
      const file=url.pathname.split('/').pop()
      assert.equal(url.pathname,'/dashboard/'+file)
      return {ok:file==='version.json'||!!payload,json:async()=>file==='version.json'?version:payload}
    },
    scrollX:0,scrollY:301,window:{scrollTo(x,y){ctx.scrollY=y}},
    $:key=>fields[key],dates(){},drawFeeds(){},updateTimestamp(){checks++},
    render(){draws++;panel.scroll(0,0);ctx.scrollY=0},
    archive:[run(1),run(2)],stamp:version,feeds:{},samples:{},hints:{},extra:{},idx:1
  }
  ctx.runs=ctx.archive
  vm.runInNewContext(fs.readFileSync('site/refresh.js','utf8')+'\nstartRefresh()',ctx)
  await tick()
  assert.equal(requests,1)
  version='2026-12-02T00:00:00Z'
  await tick() // missing snapshot
  payload={archive:[run(2),run(3)],stamp:ctx.stamp,feeds:{},samples:{},hints:{},extra:{}}
  await tick() // inconsistent deployment
  assert.equal(draws,0)
  payload.stamp=version
  await Promise.all([tick(),tick()])
  assert.equal(draws,1)
  assert.equal(ctx.runs[ctx.idx].id,3)
  assert.equal(ctx.runs[0].tests[0][3],isEN?'Multi-node':'\u591a\u673a')
  ctx.idx=0
  events.change({target:{id:'matrixDate'}})
  version='2026-12-03T00:00:00Z'
  payload={...payload,stamp:version,archive:[run(1),run(2),run(3),run(4)]}
  await tick()
  assert.equal(ctx.runs[ctx.idx].id,2)
  assert.equal(ctx.scrollY,301)
  assert.equal(panel.scrollLeft,123)
  assert.equal(fields.query.value,'npu')
  ctx.document.hidden=true
  await tick()
  assert.equal(requests,9)
  assert.equal(checks,5)
})
