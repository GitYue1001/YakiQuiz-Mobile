// Exercise the actual course, preference, recommendation, route and storage modules offline.
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert/strict');
const root=path.resolve(__dirname,'../android/app/assets');
const day=86400000;
const src=f=>fs.readFileSync(path.join(root,f+'.js'),'utf8');
let now=new Date(2026,11,10,9).getTime();
class Clock extends Date {constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}}
const data={},localStorage={get length(){return Object.keys(data).length;},key:i=>Object.keys(data)[i],getItem:k=>data[k]??null,setItem:(k,v)=>data[k]=String(v),removeItem:k=>delete data[k]};
const actions={},routes={},state={lessons:{},stats:{days:{}},kana:{mastered:{}},words:{saved:[],known:{}},settings:{},wrong:[],history:[]};
let file,request,download,reload=0,html='',onDismiss;
const YQ={state,stopSpeak(){},recordStudy(n,c){state.stats.answered=(state.stats.answered||0)+n;state.stats.correct=(state.stats.correct||0)+c;},esc:String,ruby:String,rubyWord:String,go(){},save(){data['yakiquiz.state.v1']=JSON.stringify(state);return true;},confirm:async()=>true,toast:console.log,route:(n,f)=>routes[n]=f,action:(n,f)=>actions[n]=f,current:()=>({name:'/home'}),haptic(){},render(){},shuffle:a=>a.slice(),sample:(a,n)=>a.slice(0,n),streak:()=>0,sheet(s,o){html=s;onDismiss=o&&o.onDismiss;},closeSheet(){const cb=onDismiss;onDismiss=null;if(cb)cb();}};
const ctx={Date:Clock,document:{addEventListener(){},querySelector(){return null;},getElementById(){return null;}},location:{reload(){reload++;}},console,YQ,Android:{exportProgress:s=>file=s,checkRelease:id=>request=id,downloadRelease:v=>{download=v;return true;}},setTimeout(){return 1;},clearTimeout(){},localStorage};ctx.window=ctx;vm.createContext(ctx);
function run(f){let text=src(f);if(f==='js/screens')text=text.replace('  function buildLessonChecks(', '  global.startLesson=ensureLessonMicro; global.checks=buildLessonChecks; global.examples=lessonExamples; function buildLessonChecks(');vm.runInContext(text,ctx,{filename:f,timeout:5000});}
for(const f of ['data/furigana','data/kana','data/lessons','data/vocab','data/grammars','data/kanji','data/questions','js/data','js/srs','js/progress','js/knowledge','js/coach','js/recall','js/quiz','js/pitch','js/journey','atlas/library','atlas/sound','js/atlas','js/word_plan','js/foundation_data','js/foundation','js/guided','js/personal','js/mission','js/screens','js/backup','js/update'])run(f);
const core=src('js/core');
vm.runInContext('var global=window;'+core.slice(core.lastIndexOf('  var KANJI_RE ='),core.indexOf('  // Integer accent >= 0'))+'YQ.'+core.slice(core.indexOf('exactPitch: function'),core.indexOf('    },',core.indexOf('exactPitch: function'))+5).replace('exactPitch:','exactPitch='),ctx,{timeout:3000});
const C=YQ.Coach,K=YQ.Knowledge,S=ctx.YQ_SRS,home=()=>routes['/home']().html;
function enterCourse(){
  actions.opStudy();
  const html=routes['/guided']();
  const token=html.match(/data-v="(\d+:course)"/);
  if(token)actions.gwStep({getAttribute:()=>token[1]});
}
module.exports={enterCourse,ctx,fs,path,vm,assert,root,day,src,data,state,YQ,actions,routes,run,core,C,K,S,home,get now(){return now;},get request(){return request;},get download(){return download;},get reload(){return reload;},advance(ms){now+=ms;},get html(){return html;},get file(){return file;}};
