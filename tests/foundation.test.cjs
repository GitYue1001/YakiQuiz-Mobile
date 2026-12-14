const f=require('./learning-fixture.cjs');
const {ctx,YQ,C,state,actions,routes,home,assert,data,advance,day}=f;
const all=ctx.YQ_FOUNDATION,F=YQ.Foundation,view=()=>routes['/foundation']();
const stage=()=>YQ.Progress.getCurrentStage().stage;
const el=v=>({getAttribute:()=>v});
function tap(cmd){
 const token=view().match(new RegExp('data-v="(\\d+:'+cmd+')"'));
 assert(token,'missing '+cmd+' in '+view().slice(-390));
 actions.fdStep(el(token[1]));actions.fdStep(el(token[1]));
}
function round(score){
 tap('test');const prompts=new Set();
 for(let i=0;i<5;i++){
  const v=view();prompts.add(v.match(/fd-prompt[^>]+>(.*?)<\/div>/)[1]);assert(!v.includes('正确答案'));
  tap(i<score?0:1);assert.match(view(),/正确答案/);tap('next');
 }
 assert.equal(prompts.size,5);return prompts;
}
const ids=Array.from(all,x=>x.id);
assert.deepEqual(ids.slice(0,8),Array.from({length:8},(_,i)=>'s0-0'+(i+1)));
assert.deepEqual(ids.slice(8),Array.from(ctx.YQ_LESSONS.filter(x=>x.lv==='N5'),x=>x.i));
assert.equal(new Set(ids).size,18);
for(const u of all){
 assert.equal(u.example.split('｜').length,u.translation.split('｜').length);
 assert.equal(new Set(u.items.map(q=>q[0])).size,3);
 for(const q of u.items){assert.equal(q.length,6);assert(q.every(x=>x.trim()));assert.equal(new Set(q.slice(2,5)).size,3);}
 actions.fdLesson(el(u.id));assert(view().includes(u.tip));assert.equal((view().match(/data-act="speak"/g)||[]).length,u.example.split('｜').length);
}
assert(!state.stats.answered);home();actions.fdCheck(el('S0'));assert(!view().includes(':test'));
actions.fdLesson(el('l07'));tap('ask');assert.match(view(),/机の上/);tap(1);assert.match(view(),/普通物品/);tap('next');assert.match(view(),/駅の前/);tap(0);tap('next');
assert.equal(C.evidence('s:foundation:l07','use').n,1);assert.equal(state.stats.answered,1);assert(!Object.keys(state.lessons).length);
assert(!F.suggest('N5',{id:'l07'}));advance(day);assert.equal(F.suggest('N5',{id:'l07'}).id,'l07');
assert.equal(F.suggest('N5',{id:'l06'}).id,'l06');
for(let i=0;i<2;i++){actions.fdLesson(el('s0-01'));tap('ask');tap(0);tap('next');}
actions.fdLesson(el('s0-01'));assert.match(view(),/看提示/);tap('ask');tap(1);home();actions.fdLesson(el('s0-01'));assert(!view().includes('看提示'));
for(const id of ids.slice(0,8))for(const k of ['kana','words','flick'])data['yq_unit_'+k+'_'+id]='1';
assert.match(home(),/阶段小测/);assert(!home().includes('UNIT 00'));assert.equal(stage(),'S0');
state.settings.studyMode='words';assert.match(home(),/开始背词/);state.settings.studyMode='mixed';
home();actions.opStudy();tap('test');tap(0);home();assert.equal(F.result('S0').rounds,0);assert.equal(stage(),'S0');
actions.opStudy();const first=round(3);assert.equal(F.result('S0').score,3);assert.equal(stage(),'S0');
assert.match(home(),/补练 2 个主题/);actions.opStudy();tap('repair');
for(const id of F.result('S0').miss){assert(view().includes(all.find(u=>u.id===id).title));tap('ask');tap(0);tap('next');}
assert.equal(stage(),'S0');assert.equal(F.result('S0').score,3);assert.match(view(),/补练结束/);
tap('test');for(let i=0;i<4;i++){assert(!first.has(view().match(/fd-prompt[^>]+>(.*?)<\/div>/)[1]));tap(0);tap('next');}
const save=YQ.save;YQ.save=()=>false;tap(1);assert.match(view(),/重试保存/);assert.equal(F.result('S0').score,3);assert.equal(stage(),'S0');
const n=state.stats.answered;YQ.save=save;tap('save');tap('next');assert.equal(state.stats.answered,n);assert.equal(stage(),'N5');assert.match(view(),/本轮达标/);assert.equal(F.result('S0').miss.length,1);
assert.match(home(),/YQ \/ N5/);assert.match(home(),/l06/);
for(const id of ids.slice(8)){state.lessons[id]=1;for(const kind of ['words','quiz'])data['yq_unit_'+kind+'_'+id]='1';}
assert.match(home(),/阶段小测/);actions.opStudy();round(2);assert.equal(stage(),'N5');tap('continue');assert.equal(stage(),'N4');assert.equal(F.result('N5').status,'continued');assert.match(routes['/growth'](),/已自主继续/);
actions.fdCheck(el('S0'));round(1);assert.equal(stage(),'N4');assert.equal(F.result('S0').status,'passed');
assert(F.valid(state.foundation));assert(!F.valid({...state.foundation,N5:{...state.foundation.N5,miss:['l03','l03','l03']}}));
assert(C.valid(C.prefs()));assert.equal(C.summary().listen.n,0);
(async()=>{
 actions.backupSave();const file=f.file;assert(file);YQ.Backup.receive('saved','');
 delete state.foundation;actions.backupSave();const legacy=f.file;assert.notEqual(legacy,file);YQ.Backup.receive('saved','');
 YQ.Backup.receive('loaded',file);await Promise.resolve();assert.equal(f.reload,1);assert.equal(JSON.parse(data['yakiquiz.state.v1']).foundation.N5.status,'continued');
 YQ.Backup.receive('loaded',legacy);await Promise.resolve();assert.equal(f.reload,2);assert(!JSON.parse(data['yakiquiz.state.v1']).foundation);
 f.run('js/foundation');assert.equal(stage(),'N4');assert.equal(state.foundation.S0.status,'legacy');assert.equal(state.foundation.N5.status,'legacy');
 actions.fdCheck(el('N5'));round(0);assert.equal(stage(),'N4');assert.equal(state.foundation.N5.status,'legacy');
 console.log('PASS 18 topics, 54 items, hint fade, retries, two checks, continuation, storage failure, migration and both backups');
})();
