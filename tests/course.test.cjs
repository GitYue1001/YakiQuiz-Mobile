const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert/strict');
const base=path.resolve(__dirname,'../android/app/assets'),src=f=>fs.readFileSync(path.join(base,f+'.js'),'utf8');
const actions={},data={},localStorage={get length(){return Object.keys(data).length;},key:i=>Object.keys(data)[i],getItem:k=>data[k]||null,setItem:(k,v)=>data[k]=String(v),removeItem:k=>delete data[k]};
const state={lessons:{},stats:{days:{}},kana:{},words:{saved:[],known:{}},settings:{},wrong:[],history:[]};
let file='',reload=0,approve=true,req='',download='';
const YQ={state,esc:String,go(){},save(){data['yakiquiz.state.v1']=JSON.stringify(state);return true;},confirm:async()=>approve,toast:console.log,route(){},action:(n,f)=>actions[n]=f,current:()=>({name:'/home'}),haptic(){},render(){},shuffle:a=>a.slice(),sample:(a,n)=>a.slice(0,n)};
const ctx={window:null,document:{addEventListener(){},getElementById(){return null;}},location:{reload:()=>reload++},console,YQ,Android:{exportProgress:x=>file=x,checkRelease:id=>req=id,downloadRelease:v=>{download=v;return true;}},setTimeout(){return 1;},clearTimeout(){},localStorage};ctx.window=ctx;vm.createContext(ctx);
function run(code,name){vm.runInContext(code,ctx,{filename:name,timeout:5000});}
for(const f of fs.readdirSync(path.join(base,'js'))){new vm.Script(src('js/'+f.slice(0,-3)),{filename:f});}
const core=src('js/core');run('var global=window,esc=String;'+core.slice(core.indexOf('  var FURI_KANJI_RE'),core.indexOf('  function stripRuby('))+';YQ.ruby=ruby;YQ.rubyWord=rubyWord;', 'ruby');
for(const f of ['data/furigana','data/kana','data/lessons','data/vocab','data/grammars','data/kanji','data/questions','js/data','js/srs','js/progress','js/knowledge','js/recall','js/quiz','js/screens','js/backup','js/update'])run(src(f),f);
const K=YQ.Knowledge, q=ctx.YQ_QUIZ;let n=0,missing=[],refs=0,links=0;
for(const l of ctx.YQ_LESSONS){const node=K.lessons[l.i];assert(node);refs+=node.references.length;links+=node.points.flatMap(p=>p.examples).filter(ex=>ex.words.length).length;
 if(l.lv==='S0')continue;
 const qs=q.lessonDrillQuestions(l);if(qs.length<2){missing.push(l.i);continue;}
 actions.lessonMicroDrill({getAttribute:()=>l.i});assert.equal(q.session().questions.length,qs.length);
 for(const item of q.session().questions){const ex=node.points.find(p=>p.id===item.point).examples[0];assert(q.isCorrect(item,item.answer));const ans=item.options[item.answer];assert.equal(Array.isArray(ans)?ans[0]:ans,item.chineseOptions?ex.zh:ex.ja);n++;}
}
console.log('lessons',ctx.YQ_LESSONS.length,'questions',n,'missing',missing,'refs',refs,'examples matching words',links);assert.equal(missing.length,0);
const sample=K.ruby('わたしは がくせいです。');console.log(sample);assert(sample.includes('学生<rt>がくせい'));assert(sample.includes('私<rt>わたし'));
K.evidence('s:l06:0',false);assert(K.weak('s:l06:0'));assert(K.byChar['学'].length>0);
(async()=>{state.lessons.l06=1;YQ.Progress.enrollLesson('l06');actions.backupSave();assert(file);YQ.Backup.receive('saved','');const orig={...data};state.lessons.l03=1;YQ.save();const changed={...data};
YQ.Backup.receive('loaded',file.slice(0,-4));assert.deepEqual(data,changed);approve=false;YQ.Backup.receive('loaded',file);await Promise.resolve();assert.deepEqual(data,changed);approve=true;YQ.Backup.receive('loaded',file);await Promise.resolve();assert.equal(reload,1);assert.deepEqual(data,orig);
const url='https://github.com/Rensama808/YakiQuiz-Mobile/releases/download/v4.5.0/',name='YakiQuiz-Android-4.5.0.apk';function check(s){YQ.Update.check();YQ.Update.receive(req,'4.4.0',200,JSON.stringify({tag_name:'v4.5.0',draft:false,prerelease:false,assets:[{name,state:'uploaded',browser_download_url:s}]}));}check('invalid');assert.equal(download,'');check(url+name);assert.equal(download,'v4.5.0');console.log('OK round trip, damaged and cancelled backups, approved download URL');})();
