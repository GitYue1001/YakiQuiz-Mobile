// Offline tests: real curriculum, scheduler and progress; fake clock and storage; no modal host allowed.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert/strict');
const base = path.resolve(__dirname, '../android/app/assets');
const src = name => fs.readFileSync(path.join(base,name), 'utf8');
for (const file of ['app','core','recall','screens','kana_drills','quiz','word_drills','flick','coach','pitch','journey','atlas','mission','progress','knowledge','sfx','guide','update','backup','lab'].map(f=>'js/'+f+'.js').concat('css/app.css','css/mission.css','index.html')) {
  assert.equal(src(file), fs.readFileSync(path.resolve(__dirname,'../ios/Resources/assets',file),'utf8'), file);
  if (file.endsWith('.js')) new vm.Script(src(file), {filename:file});
}
let clock = new Date(2026,10,23,21).getTime();
class FakeDate extends Date { constructor(...args) { super(...(args.length?args:[clock])); } static now(){return clock;} }
function boot(data={}, items={}) {
  const route={name:'/lesson/:id'}, actions={}, routes={};
  let advances=0;
  const YQ={state:{lessons:{},settings:{},words:{known:{},saved:[]},stats:{}}, esc:String, toast(){}, shuffle:x=>x.slice(),sample:(x,n)=>x.slice(0,n),
    action:(name,f)=>actions[name]=f, route:(name,f)=>routes[name]=f, current:()=>route, haptic(){}, render(){advances++},
    sheet:()=>assert.fail("unexpected interruption"), KanaDrills:{getStats:()=>({items})}};
  const ctx={YQ,console,document:{addEventListener(){},getElementById(){return null;}},location:{hash:'#/lesson/test'}, Date:FakeDate, setTimeout:()=>1,clearTimeout(){},
    localStorage:{getItem:k=>data[k]||null,setItem:(k,v)=>data[k]=v,removeItem:k=>delete data[k]}};
  ctx.window=ctx;
  ctx.YQ_DATA={vocabOfLevel:lv=>ctx.YQ_VOCAB.filter(v=>v.lv===lv)};
  vm.createContext(ctx);
  for(const name of ['data/kana','data/lessons','data/vocab','js/srs','js/progress','js/recall','js/screens']) {
    let code=src(name+'.js');
    if(name==='js/screens') code=code.replace('  function s0UnitWords(unit) {','  global.units = buildCampaignUnits; global.startLesson = ensureLessonMicro;\n  function s0UnitWords(unit) {');
    vm.runInContext(code,ctx,{filename:name,timeout:3000});
  }
  const plan=(context={stage:'N5'})=>YQ.Recall.plan(context);
  return {data,ctx,YQ,actions,plan,advanced:()=>advances,srs:ctx.YQ_SRS};
}
const day=86400000, first=clock;
let t=boot();assert.equal(t.plan(),null);
const lesson=t.ctx.YQ_LESSONS.find(l=>l.lv==='N5');
const item=lesson.words[0], cardKey=t.srs.vocabKey(item[0],item[1]);
t.YQ.Progress.enrollLesson(lesson.i);t.srs.flush();assert(t.srs.getCard(cardKey));
assert.equal(t.plan(),null,'no same-day preview');
clock+=11*3600000;t=boot(t.data);assert.equal(t.plan({stage:'S0'}),null);
let q=t.plan({stage:'N5',text:item[0]});assert.equal(q.recall.id,cardKey);assert.equal(q.head,q.speak);assert(q.options.length>=2);
assert.equal(t.srs.getCard(cardKey).reps,0);t.YQ.Recall.answer(q,false);t.YQ.Recall.answer(q,true);assert.equal(t.srs.getCard(cardKey).reps,1);
t=boot(t.data);q=t.plan();assert(q.recall.again);t.YQ.Recall.answer(q,true);assert.equal(t.srs.getCard(cardKey).reps,2);
q=t.plan();assert.equal(q.recall.type,'句型');assert.equal(q.speak,q.head);t.YQ.Recall.answer(q,true);
assert.equal(t.srs.getSummary().todayCount,2);assert(t.YQ.Progress.isLessonDone(lesson.i));assert.equal(Object.keys(t.YQ.state.lessons).length,0);
console.log('OK course, overnight, stage, no premature grade, retry after restart, phrase');
const stats={あ:{lastTs:first,dueTs:first+100,ok:1},い:{lastTs:first,dueTs:first+200,ok:1}};
t=boot({},stats);q=t.plan({stage:'S0'});assert.equal(q.recall.type,'假名');assert.equal(q.options[q.answer],'a');t.YQ.Recall.answer(q,true);assert.equal(stats.あ.ok,1);
clock+=day;t=boot(t.data,stats);q=t.plan({stage:'S0',excludeIds:['k:い']});t.YQ.Recall.answer(q,true);assert(JSON.parse(t.data.yq_interleave_v1).memory['k:あ'].due>clock+day);
clock+=day;t=boot(t.data,stats);assert.equal(t.plan({stage:'S0',excludeIds:['k:い']}),null);
t=boot({},stats);t.ctx.localStorage.setItem=()=>{throw Error('quota')};t.YQ.Recall.answer(t.plan(),true);
const u=boot({},stats);u.ctx.startLesson(lesson);const next=()=>u.actions.lessonCardGo({getAttribute:()=>1});next();next();assert.equal(u.advanced(),2);assert(u.plan());
console.log('OK kana, objective score isolation, increasing interval, quota; lessons never interrupted');
const rows = {};
for(let i=1;i<=8;i++) rows['yq_unit_kana_s0-0'+i]='1';
t=boot(rows);const units=t.ctx.units('S0');let allowed='';
for (const unit of units){allowed+=unit.hira;console.log(unit.id,unit.words.map(w=>w.r).join(' '));assert(unit.words.length>=2);for (const word of unit.words){const chars=[...word.r].map(c=>c.replace(/[ァ-ヶ]/g,m=>String.fromCharCode(m.charCodeAt(0)-96)));assert(chars.every(c=>allowed.includes(c)));assert(chars.some(c=>unit.hira.includes(c)));}}
console.log('OK S0 pools and dual-platform parity');

