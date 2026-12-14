// Scheduling simulations use actual picks and SRS transitions, not synthetic mastery claims.
const {assert}=require('./learning-fixture.cjs');
function fresh(){delete require.cache[require.resolve('./learning-fixture.cjs')];return require('./learning-fixture.cjs');}
function simulate(f,errorEvery){
 const {day,S,YQ,state}=f,W=YQ.WordPlan;
 let first=0,review=0;
 for(let n=1;n<=90;n++){
  for(let i=0;i<3;i++){
   const group=W.pick('N5',null,false).items;
   assert.equal(new Set(group.map(x=>W.id(x.word))).size,2);
   if(!(state.words.mixedGroups%6))assert(group.some(x=>!x.review));
   state.words.mixedGroups=(state.words.mixedGroups||0)+1;
   for(const it of group){
    const key=W.id(it.word),c=S.getCard(key);
    if(it.review){review++;assert(c.reps&&c.due<=f.now);}else{first++;assert(!c?.reps);}
    S.rate(key,(review+first)%errorEvery===0?1:3,it.word);
   }
  }
  if([7,30,90].includes(n)){
   assert.equal(W.summary('N5').practiced,first);assert(review>0);
   console.log('Day',n,'error every',errorEvery,'new',first,'review',review,'due',W.summary('N5').due);
  }
  f.advance(day);
 }
 // Manually picked advanced levels get reviews but not random unseen N5 words.
 state.words.mixedGroups=0;
 const manual=W.pick('N4',null,false).items;
 assert(manual[0].review&&manual[0].word.lv==='N5');assert.equal(manual[1].word.lv,'N4');
 state.foundation.N5={status:'passed',rounds:1,score:5,miss:[]};
 state.words.mixedGroups=18;const carry=W.pick('N4',null,false).items;
 assert(carry.some(x=>!x.review&&x.word.lv==='N5'));
 let next=false;
 for(let i=19;i<=30;i++){state.words.mixedGroups=i;if(W.pick('N4',null,false).items.some(x=>x.word.lv==='N4'))next=true;}
 assert(next);assert(W.summary('N5').due<60);
 state.settings.wordBook='N4';assert(W.pick('N4',null,true).items.every(x=>x.word.lv==='N4'));
}
simulate(require('./learning-fixture.cjs'),6);simulate(fresh(),2);
const {YQ,S}=fresh(),W=YQ.WordPlan,seen=new Set();
for(let i=0;i<820;i++){
 const group=W.pick('N5',null,false).items;if(!group.length)break;
 for(const {word,review} of group){const key=W.id(word);assert(!review&&!seen.has(key));seen.add(key);S.rate(key,3,word);}
}
assert.equal(seen.size,819);assert.equal(W.summary('N5').pending,0);assert.equal(W.summary('N5').mastered,0);
console.log('PASS all 819 N5 terms reachable, carry-over, manual starts, focused isolation');
