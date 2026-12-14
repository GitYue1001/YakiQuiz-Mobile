const fixture=require("./learning-fixture.cjs");
const {ctx,assert,day,data,state,YQ,actions,routes,run,C,K,S,home}=fixture;
assert.equal((home().match(/data-act="opStudy"/g)||[]).length,1);assert.doesNotMatch(home(),/随课补强|opLane|opDrill|op-pins|我的学习计划|弱项强化/);let launched;YQ.launchStudyNode=(...a)=>launched=a;fixture.enterCourse();assert.equal(launched[0],'kana');assert.match(home(),/s0-01/);
for(const r of ['/explore','/growth','/me'])assert.match(routes[r](),/class="op(?: |")/);
const P=YQ.Pitch,J=YQ.Journey;
assert.equal(J.progress().n,0);assert.match(routes['/explore'](),/下一站，东京/);assert.match(routes['/growth'](),/我的集章册/);
for(let i=0;i<6;i++){actions.jpStop({getAttribute:()=>String(i)});assert.match(fixture.html,/翻看译文/);assert.match(fixture.html,/<path d="M/);assert(!fixture.html.includes('undefined'));}assert.equal(J.progress().count,0);
assert.match(P.badge('飴','あめ'),/⓪/);assert.match(P.badge('雨','あめ'),/①/);assert.match(P.badge('橋','はし'),/②/);assert.equal(P.badge('橋','あめ'),'');assert.equal(P.badge('不存在','あめ'),'');
assert.equal(P.describe('学校','がっこう').beats.join('/'),'が/っ/こ/う');assert.equal(P.describe('雨','あめ').high.join(','),'true,false');assert.match(P.chart('橋','はし'),/尾高型/);assert.match(P.chart('橋','はし'),/助词/);
const original=YQ.exactPitch;YQ.exactPitch=()=>0;assert.equal(P.describe('教室','きょうしつ').beats.join('/'),'きょ/う/し/つ');YQ.exactPitch=original;
state.settings.showFurigana=true;actions.pitchToggle();assert.equal(P.badge('雨','あめ'),'');assert.equal(JSON.parse(data['yakiquiz.state.v1']).settings.showPitch,false);assert(state.settings.showFurigana);actions.pitchToggle();assert.match(routes['/me'](),/pitchToggle/);
console.log('OK six travel cards and Tokyo pitch; word entries with pitch:',ctx.YQ_VOCAB.filter(v=>P.describe(v.w,v.r)).length,'of',ctx.YQ_VOCAB.length);
for(const [n,count] of [[1,1],[3,2],[6,3],[12,4],[18,5],[24,6]]){
 for(let j=0;j<n;j++)data['yq_unit_'+['kana','words','flick'][j%3]+'_s0-0'+(1+Math.floor(j/3))]='1';
 assert.equal(J.progress().count,count);assert.equal(J.progress().n,n);
}
assert.equal(J.progress().next,undefined);assert.match(routes['/explore'](),/终点，大阪/);
C.pin('/learn');assert.match(routes['/explore'](),/data-to="\/learn"/);
for(let i=1;i<=8;i++)for(const kind of ['kana','words','flick'])data['yq_unit_'+kind+'_s0-0'+i]='1';
delete data['yq_unit_words_s0-08'];assert.match(home(),/s0-08/);data['yq_unit_words_s0-08']='1';assert.match(home(),/阶段小测/);assert.equal(YQ.Progress.getCurrentStage().stage,'S0');
const lessons=ctx.YQ_LESSONS.filter(l=>l.lv==='N5'),l=lessons[0];
const choose=(k,v)=>actions.opChoose({getAttribute:n=>n==='data-k'?k:v,parentNode:{querySelectorAll:()=>[]}});
actions.opEdit();choose('stage','N5');choose('quiet','yes');choose('goal','work');choose('minutes','5');actions.opSave();assert.equal(C.cap(),2);assert(C.quiet());assert.equal(ctx.checks(l,ctx.examples(l))[0].kind,'read');
const w={w:'学校',r:'がっこう',m:'学校',lv:'N5'},key=S.vocabKey(w.w,w.r);
const high={w:'恣意',r:'しい',m:'任意',lv:'N1'};
for(const v of [high,w,{w:'山',r:'やま',m:'山',lv:'N5'}])S.rate(S.vocabKey(v.w,v.r),1,v);
C.word(w,'spell',false);C.word(w,'recall',true);assert.equal(C.focus(key,fixture.now).skill,'spell');assert.equal(C.pick('N5'),null);
fixture.advance(day);assert.equal(C.pick('S0'),null);const t=C.pick('N5',{words:[w]});assert.equal(t.id,key);assert.equal(t.skill,'spell');assert.equal(C.day().answers,0);
C.skip(key);assert.notEqual(C.pick('N5')?.id,key);C.configure(null,'daily',30,false);assert.equal(C.cap(),8);assert.equal(C.pick('N5').skill,'listen');
C.configure(null,'daily',10,true);assert.equal(C.pick('N5').skill,'meaning');home();YQ.recordStudy=()=>{};fixture.enterCourse();const warm=ctx.YQ_QUIZ.session();assert(warm.adaptive);assert.equal(warm.questions[0].adapt.skill,'meaning');const answer={getAttribute:()=>0};actions.quizSelect(answer);actions.quizSelect(answer);assert.equal(C.day().answers,1);assert.equal(C.pick('N5'),null);assert.equal(warm.questions.length,1,'N5 should teach before testing new lesson points');actions.quizSubmit();assert.equal(launched[0],'lesson');
// The real completion action must not navigate on failure or award the word node early.
const current=YQ.current,save=YQ.save;let tiles;
YQ.current=()=>({name:'/lesson/:id',params:{id:l.i}});YQ.recordStudy=()=>{};YQ.WordDrills={openTiles:o=>{tiles=o;return true;}};
ctx.startLesson(l);YQ.save=()=>false;actions.lessonMicroComplete();assert(!tiles);assert(!state.lessons[l.i]);
YQ.save=save;actions.lessonMicroComplete();assert.equal(JSON.parse(data['yakiquiz.state.v1']).lessons[l.i],1);
assert.equal(data['yq_unit_lesson_'+l.i],'1');assert(!data['yq_unit_words_'+l.i]);assert(tiles.words.length);assert.equal(tiles.level,'N5');
YQ.current=current;assert.match(home(),/data-kind="words"/);console.log('OK failed save stays on lesson; successful save starts spelling and resumes at words');
const point=K.practice(l)[0].point;K.evidence(point,false);assert(!C.pick('N5'));fixture.advance(day);const due=C.pick('N5',{id:l.i});assert.equal(due.id,point);assert.equal(due.skill,'use');assert(!data['yq_unit_quiz_'+l.i]);
for(const lesson of lessons)state.lessons[lesson.i]=1;
run('js/progress');assert.equal(YQ.Progress.getSnapshot().activeStage,'N5');
const old=JSON.parse(data.yq_progress_v1);delete old.routeVersion;data.yq_progress_v1=JSON.stringify(old);run('js/progress');assert.equal(YQ.Progress.getSnapshot().activeStage,'N4');assert(!data['yq_unit_quiz_'+l.i]);YQ.Progress.setStartStage('N5');run('js/progress');assert.equal(YQ.Progress.getSnapshot().activeStage,'N5');
for(const lesson of lessons)for(const k of ['words','quiz'])data['yq_unit_'+k+'_'+lesson.i]='1';assert.equal(YQ.Progress.getSnapshot().activeStage,'N5');assert.match(home(),/阶段小测/);
console.log('OK setup, skip, four roots, pins, quiet lesson, real promotion gates, legacy retention, error targeting, stage filter, deduplication');
function release(v){YQ.Update.check();const name='YakiQuiz-Android-'+v+'.apk';YQ.Update.receive(fixture.request,'0.1.0',200,JSON.stringify({tag_name:'v'+v,draft:false,prerelease:false,assets:[{name,state:'uploaded',browser_download_url:'https://github.com/Rensama808/YakiQuiz-Mobile/releases/download/v'+v+'/'+name}]}));}
release('4.4.0');assert(!fixture.download);release('0.1.1');assert.equal(fixture.download,'v0.1.1');
(async()=>{actions.backupSave();assert(fixture.file);YQ.Backup.receive('saved','');const saved=data.yq_coach_v1;assert(C.valid(JSON.parse(saved)));assert(!C.valid({...C.prefs(),items:{[key]:{spell:{n:-1}}}}));C.reset();assert(C.ready());YQ.Backup.receive('loaded',fixture.file);await Promise.resolve();assert.equal(fixture.reload,1);assert.equal(data.yq_coach_v1,saved);console.log('OK version reset and coach backup round trip');})();