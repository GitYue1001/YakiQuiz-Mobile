// Independent local learners. Synthetic first attempts, not learner outcomes.
for(const [lv,correct,factor] of [['N5',2,.9],['N3',3,1],['N1',4,1.1]]){
 delete require.cache[require.resolve('./learning-fixture.cjs')];
 const f=require('./learning-fixture.cjs'),{C,YQ,actions,state,assert,ctx}=f,P=YQ.Personal,W=YQ.WordPlan;
 const el=v=>({getAttribute:()=>v});
 function step(k){const m=f.html.match(new RegExp('data-v="(\\d+:'+k+')"'));assert(m,k);actions.peStep(el(m[1]));actions.peStep(el(m[1]));}
 C.configure(lv,'daily',10,true);f.home();actions.opStudy();const page=f.routes['/guided']();assert.match(page,/已静音/);assert(!page.includes('gw-play'));
 const words=W.members(lv).slice(30,35);let hits=0;
 for(let d=0;d<30;d++){
  if(d){const q=P.weak(lv);assert.equal(q.id,W.id(words[4]));assert.equal(q.skill,'spell');hits++;}
  words.slice(0,4).forEach((w,i)=>{C.word(w,'meaning',i<correct);C.word(w,'meaning',true);C.word(w,'recall',true);});
  C.word(words[4],'spell',false);assert(!P.weak(lv));f.advance(f.day);
 }
 assert.equal(state.practiceLog.length,150);assert.equal(state.practiceLog.filter(x=>x.ok).length,30*correct);assert.equal(P.tune('meaning').factor,factor);
 let next=0;P.before(lv,null,()=>next++);step('exit');assert.equal(next,0);P.before(lv,null,()=>next++);step('skip');assert.equal(next,1);
 console.log(lv,'first',state.practiceLog.length,'hits',hits,'factor',factor);
 actions.peTest(el(lv));for(let i=0;i<6;i++)step('skip');assert.match(f.html,/本次未作答/);assert.equal(state.practiceLog.length,150);step('exit');
 let rows=[{open:true},{open:false},{open:true}];const view={scrollTop:550,querySelectorAll:()=>rows};ctx.document.getElementById=id=>id==='view'?view:null;
 YQ.render=()=>{view.scrollTop=0;rows=rows.map(()=>({open:false}));};actions.peDefault();assert.equal(view.scrollTop,550);assert.deepEqual(rows.map(d=>d.open),[true,false,true]);assert.equal(P.tune('meaning').factor,1);
 assert.equal(YQ.Progress.getCurrentStage().stage,lv);
}
