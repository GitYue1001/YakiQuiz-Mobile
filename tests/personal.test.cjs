const f=require('./learning-fixture.cjs');
const {YQ,ctx,C,K,state,assert,actions,day,advance,routes}=f,P=YQ.Personal,W=YQ.WordPlan;
const el=v=>({getAttribute:()=>String(v)});
function step(cmd){let m=f.html.match(new RegExp('data-v="(\\d+:'+cmd+')"'));assert(m,cmd+' '+f.html.slice(-180));actions.peStep(el(m[1]));actions.peStep(el(m[1]));}
(async()=>{
const stage=YQ.Progress.getCurrentStage().stage;
for(const lv of ['S0','N5','N4','N3','N2','N1']){
 const list=P.diagnostic(lv);assert.equal(list.length,6);assert.equal(new Set(list.map(x=>x.id)).size,6);
 console.log(lv,list.map(q=>q.skill).join(','));
 if(lv!=='S0')for(const s of ['spell','listen','meaning','use'])assert(list.some(q=>q.skill===s));
 actions.peTest(el(lv));
 for(const q of list){
  assert(f.html.includes(q.head));if(q.skill==='listen'){
   assert(!f.html.includes('fd-choice'));YQ.speak=()=>Promise.resolve(false);step('play');await new Promise(setImmediate);assert(f.html.includes('未能完成播放'));
   YQ.speak=()=>Promise.resolve(true);step('play');await new Promise(setImmediate);assert(f.html.includes('fd-choice'));
  }
  if(q.skill==='spell'){ctx.document.getElementById=k=>k==='peInput'?{value:q.right}:null;step('spell');}
  else step(q.options.indexOf(q.right));step('next');
 }
 assert(f.html.includes('6 / 6'));step('exit');assert.equal(YQ.Progress.getCurrentStage().stage,stage);assert.equal(P.profile(lv).reduce((n,s)=>n+s.n,0),6);
}
assert.equal(state.stats.answered,36);assert(!Object.keys(state.lessons).length);assert(P.valid(state.practiceLog));assert(!P.valid([{id:'x'}]));
C.configure(null,'daily',10,true);assert(!P.diagnostic('N1').some(q=>q.skill==='listen'));
const w=W.members('N3')[30],id=W.id(w);C.word(w,'spell',false);C.word(w,'spell',true);C.word(w,'spell',false);C.word(w,'recall',true);
assert.equal(state.practiceLog.filter(x=>x.id===id&&x.s==='spell').length,1);assert(!P.weak('N3'));advance(day);assert(!P.weak('N5')||P.weak('N5').review);assert.equal(P.weak('N3').id,id);assert.equal(P.weak('N3').skill,'spell');
let resumed=0;P.before('N3',null,()=>resumed++);assert(f.html.includes('peInput'));step('skip');assert.equal(resumed,1);assert.notEqual(P.weak('N3')?.id,id);
for(const n of Object.values(K.lessons))state.lessons[n.lesson.i]=1;
for(const lv of ['N5','N4','N3','N2','N1']){const count=W.members(lv).filter(x=>P.link(W.id(x),lv)).length;assert(count>0);console.log('linked',lv,count);}
const ws=W.members('N2').slice(22,26);for(let i=0;i<4;i++){advance(day);for(const x of ws){C.word(x,'meaning',false);C.word(x,'spell',true);}}
assert.equal(P.tune('meaning').factor,0.9);assert.equal(P.tune('spell').factor,1.1);assert.equal(P.tune('listen').factor,1);
assert.equal(C.evidence(W.id(ws[3]),'spell').due-f.now,Math.round(14*day*1.1));actions.peDefault();assert.equal(P.tune('spell').factor,1);assert.equal(P.tune('meaning').boost,0);actions.peDefault();advance(91*day);assert.equal(P.tune('spell').factor,1);assert.match(P.advice('N2'),/样本不足/);
assert.equal((routes['/growth']().match(/data-act="peTest"/g)||[]).length,6);actions.backupSave();assert(f.file);console.log('PASS placement, evidence, dispatch, tuning, expiry, backup');
})().catch(e=>{console.error(e);process.exitCode=1;});
