const assert = require('node:assert/strict');
const {totals, latestLinks} = require('../docs/download.js');
const {YQ,ctx,actions} = require('./learning-fixture.cjs');
const base='https://github.com/Rensama808/YakiQuiz-Mobile/releases/download/v0.1.1/';
const assets=['YakiQuiz-Android-0.1.1.apk','YakiQuiz-iOS-0.1.1.ipa','source.zip'].map((name,i)=>({name,id:i+1,download_count:7+i,state:'uploaded',browser_download_url:base+name}));
const release={tag_name:'v0.1.1',draft:false,prerelease:false,assets};
let id,started,iosUrl,timeout;
ctx.setTimeout = fn => {timeout=fn;return 1;};
ctx.Android.checkRelease = value=>id=value;
ctx.Android.downloadRelease = v=>{started=v;return true;};
function check(r,current='0.1.0',code=200) {
  started=null;YQ.Update.check(); YQ.Update.receive('wrong',current,code,JSON.stringify(release));assert.equal(started,null);
  YQ.Update.receive(id,current,code,JSON.stringify(r));return YQ.Update.panelHtml();
}
assert.match(check(release),/已请求下载/);assert.equal(started,'v0.1.1');
for(const version of ['0.1.1','0.1.2']) {check(release,version);assert.equal(started,null);}
for(const r of [{prerelease:true},{draft:true},{tag_name:'v4.2.0'},{tag_name:'v0.1.1-beta'},{assets:[]},...['name','state','browser_download_url'].map(k=>({assets:[{...assets[0],[k]:'bogus'}]}))]){check({...release,...r});assert.equal(started,null);}
for(const status of [403,429,404,500]){check(release,'0.1.0',status);assert.equal(started,null);}
YQ.Update.check();timeout();assert.match(YQ.Update.panelHtml(),/超时/);
const next=JSON.parse(JSON.stringify(release).replaceAll('0.1.1','0.2.0'));
check(next,'0.1.1');assert.equal(started,'v0.2.0');check(next,'0.2.0');assert.equal(started,null);
ctx.webkit={messageHandlers:{yqBridge:{postMessage(msg){if(msg.act==='checkRelease')id=msg.id;else iosUrl=msg.url;}}}};
assert.match(check(release),/重新签名/);actions.openAppUpdate();assert.equal(iosUrl,base+assets[1].name);assert.equal(started,null);
(async()=>{
  assert.deepEqual(latestLinks(release).map(l=>l.url),assets.slice(0,2).map(a=>a.browser_download_url));
  assert.deepEqual(latestLinks({...release,draft:true}),[]);
  assert.deepEqual(await totals(async()=>[]),{apk:0,ipa:0,empty:true});
  const page1=[release,...Array(98).fill({...release,prerelease:true}),{...release,draft:true}];
  const page2=[{...release,assets:[...assets,{...assets[0],id:100},{...assets[0],id:101,state:'new'}]}];
  assert.deepEqual(await totals(async url=>url.endsWith('=1')?page1:page2),{apk:14,ipa:8,empty:false});
  await assert.rejects(totals(async url=>{if(url.endsWith('=1'))return page1;throw Error('offline');}));
  console.log('OK Android/iOS update routes, validation, timeout, download totals and partial failure');
})().catch(err=>{console.error(err);process.exitCode=1;});
