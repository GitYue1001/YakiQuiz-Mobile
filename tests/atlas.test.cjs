// Run with an isolated clock and storage, never the user's learning history.
const f=require('./learning-fixture.cjs');
const {ctx,fs,path,vm,assert,root,day,src,data,state,YQ,actions,routes,run,core,C,K,S,home}=f;
const A=YQ.Atlas,D=ctx.YQ_ATLAS,el=v=>({getAttribute:()=>String(v)});
Object.assign(YQ,{recordStudy(){},stopSpeak(){},speechButton:()=>'<button>朗读</button>',WordDrills:{openTiles:()=>true}});
const courses=Object.keys(A.byLesson).filter(id=>K.lessons[id].lesson.lv!=='S0');
const rows=courses.map(uid=>A.byLesson[uid]);
assert.equal(courses.length,28);
for(const part of ['art','words','grammar']){
 const ids=new Set(rows.flatMap(r=>r[part]));
 console.log(part,'courses',rows.filter(r=>r[part].length).length,'links',ids.size,'/',D[part].length);
 for(const uid of courses)for(const i of A.byLesson[uid][part]){
  const item=D[part][i];assert.equal(item.lv||item.level,K.lessons[uid].lesson.lv);
 }
}
const any=r=>r.art.length+r.words.length+r.grammar.length;
assert(rows.every(any));
console.log('any',rows.filter(any).length,'missing',courses.filter(uid=>!any(A.byLesson[uid])).join(','),'eligible questions',Object.keys(A.questions).length,'/',D.quiz.length);
console.log('original words, same form + reading',ctx.YQ_VOCAB.filter(w=>A.words[w.w+'|'+w.r]).length,'same level unique',ctx.YQ_VOCAB.filter(A.dictionary).length,'/',ctx.YQ_VOCAB.length,'grammar same level unique',ctx.YQ_GRAMMARS.filter(A.grammar).length,'/',ctx.YQ_GRAMMARS.length);
assert.deepEqual([D.words.length,D.grammar.length,D.chapters.length,D.quiz.length,D.art.length],[9006,1961,45,2551,166]);
assert.equal(new Set(D.quiz.map(q=>q.id)).size,D.quiz.length);
const media=new Set();let frames=0;
for(const [i,a] of D.art.entries()){
 if(a.frames)frames++;
 for(const [j,x] of (a.frames||[a]).entries()){
  media.add((x.image||a.id)+'.webp');A.open('art:'+i,j);assert.match(f.html,/<img/);assert.doesNotMatch(f.html,/NaN%|undefined\.webp/);
  const hint={},dots=(x.anchors||[]).map((_,n)=>({...el(n),parentNode:{querySelectorAll:()=>dots},setAttribute(k,v){this[k]=v;}}));
  ctx.document.getElementById=k=>k==='atHint'?hint:null;
  dots.forEach((dot,n)=>{
   const b=x.anchors[n];assert(b.label&&b.tip);actions.atHint(dot);
   assert(hint.textContent.includes(b.tip));assert.equal(dot['aria-pressed'],'true');
   assert.equal(dots.filter(d=>d['aria-pressed']==='true').length,1);
  });
 }
}
ctx.document.getElementById=()=>null;
assert.equal(frames,20);assert.equal(media.size,201);
for(const s of Object.values(ctx.YQ_ATLAS_SOUND))media.add(s+'.ogg');
assert.equal(media.size,865);
for(const name of [...media,'library.js','sound.js']){
 const buf=fs.readFileSync(path.join(root,'atlas',name));
 assert(buf.equals(fs.readFileSync(path.join(root,'../../../ios/Resources/assets/atlas',name))),name);
 if(name.endsWith('ogg'))assert.equal(buf.toString('ascii',0,4),'OggS');
 if(name.endsWith('webp'))assert.equal(buf.toString('ascii',8,12),'WEBP');
}
console.log('OK 867 mirrored files, 201 images, 20 storyboards, 664 audio clips');
for(const [i,v] of D.chapters.entries()){A.open('chapters:'+i);assert(f.html.includes(v.title));}
for(const g of D.grammar)if(g.chapter)assert(D.chapters.some(c=>c.id===g.chapter));
for(const k of ['grammar','words','quiz','chapters','art']){actions.atTab(el(k));assert(routes['/atlas']().includes('atOpen'));A.open(k+':0');}
let pitch=0;
for(const [i,q] of D.quiz.entries()){
 const ids=A.questions['s:atlas4:'+q.id]||[];
 for(const uid of ids){assert.equal(K.lessons[uid].lesson.lv,q.lv);assert(A.byLesson[uid].art.some(j=>D.art[j].ch===q.ch&&D.art[j].card===q.card));}
 A.open('quiz:'+i);
 if(q.kind==='pitch'){pitch++;assert(!ids.length);assert(!f.html.includes('atAnswer'));continue;}
 assert(f.html.includes('atAnswer'));assert(!q.blindSound);
 if(q.kind==='spell')assert(q.expect);
 else if(q.kind==='star')assert.equal([...q.blocks].sort().join('|'),[...q.order].sort().join('|'));
 else assert(q.options[q.answer]);
}
assert.equal(pitch,211);console.log('OK rendered all 2551 prompts; 2340 gradable, 211 reference-only');
const answer=v=>{const token=f.html.match(/data-act="atAnswer" data-v="(\d+):/)[1];const b=el(token+':'+v);actions.atAnswer(b);actions.atAnswer(b);};
const saved=(id,skill)=>JSON.parse(data.yq_coach_v1).items[id][skill];
const plan=()=>C.plan('N5');
assert(C.configure('N5','exam',10,true));assert.match(home(),/data-kind="lesson"/);assert(!plan().mixed.length);
const l=K.lessons.l06.lesson,idx=D.quiz.findIndex(q=>q.id==='v2-choice-326'),q=D.quiz[idx],id='s:atlas4:'+q.id;
assert(A.questions[id].includes('l06'));
A.open('quiz:'+idx);answer((q.answer+1)%q.options.length);assert.match(f.html,/再看一次/);assert.equal(saved(id,'use').n,1);
f.advance(day);assert(!plan().weak.length);assert(!A.due('N5',f.now).length);
const prior=YQ.current;YQ.current=()=>({name:'/lesson/:id',params:{id:l.i}});
const lesson=ctx.startLesson(l),chk=lesson.deck.find(x=>x.type==='check').checks.find(x=>x.point);
actions.lessonCheckPick({getAttribute:k=>k==='data-cid'?chk.id:String(chk.answer)});
assert(lesson.answers[chk.id].ok);assert.equal(saved(chk.point,'use').right,1);
actions.lessonMicroComplete();YQ.current=prior;assert.match(home(),/data-kind="words"/);assert.equal(data.yq_unit_lesson_l06,'1');
assert(!A.due('N4',f.now).length);assert.equal(plan().weak[0].id,id);
const pickAuto=()=>{let s=ctx.YQ_QUIZ.session(),current=s.questions[s.index];actions.quizSelect(el(current.answer));};
actions.opStudy();assert.equal(ctx.YQ_QUIZ.session().questions[0].adapt.id,id);pickAuto();assert.equal(saved(id,'use').n,2);assert(!plan().weak.length);
f.advance(day);assert(plan().due.some(x=>x.id===chk.point));assert(plan().due.some(x=>x.id===id));
C.skip(chk.point);home();actions.opStudy();assert.equal(ctx.YQ_QUIZ.session().questions[0].adapt.id,id);pickAuto();assert.equal(saved(id,'use').due,f.now+3*day);assert(!plan().due.some(x=>x.id===id));
const pair=plan().mixed;assert.equal(pair.length,2);assert.equal(pair[0].skill,'meaning');assert.equal(pair[1].skill,'use');
for(let n=0;n<2;n++){actions.quizNext();pickAuto();}
for(const t of pair){assert.equal(saved(t.id,t.skill).last,f.now);assert(!plan().mixed.some(x=>x.id===t.id));}
assert.equal(S.getCard(pair[0].id).lv,'N5');assert.equal(C.day().answers,3);assert(!data.yq_unit_words_l06&&!data.yq_unit_quiz_l06);
f.advance(day*4);for(const t of pair)assert(plan().due.some(x=>x.id===t.id));
console.log('OK new lesson -> point due, wrong -> weak -> due -> 3 days, mixed -> both due, dedup and no promotion');
const wi=A.byLesson.l06.words[0],w=D.words[wi],wk=S.vocabKey(w.term,w.reading);actions.atWord(el(wi));answer(0);assert.equal(saved(wk,'meaning').last,f.now);
const hi=D.words.findIndex(v=>v.level==='N1');actions.atWord(el(hi));answer(1);assert.equal(saved('s:atlasWord:'+hi,'meaning').run,0);
for(const kind of ['star','spell','match','read','edit','core']){
 const i=D.quiz.findIndex(z=>z.kind===kind),z=D.quiz[i];A.open('quiz:'+i);
 if(kind==='star'){const blocks=z.blocks.slice();for(const v of z.order){const j=blocks.indexOf(v);assert(j>=0);actions.atBlock(el(j));blocks[j]=null;}}
 if(kind==='spell')ctx.document.getElementById=k=>k==='atSpell'?{value:z.expect}:null;
 answer(z.answer??kind);assert.match(f.html,/答对了/);
}
f.advance(day);assert(!plan().weak.some(x=>x.id==='s:atlasWord:'+hi));assert(C.valid(JSON.parse(data.yq_coach_v1)));
console.log('OK all grading modes, shared word, advanced self-study excluded');
run('data/kana_audio');
const speech={window:ctx,state,bridge:{speakJa:s=>spoken.push(s)},nextUtterance:0,kara:{},normalizeRate:()=>1,setTimeout(){},activeKanaAudio:null,onNativeTtsDone(){},failUtterance:()=>assert.fail(),kanaAudioFor:s=>new ctx.Audio(s),releaseKanaAudio(){}};
const spoken=[];ctx.Audio=class{constructor(s){this.src=s;}play(){} pause(){}};
vm.createContext(speech);vm.runInContext('var global=window;'+core.slice(core.indexOf('  function lookupKanaAudio('),core.indexOf('  function kanaAudioFor('))+core.slice(core.indexOf('  function topicReading('),core.indexOf('  function ttsCapsInfo(')),speech);
for(const t of ['は','わ','はな','はは','私立','花は赤い','こんにちはしる'])assert.equal(speech.topicReading(t),t);
assert.equal(speech.topicReading('「私ははじめてです」'),'「わたしわはじめてです」');assert.equal(speech.topicReading('わたしは学生です'),'わたしわ学生です');
assert.match(speech.lookupKanaAudio('は'),/\/ha.mp3$/);assert.match(speech.lookupKanaAudio('わ'),/\/wa.mp3$/);
speech.startUtterance('私は学生です。',{});assert.equal(speech.activeKanaAudio,null);assert.deepEqual(spoken,['私は学生です。']);
assert(!core.includes('startUtterance(beats['));
assert.match(routes['/atlas'](),/data-text="私は学生です。"/);
let output;
speech.bridge.speakJaWithAccent=(...args)=>{output=args;};
speech.startUtterance('私ははじめてです',{reading:'わたしははじめてです'});assert.equal(output[0],'私ははじめてです');assert.equal(output[5],'わたしわはじめてです');
Object.assign(speech,{usableReading:()=>'',lookupPitchAccent:()=>-1,PURE_KANA_READING:/^[ぁ-ん]+$/,speakQueue:runs=>runs[0]});
vm.runInContext(core.slice(core.indexOf('  function hasJapaneseChars('),core.indexOf('  function speakJapaneseIn(')),speech);
for(const r of ['Watashi wa','watashiwa','watashi ha'])assert.equal(speech.speak(r,{isJa:true}),'私は');
for(const [input,correct] of [['こんにちは','こんにちわ'],['こんばんは','こんばんわ'],['こんばんは。','こんばんわ。'],['今日は','今日は'],['はじめまして','はじめまして'],['はな','はな']]){
 speech.startUtterance(input,{accent:5,reading:input});assert.equal(output[0],input);assert.equal(output[5],correct);assert.equal(speech.activeKanaAudio,null);
}
assert.equal(speech.topicReading('こんにちはジョージ、どう？'),'こんにちわジョージ、どう？');
console.log('OK は/わ, greetings, accent reading, romaji inputs, sentence routing, whole native utterances (mock bridge)');