// Expose only the actual internal queue builder in the isolated test VM.
vm.runInContext(src('js/kana_drills.js').replace(/  ensureStyles\(\);\s+patchCore\(\);[\s\S]*?  YQ\.KanaDrills = /,'  global.buildQueue=buildSyncQueue; YQ.KanaDrills = '),t.ctx,{timeout:3000});
for (const row of units) {
  assert.equal(new Set(row.words.map(w=>w.r)).size,row.words.length);
  t.YQ.campaignKanaRow=()=>row;
  const qs=t.ctx.buildQueue();
  const pool = new Set(qs.flatMap(q=>[q.pair.hira,q.pair.kata]));
  if(row.kind!=='yoon')assert.equal(qs.length,row.hira.length*2,row.id);
  for(const q of qs){
    assert.equal(q.choices.length,4);assert.equal(q.choices[q.answerIndex],q.answerChar);
    assert(q.choices.every(c=>pool.has(c)));
    assert(row.kind==='yoon'?/[ゃゅょ]$/.test(q.pair.hira):row.hira.includes(q.pair.hira));
  }
}
console.log('OK eight campaign kana decks including distractors');

const starter=boot(), firstWord=units[0].words[0];
starter.YQ.wordRecallContext=()=>'s0-01';
vm.runInContext(src('js/word_drills.js').replace('  var session = null;', '  var session = {preset:true}; global.gradeTest=gradeWord;'),starter.ctx,{timeout:3000});
starter.ctx.gradeTest(firstWord,4);starter.srs.flush();
const firstKey=starter.srs.vocabKey(firstWord.w,firstWord.r);
assert.equal(starter.srs.getCard(firstKey).due,clock+day);
starter.ctx.gradeTest(units[0].words[1],4);starter.srs.flush();clock+=day;
const tomorrow=boot(starter.data);const review=tomorrow.plan({stage:'S0'});assert.equal(review.recall.type,'单词');
assert.equal(tomorrow.srs.getCard(firstKey).reps,1);
console.log('OK first tile success → next-day S0 question without new grade');

// Session-level test: one native extra question, speech matches the displayed stem.
const f=require('./learning-fixture.cjs'), quiz=f.ctx.YQ_QUIZ;
let totalRecorded;
Object.assign(f.YQ,{recordStudy:n=>{totalRecorded=n;},formatInlineQuotes:String,speechButton:(_,label,text)=>`<button data-text="${text}">${label}</button>`,speakerIcon:()=>'',canSpeak:()=>true});
f.YQ.Progress.enrollLesson('l06');f.S.flush();f.advance(day*2);
const current=f.K.lessons.l03.lesson;
const source=quiz.lessonDrillQuestions(current).map(x=>({drill:true,point:x.point,head:x.q,answer:x.a,options:x.o,speak:x.ja,chineseOptions:x.cn}));
const spec={unitId:'l03',questions:source};
assert(quiz.startDrill({...spec,mode:'exam'}));assert.equal(quiz.session().questions.length,source.length);
assert(quiz.startDrill(spec));const session=quiz.session();assert.equal(session.questions.length,source.length+1);
const select=i=>f.actions.quizSelect({getAttribute:()=>String(i)});
for(let i=0;i<source.length;i++){select(session.questions[i].answer);f.actions.quizNext();}
const extra=session.questions[session.index];assert(extra.recall);assert.equal(extra.head,extra.speak);
const html=quiz.renderQuiz().html;assert(html.includes('随课复习'));assert(html.includes(`data-text="${extra.speak}"`));assert(!html.includes('data-wd-act'));
select((extra.answer+1)%extra.options.length);assert(quiz.renderQuiz().html.includes('重听题目'));f.actions.quizPrev();f.actions.quizNext();select(extra.answer);assert.equal(f.C.day().returns,1);
f.actions.quizSubmit();assert(session.result.passed);assert.equal(totalRecorded,source.length);assert.equal(session.result.correct,source.length);assert.equal(session.result.requeueTotal,0);
console.log('OK ordinary quiz controls, wrong supplemental question isolated, no duplicate grade, exams unchanged');
const core=src('js/core.js');vm.runInContext(core.slice(core.indexOf('  function topicReading('),core.indexOf('  function startUtterance('))+'YQ.topicReading=topicReading;',t.ctx);
vm.runInContext(src('js/word_drills.js').replace('  var session = null;', '  var session = null;global.testTray=renderTray;global.testBank=renderBank;'),t.ctx);
for(const [word,sound] of [['こんにちは','わ'],['こんばんは','わ'],['はは','は']]){
 const target=Array.from(word),bank=target.map((mora,i)=>({mora,id:'t'+i})),tile={target,correct:true,bank,slots:bank.map(x=>x.id)};
 assert(t.ctx.testTray(tile).includes(`data-text="${sound}" aria-label="朗读第 ${target.length} 拍">は`));assert(t.ctx.testBank(tile).includes(`data-text="${sound}" data-id="t${target.length-1}"`));
}
console.log('OK upper kana tiles: spelling は, pronunciation wa in greetings only');
