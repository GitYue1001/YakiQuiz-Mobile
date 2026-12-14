/* Local, evidence-based practice. No placement result writes campaign flags. */
(function(g){
 'use strict';
 var Y=g.YQ,C=Y.Coach,K=Y.Knowledge,W=Y.WordPlan,e=Y.esc,day=86400000;
 var levels=['S0','N5','N4','N3','N2','N1'],skills=['kana','meaning','listen','spell','use'];
 var words=Object.create(null),points=Object.create(null),examples=Object.create(null),bySound=Object.create(null);
 var kana=g.YQ_KANA_FLAT.hira.concat(g.YQ_KANA_FLAT.kata),run=null,serial=0;
 function hira(x){return String(x).normalize('NFKC').replace(/[ァ-ヶ]/g,function(c){return String.fromCharCode(c.charCodeAt(0)-96);});}
 function index(w){
   var id=W.id(w);if(words[id])return;words[id]=w;
   var sound=hira(w.r);bySound[sound]=(bySound[sound]||0)+1;
 }
 levels.slice(1).forEach(function(l){W.members(l).forEach(index);});
 Object.keys(K.lessons).forEach(function(uid){
   var node=K.lessons[uid];node.words.forEach(function(w){index(Object.assign({lv:node.lesson.lv},w));});
   K.practice(node.lesson).forEach(function(q){points[q.point]={uid:uid,lv:node.lesson.lv,q:q};});
   node.points.forEach(function(p){p.examples.forEach(function(ex){ex.words.forEach(function(id){
     if(!node.words.some(function(w){return w.key===id;}))return;
     (examples[id]||(examples[id]=[])).push({uid:uid,point:p.id,title:p.title,ex:ex});
   });});});
 });
 function link(id,stage){
   var taught=(examples[id]||[]).find(function(x){return levels.indexOf(K.lessons[x.uid].lesson.lv)<=levels.indexOf(stage)&&Y.Progress.isLessonDone(x.uid);});
   if(taught)return taught;
   var w=words[id];if(!w||levels.indexOf(w.lv)>levels.indexOf(stage))return null;
   var a=W.example(w);
   if(a&&a.level===w.lv&&a.term===w.w&&a.reading===w.r&&a.example&&a.exampleZh)return {title:w.w,ex:{ja:a.example,zh:a.exampleZh}};
   return w.ex?{title:w.w,ex:{ja:w.ex,zh:''}}:null;
 }
 function level(id){
   if(words[id])return words[id].lv;
   if(points[id])return points[id].lv;
   if(id.indexOf('k:')===0)return 'S0';
   if(id.indexOf('s:foundation:')===0){var u=g.YQ_FOUNDATION.find(function(x){return id==='s:foundation:'+x.id;});return u&&u.stage;}
   return null;
 }
 function choice(id,skill,head,right,pool,explain){
   var opts=[right];Y.shuffle(pool).some(function(x){if(x&&opts.indexOf(x)<0)opts.push(x);return opts.length===4;});
   if(opts.length<3)return null;
   return {id:id,skill:skill,head:head,options:Y.shuffle(opts),right:right,explain:explain};
 }
 function make(id,skill){
   var w=words[id],p=points[id],k,q;
   if(skill==='kana'){
     k=kana.find(function(x){return 'k:'+x.k===id;});
     return k&&choice(id,skill,k.k,k.r,kana.map(function(x){return x.r;}),k.k+' · '+k.r);
   }
   if(skill==='use'&&p){q=p.q;return {id:id,skill:skill,head:q.q,options:Y.shuffle(q.o),right:q.o[q.a],explain:q.e};}
   if(!w||!w.m||!w.r)return null;
   if(skill==='spell'){
     if(!/^[ぁ-んァ-ヶー]+$/.test(w.r))return null;
     return {id:id,skill:skill,head:hira(w.w)===hira(w.r)?w.m:w.w+' · '+w.m.split('；').slice(0,2).join('；'),right:w.r,explain:w.w+' · '+w.r+' · '+w.m};
   }
   if(skill!=='meaning'&&skill!=='listen')return null;
   if(skill==='listen'&&(C.quiet()||bySound[hira(w.r)]>1))return null;
   var book=W.members(w.lv==='S0'?'N5':w.lv);
   return choice(id,skill,skill==='listen'?'听读音，选词义':w.w,w.m,book.filter(function(x){return x.w!==w.w&&hira(x.r)!==hira(w.r);}).map(function(x){return x.m;}),w.w+' · '+w.r+' · '+w.m);
 }
 function weak(stage,unit){
   var items=C.prefs().items,now=Date.now(),rank=levels.indexOf(stage),pool=[],boost={};
   var seen=C.day().seen;
   Object.keys(items).forEach(function(id){
     if(seen[id])return;
     var lv=level(id);if(!lv||levels.indexOf(lv)>rank)return;
     if(stage==='S0'&&unit&&unit.hira&&id.indexOf('k:')===0&&unit.hira.indexOf(hira(id.slice(2)))<0){
       var stats=Y.KanaDrills&&Y.KanaDrills.getStats().items;
       if(!stats||!stats[id.slice(2)])return;
     }
     if(points[id]&&!Y.Progress.isLessonDone(points[id].uid))return;
     Object.keys(items[id]).forEach(function(skill){
       var v=items[id][skill];if(v.due>now||skill==='recall'||skill==='listen'&&C.quiet())return;
       if(v.run&&skill!=='spell'&&skill!=='listen')return;
       var same=unit&&((unit.words||[]).some(function(w){return W.id(w)===id;})||points[id]&&points[id].uid===unit.id);
       if(boost[skill]===undefined)boost[skill]=tune(skill).boost;
       pool.push({id:id,skill:skill,review:!!v.run,score:(v.run?0:25)+Math.min(35,(now-v.due)/day*5)+v.trend*20+(same?15:0)+(link(id,stage)?4:0)+boost[skill]});
     });
   });
   pool.sort(function(a,b){return b.score-a.score;});
   for(var i=0;i<pool.length;i++){var q=make(pool[i].id,pool[i].skill);if(q){q.review=pool[i].review;return q;}}
   return null;
 }
 function diagnostic(stage){
   var list=[],used=new Set(),history=events().filter(function(x){return Date.now()-x.at<30*day;});
   function draw(ids,skill,count){
     var seen=new Set(history.filter(function(a){return a.s===skill;}).map(function(a){return a.id;}));
     var pool=Y.shuffle(ids).sort(function(a,b){return Number(seen.has(a))-Number(seen.has(b));});
     for(var i=0;i<pool.length&&count;i++){
       if(used.has(pool[i]))continue;
       var q=make(pool[i],skill);if(!q)continue;
       list.push(q);used.add(q.id);count--;
     }
   }
   if(stage==='S0')draw(kana.filter(function(k){return /^[ぁ-んァ-ヶ]$/.test(k.k);}).map(function(k){return 'k:'+k.k;}),'kana',6);
   else {
     var ids=W.members(stage).map(W.id);
     draw(ids,'meaning',2);draw(ids,'spell',1);
     if(!C.quiet())draw(ids,'listen',1);
     draw(Object.keys(points).filter(function(id){return points[id].lv===stage;}),'use',2);
     draw(ids,'meaning',6-list.length);
   }
   return Y.shuffle(list);
 }
 function btn(label,cmd,cls){return '<button type="button" class="'+(cls||'op-line')+'" data-act="peStep" data-v="'+run.token+':'+cmd+'">'+e(label)+'</button>';}
 function render(){
   var r=run,q=r.list[r.at];r.token=++serial;
   var html='<div class="op gw fd"><div class="op-strip"><small>'+r.stage+' · '+(r.resume?'到期补练':'能力短测')+'</small>'+btn('退出','exit','op-small')+'</div>';
   if(!q){html+=(r.n?'<h2>答对 '+r.right+' / '+r.n+' 题</h2><p>跳过 '+(r.list.length-r.n)+' 题，不计错。'+e(advice(r.stage))+'</p>':'<h2>本次未作答</h2><p>已跳过全部 '+r.list.length+' 题，不计分，不影响能力评估。</p>')+btn('回到成长页','exit','op-main');}
   else {
     html+='<h3>'+C.skills[q.skill]+' · '+(r.at+1)+' / '+r.list.length+'</h3>'+(r.resume?(q.review?'<p>已到复习时间，再验证一次。</p>':'<p>上次这里没答对，换个时间再试一次。</p>'):'')+'<div class="fd-prompt">'+e(q.head)+'</div>';
     if(q.done){
       html+='<div class="gw-example"><b>'+(q.ok?'答对了':'正确答案：'+e(q.right))+'</b><p>'+e(q.explain)+'</p></div>';
       var x=link(q.id,r.stage);
       if(x)html+='<p class="gw-note">'+(x.uid?'已学例句':'词典例句')+' · '+e(x.title)+'<br>'+K.ruby(x.ex.ja)+(x.ex.zh?'<br>'+e(x.ex.zh):'')+'</p>';
       html+=btn(r.resume?'继续学习':r.at===r.list.length-1?'看结果':'下一题','next','op-main');
     }else{
       if(q.skill==='listen')html+=btn(q.playing?'播放中…':q.heard?'再听一次':'播放读音','play','op-main')+(q.failed?'<p>未能完成播放，可以重试或跳过。</p>':'');
       if(q.skill==='spell')html+='<input class="pe-input" id="peInput" lang="ja" autocorrect="off" autocomplete="off" placeholder="用假名输入读音" aria-label="输入假名读音">'+btn('检查拼写','spell','op-main');
       else if(q.skill!=='listen'||q.heard)html+=q.options.map(function(o,i){return btn(o,i,'op-line fd-choice');}).join('');
       html+=btn('跳过，不计分','skip','gw-skip');
     }
   }
   Y.sheet(html+'</div>',{tall:true,after:function(box){box.scrollTop=0;},onDismiss:function(){
     if(run!==r)return;run=null;Y.stopSpeak();
     if(r.resume){r.resume();return;}
     if(r.n&&Y.current().name==='/growth')refreshGrowth();
   }});
 }
 function refreshGrowth(){
     var view=document.getElementById('view');
     if(!view){Y.render();return;}
     var scroll=view.scrollTop,expanded=Array.from(view.querySelectorAll('details'),function(d){return d.open;});
     Y.render();
     view.querySelectorAll('details').forEach(function(d,i){if(i<expanded.length)d.open=expanded[i];});
     view.scrollTop=scroll;
 }
 function start(stage,list,resume){
   if(!list.length){Y.toast('暂无可用题目');return;}
   run={stage:stage,list:list,resume:resume,at:0,n:0,right:0};render();
 }
 Y.action('peStep',function(el){
   var r=run,v=el.getAttribute('data-v').split(':'),cmd=v[1];if(!r||r.token!==+v[0])return;
   var q=r.list[r.at];if(cmd==='exit'){r.resume=null;Y.closeSheet();return;}if(!q)return;
   if(cmd==='skip'&&!q.done||cmd==='next'&&q.done){
     if(cmd==='skip'&&r.resume)C.skip(q.id);
     Y.stopSpeak();r.at++;if(r.resume)Y.closeSheet();else render();return;
   }
   if(q.done)return;
   if(cmd==='play'&&q.skill==='listen'&&!q.playing){
     q.playing=true;render();var w=words[q.id];
     function finish(ok){if(run!==r||r.list[r.at]!==q||q.done)return;q.playing=false;q.failed=ok!==true;q.heard=q.heard||ok===true;render();}
     try{Promise.resolve(Y.speak(w.w,{reading:w.r,isJa:true,user:true})).then(finish,function(){finish(false);});}catch(err){finish(false);}return;
   }
   if(q.skill==='spell'){
     if(cmd!=='spell')return;var field=document.getElementById('peInput'),a=field&&field.value.trim();
     if(!a||!/^[ぁ-んァ-ヶー]+$/.test(hira(a))){Y.toast('请用假名输入读音');return;}
     q.ok=hira(a)===hira(q.right);
   }else{
     if(!/^[0-3]$/.test(cmd)||!q.options[+cmd]||q.skill==='listen'&&!q.heard)return;
     q.ok=q.options[+cmd]===q.right;
   }
   q.done=true;r.n++;if(q.ok)r.right++;Y.stopSpeak();
   if(r.resume&&points[q.id])K.evidence(q.id,q.ok);else C.record(q.id,q.skill,q.ok,{verified:true});
   Y.recordStudy(1,q.ok?1:0);if(!Y.save(true))Y.toast('进度仅在本次会话有效');render();
 });
 // First objective attempt per local day and material. Keep bounded, optional backup data.
 function valid(a){return Array.isArray(a)&&a.length<=1600&&a.every(function(x){return x&&typeof x.id==='string'&&x.id.length<256&&skills.indexOf(x.s)>=0&&levels.indexOf(x.lv)>=0&&Number.isSafeInteger(x.at)&&x.at>0&&typeof x.ok==='boolean'&&typeof x.later==='boolean';});}
 if(!valid(Y.state.practiceLog))Y.state.practiceLog=[];
 function events(){return Y.state.practiceLog||[];}
 function date(at){return new Date(at).toDateString();}
 function observe(id,s,ok,meta){
   var lv=level(id),now=Date.now();
   if(!lv||skills.indexOf(s)<0||meta&&meta.assisted||s==='listen'&&!(meta&&meta.verified))return;
   var log=events(),last=log.slice().reverse().find(function(x){return x.id===id&&x.s===s;});
   if(last&&(now<=last.at||date(last.at)===date(now)))return;
   log.push({id:id,s:s,lv:lv,at:now,ok:!!ok,later:!!last&&now-last.at>=day&&now-last.at<=90*day});
   Y.state.practiceLog=log.slice(-1600);Y.save();
 }
 function tune(s){
   var now=Date.now(),a=events().filter(function(x){return x.s===s&&x.later&&x.at<=now&&now-x.at<90*day;}).slice(-60);
   var enough=a.length>=12&&new Set(a.map(function(x){return date(x.at);})).size>=3&&new Set(a.map(function(x){return x.id;})).size>=4;
   var right=a.filter(function(x){return x.ok;}).length,ratio=right/a.length;
   var dir=!enough||Y.state.settings.fixedPractice?0:ratio<0.7?-1:ratio>=0.9?1:0;
   return {factor:1+dir*0.1,boost:dir?-dir*5:0,n:a.length,right:right,enough:enough};
 }
 function profile(lv){
   var now=Date.now(),a=events().filter(function(x){return x.lv===lv&&x.at<=now&&now-x.at<30*day;});
   return (lv==='S0'?['kana']:['meaning','spell','listen','use']).map(function(s){
     var latest=new Map();a.forEach(function(x){if(x.s===s)latest.set(x.id,x);});
     var n=latest.size,right=0;latest.forEach(function(x){if(x.ok)right++;});
     return {skill:s,n:n,right:right,ratio:n?right/n:0};
   });
 }
 function advice(lv){
   var a=profile(lv),enough=a.filter(function(x){return x.n>=3;}),idx=levels.indexOf(lv);
   if(lv==='S0'?a[0].n<6:enough.length<3||a[0].n<3||a[3].n<3)return '样本不足，暂不建议换级。可以再测一组不同材料。';
   var lowest=enough.sort(function(a,b){return a.ratio-b.ratio;})[0];
   if(lowest.ratio<0.55)return '建议先练'+C.skills[lowest.skill]+(idx?'，也可从 '+levels[idx-1]+' 复习。':'，从 S0 开始。');
   if(lowest.ratio>=0.8&&idx<5&&enough.length===a.length)return '目前表现较稳，可试试 '+levels[idx+1]+' 短测。';
   return '建议从 '+lv+' 继续，优先练'+C.skills[lowest.skill]+'。';
 }
 function panel(){
   var current=Y.Progress.getCurrentStage().stage;
   var html='<h3 class="jp-heading">能力参考</h3><p>近 30 天，每项材料取最近一天的首次作答。不含自评，不评口语，不代表 JLPT 等级。</p>';
   levels.forEach(function(lv){
     html+='<details class="fd-hint op-stat"'+(current===lv?' open':'')+'><summary>'+lv+(current===lv?' · 当前路线':' · 查看与短测')+'</summary>';
     profile(lv).forEach(function(x){html+='<div class="op-strip"><b>'+C.skills[x.skill]+'</b><small>'+(x.n?x.right+' / '+x.n+' 项 · ':'')+(x.n<3?'样本不足':x.ratio>=0.8?'较稳':x.ratio>=0.55?'继续练习':'建议补练')+'</small></div>';});
     html+='<p class="gw-note">'+advice(lv)+'</p><button class="op-line" data-act="peTest" data-v="'+lv+'">'+lv+' 短测 · 6 题，不改等级 →</button></details>';
   });
   html+='<details class="fd-hint op-stat"><summary>复习节奏 · '+(Y.state.settings.fixedPractice?'默认':'自动')+'</summary><p>近 90 天每项能力最多取 60 次间隔至少一天的再练。至少 12 次、4 项材料、3 个复习日才调整。低于 70% 提前复习，达到 90% 延后；仅影响后续能力排期，不改已有词卡。</p>';
   skills.forEach(function(s){var t=tune(s);html+='<p>'+C.skills[s]+' · '+t.right+'/'+t.n+' · '+(!t.enough?'积累中':t.boost>0?'间隔缩短 10%，优先补练':t.boost<0?'间隔延长 10%，降低优先级':'默认间隔')+'</p>';});
   return html+'<button class="op-line" data-act="peDefault">'+(Y.state.settings.fixedPractice?'重新启用自动调整':'恢复默认并暂停自动调整')+'</button></details>';
 }
 Y.action('peDefault',function(){var s=Y.state.settings;s.fixedPractice=!s.fixedPractice;if(!Y.save(true)){s.fixedPractice=!s.fixedPractice;Y.toast('设置未保存，请重试');return;}refreshGrowth();});
 Y.action('peTest',function(el){var lv=el.getAttribute('data-v');if(levels.indexOf(lv)>=0)start(lv,diagnostic(lv));});
 Y.Personal={valid:valid,observe:observe,tune:tune,profile:profile,advice:advice,panel:panel,diagnostic:diagnostic,weak:weak,link:link,
   before:function(stage,unit,resume){var q=weak(stage,unit);if(q)start(stage,[q],resume);else resume();}};
})(window);
