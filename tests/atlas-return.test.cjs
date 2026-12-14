// Run production sheet lifecycle and Atlas handlers against an isolated DOM and study profile.
const f=require('./learning-fixture.cjs');
const {ctx,vm,assert,core,YQ,actions,C,state}=f,D=ctx.YQ_ATLAS;
function classes(){const set=new Set();return {contains:k=>set.has(k),add:k=>set.add(k),remove:k=>set.delete(k),toggle:(k,on)=>on?set.add(k):set.delete(k)};}
const mask={classList:classes()},box={classList:classes(),scrollTop:0,firstChild:null,
 set innerHTML(html){this.firstChild=html?{html,panel:html.includes('at-group')?{}:null,rows:[...html.matchAll(/data-at-status="(\d+)"/g)].map(m=>({getAttribute:()=>m[1]}))}:null;},
 get innerHTML(){return this.firstChild?.html||'';},appendChild(frag){this.firstChild=frag.child;},
 querySelector(s){return s==='.at-group'?this.firstChild.panel:null;},querySelectorAll(s){return s==='[data-at-status]'?this.firstChild.rows:[];}};
ctx.document.createDocumentFragment=()=>({appendChild(child){this.child=child;box.firstChild=null;}});
ctx.$=s=>s==='#sheet'?box:mask;
vm.runInContext(core.slice(core.indexOf('  var sheetOpen ='),core.indexOf('  // ---------- confirm ----------'))+'YQ.sheet=sheet;YQ.closeSheet=closeSheet;',ctx);
ctx.esc=String;
vm.runInContext('var FURI_KANJI_RE=/[一-鿿]/,FURI_HIRA_RE=/[ぁ-ん]/;'+core.slice(core.indexOf('  function rubyWord('),core.indexOf('  // ---------- toast ----------'))+'YQ.ruby=ruby;',ctx);
YQ.current=()=>({name:'/lesson/:id'});YQ.speechButton=()=>'<button>听</button>';
const el=v=>({closest:()=>box,getAttribute:()=>String(v)}),sub=v=>actions.atOpen(el(v)),html=()=>box.innerHTML;
const quiz=id=>D.quiz.findIndex(q=>q.id===id);
const ids=['v2-star-073','v2-star-075','v3-read-025','v3-edit-080'].map(quiz);
const token=act=>html().match(new RegExp('data-act="'+act+'" data-v="([^"]+)"'))[1];
function answer(i,ok=true,alternate=false){
 const q=D.quiz[i];assert(html().includes(q.prompt));
 if(q.kind==='star'){
  const a=alternate?q.alternates[0]:q.order,blocks=q.blocks.slice();
  for(const w of a){const j=blocks.indexOf(w);assert(j>=0);actions.atBlock(el(j));blocks[j]=null;}
 }
 const v=token('atAnswer').split(':')[0]+':'+(q.kind==='star'?'star':ok?q.answer:(q.answer+1)%q.options.length);
 const n=state.stats.answered||0;actions.atAnswer(el(v));actions.atAnswer(el(v));assert.equal(state.stats.answered,n+1);assert.match(html(),ok?/答对了/:/再看一次/);
}
function next(){const v=token('atNext');actions.atNext(el(v));actions.atNext(el(v));}
YQ.Atlas.open('art:33');actions.atFrame(el(1));const scene=box.firstChild;scene.hint='selected';box.scrollTop=570;
assert.deepEqual(scene.rows.map(x=>+x.getAttribute()),ids);
sub('quiz:'+ids[0]);assert.match(html(),/<ruby>田中<rt>たなか/);actions.atBlock(el(3));assert.match(html(),/at-slot">[^<]*<ruby>重|at-slot">重/);actions.atUndo();answer(ids[0],true,true);
assert(html().includes(D.quiz[ids[0]].alternates[0].join(' ')));assert.match(html(),/下一题/);assert.match(html(),/完成 · 返回列表/);
actions.closeSheet();assert.equal(box.firstChild,scene);assert.equal(box.scrollTop,570);assert.equal(scene.hint,'selected');assert.equal(scene.rows[0].textContent,'已答对');assert.equal(scene.rows[1].textContent,'未做');assert.match(scene.panel.innerHTML,/已练 1\/4/);
sub('quiz:'+ids[1]);mask.onclick({target:mask});assert.equal(box.firstChild,scene);assert.equal(state.stats.answered,1);
sub('quiz:'+ids[1]);answer(ids[1]);next();answer(ids[2],false);next();answer(ids[3]);assert.match(html(),/最近答对 3 题/);assert.match(html(),/重练错题 1/);assert.doesNotMatch(html(),/下一题/);
next();answer(ids[2]);assert.doesNotMatch(html(),/下一题|重练错题/);YQ.closeSheet();assert.equal(box.firstChild,scene);assert.match(scene.panel.innerHTML,/最近答对 4 题/);assert.equal(ctx.sheetParents.length,0);YQ.closeSheet();assert(!ctx.sheetOpen);
assert.equal(C.evidence('s:atlas4:v3-read-025','use').n,2);assert.equal(state.stats.answered,5);
let dismissed=0,played=0;
YQ.sheet('grammar',{after:()=>played++,onDismiss:()=>dismissed++});const first=box.firstChild;
sub('grammar:'+D.grammar.findIndex(x=>x.chapter===22));const grammar=box.firstChild;
sub('chapters:21');const chapter=box.firstChild;chapter.expanded=true;box.scrollTop=1210;
sub('grammar:'+D.grammar.findIndex(x=>x.chapter===22));assert.match(html(),/返回本章图解和练习/);YQ.closeSheet();assert.equal(box.firstChild,chapter);
sub('art:33');actions.atFrame(el(2));const art=box.firstChild;sub('quiz:'+ids[0]);actions.atBlock(el(0));YQ.closeSheet();assert.equal(box.firstChild,art);
YQ.closeSheet();assert.equal(box.firstChild,chapter);assert.equal(box.scrollTop,1210);assert(chapter.expanded);
YQ.closeSheet();assert.equal(box.firstChild,grammar);YQ.closeSheet();assert.equal(box.firstChild,first);assert.equal(played,1);assert.equal(dismissed,0);assert(!box.classList.contains('tall'));YQ.closeSheet();assert.equal(dismissed,1);
YQ.sheet('dictionary');const outer=box.firstChild;sub('words:0');const inner=box.firstChild;actions.atWord(el(0));YQ.closeSheet();assert.equal(box.firstChild,inner);YQ.closeSheet();assert.equal(box.firstChild,outer);YQ.closeSheet();
YQ.Atlas.open('quiz:'+ids[0]);answer(ids[0]);assert.doesNotMatch(html(),/下一题|返回列表/);YQ.closeSheet();assert(!ctx.sheetOpen);
for(const [i,q] of D.quiz.entries())if(q.kind==='star'){YQ.Atlas.open('quiz:'+i);assert.equal((html().match(/class="at-slot"/g)||[]).length,q.blocks.length);YQ.closeSheet();}
console.log('PASS N3 073/075/025/080, next, retry, back, mask, word, chapter, original DOM, ruby and all sorting slots');
