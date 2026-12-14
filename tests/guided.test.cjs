const f=require('./learning-fixture.cjs');
const {assert,actions,YQ,ctx,S,C,home,state,routes,data}=f;
const W=YQ.WordPlan,view=()=>routes['/guided']();
const el=v=>({getAttribute:()=>v,setAttribute(){}});
function press(name,twice=false){
 const match=view().match(new RegExp('data-v="(\\d+:'+name+')"'));
 assert(match,'no action '+name+' in '+view().slice(-360));
 actions.gwStep(el(match[1]));if(twice)actions.gwStep(el(match[1]));
}
let launched=0;YQ.launchStudyNode=()=>launched++;
assert.equal(W.focused(),false);assert.equal(W.summary('N5').total,819);
const all=['N5','N4','N3','N2','N1'].flatMap(b=>W.members(b).map(W.id));
assert.equal(new Set(all).size,8564);assert.equal(YQ.Guided.featured().length,20);
const cat=S.vocabKey('猫','ねこ'),dog=S.vocabKey('犬','いぬ');
assert.match(home(),/综合学习/);actions.opStudy();assert.match(view(),/猫が|猫/);assert.match(view(),/我喜欢猫/);
assert(!S.getCard(cat));press('next',true);assert.match(view(),/我喜欢狗/);press('next');assert(!view().includes('我喜欢猫'));
press('show');press('miss',true);press('show');press('ok');press('show');press('ok');
assert.equal(S.getCard(cat).reps,1);assert.equal(S.getCard(dog).reps,1);assert.equal(state.stats.answered,0);assert.equal(state.stats.correct,0);assert.equal(C.day().returns,2);
assert.equal(C.evidence(cat,'recall').run,0);assert.equal(S.getCard(cat).due,f.now+600000);
press('variant1');assert.match(view(),/我喜欢狗/);press('finish');assert.match(view(),/首次回想记得 1 个/);assert.equal(launched,0);press('course');assert.equal(launched,0);assert.match(routes['/foundation'](),/从两个音开始/);
for(const cmd of ['ask','0','next']){
 const token=routes['/foundation']().match(new RegExp('data-v="(\\d+:'+cmd+')"'));assert(token);actions.fdStep(el(token[1]));
}
assert.equal(launched,1);
assert(!data['yq_unit_kana_s0-01']);actions.wpMode(el('words'));assert.match(home(),/练过 2 \/ 819 词/);
assert.equal(JSON.parse(data['yakiquiz.state.v1']).settings.studyMode,'words');actions.opStudy();assert(!view().includes(':course'));assert.match(view(),/咖啡店/);
assert(!W.pick('N5',null,true).items.some(it=>W.id(it.word)===cat));f.advance(600001);assert.equal(W.pick('N5',null,true).items[0].word.w,'猫');
const other=W.members('N4')[0],key=W.id(other);state.words.saved.push(other);S.getAllCards();assert(!S.getCard(key));
actions.wpBook(el('saved'));assert.equal(W.summary('saved').total,1);assert.equal(W.pick('N5',null,true).items.length,1);
actions.wpBook(el('plan'));assert.match(home(),/去查词/);actions.wpPlan(el(key));assert.equal(S.getCard(key).reps,0);assert.equal(W.summary('plan').practiced,0);
assert.equal(W.pick('N5',null,true).items.length,1);actions.wpPlan(el(key));assert(!S.getCard(key));actions.wpPlan(el(key));home();actions.opStudy();press('next');press('show');press('ok');assert.match(view(),/暂无到期/);assert.equal(launched,1);actions.wpPlan(el(key));assert.equal(S.getCard(key).reps,1);
assert.equal(JSON.parse(data['yakiquiz.state.v1']).words.saved.length,1);assert.equal(W.summary('plan').total,0);
assert.equal(W.summary('N4').practiced,1);assert.equal(W.summary('N5').practiced,2);
console.log('PASS guided lessons, 8564 distinct keys, mode persistence, retry/duplicate isolation, saved vs plan, course handoff');

// Check the actual picker at the end of every book without creating thousands of test review events.
const originalGet=S.getCard;
for(const b of ['N5','N4','N3','N2','N1']){
  const list=W.members(b),last=list[list.length-1];state.settings.wordBook=b;
  S.getCard=k=>k===W.id(last)?null:{reps:3,state:'review',s:22,due:f.now+60000};
  assert.equal(W.summary(b).mastered,list.length-1);
  for(const solo of [true,false]){
    const items=W.pick(b,null,solo).items;assert.equal(items.length,1);assert.equal(W.id(items[0].word),W.id(last));
  }
}
S.getCard=originalGet;
// Existing data: promoted custom cards retain review dates, homographs stay separate.
const old=JSON.parse(data.yq_srs_v1);
old.cards['u:私']={type:'u',w:'私',r:'わたくし',m:'我',reps:4,s:10,state:'review',due:f.now+f.day};
data.yq_srs_v1=JSON.stringify(old);f.run('js/srs');const migrated=ctx.YQ_SRS;
assert.equal(migrated.getCard('v:私|わたくし').reps,4);assert.equal(migrated.getCard('v:私|わたくし').due,f.now+f.day);assert(!migrated.getCard('v:私|わたし'));assert(!migrated.getCard('u:私'));
console.log('PASS all book tails, verified progress and saved-card migration');
