/* Short guided applications and end-of-stage checks. Course flags remain authoritative. */
(function(g){
  'use strict';
  var Y=g.YQ,C=Y.Coach,e=Y.esc,units=g.YQ_FOUNDATION,stages=['S0','N5'],byId=Object.create(null);
  var run=null,serial=0;
  units.forEach(function(u){byId[u.id]=u;});
  function group(stage){return units.filter(function(u){return u.stage===stage;});}
  function initial(migrate){
    var x={};
    stages.forEach(function(s){
      x[s]={status:migrate&&Y.Progress.stageComplete(s)?'legacy':'open',rounds:0,score:null,miss:[]};
    });
    return x;
  }
  function valid(x){
    return !!x && stages.every(function(s){
      var r=x[s];
      if(!r||['legacy','open','passed','continued'].indexOf(r.status)<0||!Number.isSafeInteger(r.rounds)||r.rounds<0||!Array.isArray(r.miss))return false;
      if(!r.rounds)return r.score===null&&!r.miss.length&&(r.status==='open'||r.status==='legacy');
      return Number.isInteger(r.score)&&r.score>=0&&r.score<=5&&(r.score<4||r.status==='passed')&&r.miss.length===5-r.score&&r.miss.every(function(id,i){
        return typeof id==='string'&&byId[id]&&byId[id].stage===s&&r.miss.indexOf(id)===i;
      });
    });
  }
  // Only a pre-feature save can inherit fully cleared stages. A chosen start is not a pass.
  if(!valid(Y.state.foundation)){
    Y.state.foundation=initial(Y.state.foundation===undefined);
    if(!Y.save(true))Y.toast('存储空间不足，学习进度可能无法保留');
  }
  function result(s){return Y.state.foundation[s];}
  function needsCheck(s){return stages.indexOf(s)>=0&&result(s).status==='open';}
  function eligible(s){return stages.indexOf(s)>=0&&Y.Progress.stageComplete(s);}
  function key(u){return 's:foundation:'+u.id;}
  function skill(u){return u.stage==='S0'?'kana':'use';}
  function evidence(u){return C.evidence(key(u),skill(u));}
  function suggest(s,unit){
    var u=unit&&byId[unit.id];
    if(!u||u.stage!==s)return null;
    if(!evidence(u))return u;
    var due=units.slice(0,units.indexOf(u)+1).filter(function(item){
      var v=evidence(item);return v&&v.due<=Date.now();
    });
    return due.sort(function(a,b){return evidence(a).due-evidence(b).due;})[0]||null;
  }
  function paint(){run.token=++serial;if(Y.current().name==='/foundation')Y.render();else Y.go('/foundation');}
  function clear(){run=null;}
  function leave(){var r=run;clear();Y.stopSpeak();if(r.resume)r.resume();else Y.go(r.back);}
  function start(mode,list,back,resume){
    run={mode:mode,stage:list[0].stage,list:list,at:0,back:back,resume:resume,miss:[],retry:false};
    if(mode==='test')ask();else teach();
  }
  function lesson(u,resume){start('lesson',[u],resume?'/home':'/growth',resume);}
  function check(s,back){
    if(!eligible(s))return;
    var r=result(s),all=group(s),offset=r.rounds*5%all.length;
    var weak=all.filter(function(u){var v=evidence(u);return v&&!v.run&&r.miss.indexOf(u.id)<0;});
    // Rotate through topics, prioritizing the last misses and one other recent difficulty.
    var list=r.miss.map(function(id){return byId[id];});
    if(list.length<5&&weak.length)list.push(weak.sort(function(a,b){return evidence(b).last-evidence(a).last;})[0]);
    all.slice(offset).concat(all.slice(0,offset)).forEach(function(u){if(list.length<5&&list.indexOf(u)<0)list.push(u);});
    start('test',Y.shuffle(list),back);
  }
  function review(s,back){
    if(eligible(s)&&result(s).miss.length)start('repair',result(s).miss.map(function(id){return byId[id];}),back);
  }
  function open(s,back){
    if(!eligible(s))return;
    run={mode:'test',stage:s,back:back,phase:'intro'};paint();
  }
  function teach(){
    var r=run,u=r.list[r.at],v=evidence(u);
    r.phase='teach';r.retry=false;r.variant=r.mode==='repair'?0:(v?v.n%u.items.length:0);paint();
  }
  function ask(){
    var r=run,u=r.list[r.at];
    if(r.mode==='test')r.variant=1+result(r.stage).rounds%(u.items.length-1);
    r.q=u.items[r.variant];r.options=Y.shuffle(r.q.slice(2,5));r.phase='ask';paint();
  }
  function commit(next,phase){
    var r=run,old=result(r.stage);
    Y.state.foundation[r.stage]=next;
    if(!Y.save(true)){
      Y.state.foundation[r.stage]=old;r.pending=next;r.after=phase;r.phase='error';paint();return;
    }
    if(phase==='leave'){leave();return;}
    r.phase=phase;paint();
  }
  function answer(n){
    var r=run,u=r.list[r.at];
    r.chosen=r.options[n];r.ok=r.chosen===r.q[2];
    if(!r.retry){
      C.record(key(u),skill(u),r.ok);Y.recordStudy(1,r.ok?1:0);
      if(!r.ok)r.miss.push(u.id);
    }
    r.phase='explain';
    if(r.mode==='test'&&r.at===4){
      var old=result(r.stage),score=5-r.miss.length;
      commit({rounds:old.rounds+1,score:score,miss:r.miss.slice(),status:score>=4?'passed':old.status},'explain');return;
    }
    paint();
  }
  function advance(){
    var r=run;
    if(r.mode==='lesson'&&!r.ok&&!r.retry){
      r.retry=true;r.variant=(r.variant+1)%r.list[r.at].items.length;ask();return;
    }
    if(++r.at<r.list.length){if(r.mode==='test')ask();else teach();return;}
    if(r.mode==='lesson'){leave();return;}
    r.phase='result';paint();
  }
  Y.action('fdStep',function(el){
    var r=run,t=el.getAttribute('data-v').split(':'),cmd=t[1];
    if(!r||+t[0]!==r.token)return;
    var p=r.phase,s=r.stage,menu=p==='intro'||p==='result';
    if(cmd==='leave')leave();
    else if(p==='error'&&cmd==='save')commit(r.pending,r.after);
    else if(menu&&cmd==='test')check(s,r.back);
    else if(menu&&cmd==='repair')review(s,r.back);
    else if(menu&&cmd==='continue'&&needsCheck(s)&&eligible(s)&&result(s).rounds){
      commit(Object.assign({},result(s),{status:'continued'}),'leave');
    }else if(p==='teach'&&cmd==='ask')ask();
    else if(p==='ask'&&/^[012]$/.test(cmd))answer(+cmd);
    else if(p==='explain'&&cmd==='next')advance();
  });
  function button(label,cmd,cls){
    return '<button type="button" class="'+(cls||'op-main')+'" data-act="fdStep" data-v="'+run.token+':'+cmd+'">'+e(label)+'</button>';
  }
  function summary(r){
    var s=r.stage,a=result(s),repair=r.mode==='repair',pass=a.score>=4,gate=needsCheck(s);
    var title=repair?'补练结束':!a.rounds?'试试不看提示，能答几题？':(r.phase==='intro'?'上次':'本轮')+(pass?'达标':'再巩固一下')+' · '+a.score+' / 5';
    var html='<h2>'+title+'</h2><p>'+(repair?'补练不改小测成绩。可以趁现在换一组题再试。':'每次 5 题，答对 4 题达标。只用于安排练习，不代表 JLPT 成绩。')+'</p>';
    if(a.miss.length&&!repair)html+='<p class="gw-note">上次没答对：'+a.miss.map(function(id){return e(byId[id].title);}).join('、')+'。</p>';
    if(!a.rounds||repair)html+=button(a.rounds?'重新小测':'开始 5 题','test');
    else if(pass)html+=button(r.back==='/home'?'继续学习':'回到成长页','leave');
    if(a.miss.length&&!repair)html+=button('补练 '+a.miss.length+' 个主题','repair',pass?'op-line':'op-main');
    if(a.rounds&&!repair)html+=button(pass?'再测一次':'直接重新小测','test','op-line');
    if(a.rounds&&gate)html+=button('先去 '+(s==='S0'?'N5':'N4')+'，保留错项','continue','op-line');
    if(a.rounds&&!gate&&!pass)html+='<p>保留原阶段，随时可以回来练。</p>';
    return html;
  }
  function showExample(u){
    var zh=u.translation.split('｜'),v=evidence(u),fold=run.mode!=='repair'&&v&&v.run>=2;
    var html='<h2>'+e(u.title)+'</h2><p>'+e(u.goal)+'</p>';
    u.example.split('｜').forEach(function(text,i){
      var hint='<p>'+e(zh[i])+'</p>';
      html+='<div class="gw-example"><div class="op-strip"><strong lang="ja">'+Y.Knowledge.ruby(text)+'</strong><button type="button" class="gw-play" data-act="speak" data-ja="1" '+(text.length===1?'data-kana="1" ':'')+'data-text="'+e(text)+'">听读</button></div>'+
        (fold?'<details class="fd-hint"><summary>看提示</summary>'+hint+'</details>':hint)+'</div>';
    });
    var tip='<p class="gw-note">'+e(u.tip)+'</p>';
    return html+(fold?'<details class="fd-hint"><summary>复习要点</summary>'+tip+'</details>':tip)+button('我来试试','ask')+
      (run.resume?button('直接继续主线','leave','gw-skip'):'');
  }
  function question(r){
    var q=r.q,html='<div class="fd-prompt" lang="ja">'+q[0].split('｜').map(e).join('<br>')+'</div><p class="gw-note">'+e(q[1])+'</p>';
    if(r.phase==='ask')return html+r.options.map(function(opt,i){return button(opt,i,'op-line fd-choice');}).join('');
    var last=r.at===r.list.length-1;
    var next=r.mode==='lesson'?(!r.ok&&!r.retry?'换个例子再试':r.resume?'继续主线':'回到成长页'):last?'看结果':'下一题';
    return html+'<section class="gw-example" aria-live="polite"><b>'+(r.ok?'答对了':'你选了「'+e(r.chosen)+'」')+'</b><p>正确答案：'+e(q[2])+'</p><p>'+e(q[5])+'</p></section>'+button(next,'next');
  }
  function render(){
    var r=run;if(!r)return '<div class="op"><button class="op-line" data-act="goto" data-to="/home">回到学习</button></div>';
    var label=r.mode==='test'?'阶段小测':r.mode==='repair'?'错项补练':'跟课练习';
    var html='<div class="op gw fd"><div class="op-strip"><button data-act="goto" data-to="'+r.back+'">← '+(r.back==='/home'?'学习':'成长')+'</button><small>'+r.stage+' · '+label+'</small></div>';
    if(r.phase==='error')return html+'<h2>进度还没保存</h2><p>请清理设备空间后再试，暂未更改阶段。</p>'+button('重试保存','save')+'</div>';
    if(r.phase==='intro'||r.phase==='result')return html+summary(r)+'</div>';
    if(r.list.length>1)html+='<div class="op-label">第 '+(r.at+1)+' / '+r.list.length+' 题</div>';
    return html+(r.phase==='teach'?showExample(r.list[r.at]):question(r))+'</div>';
  }
  function growth(){
    clear();
    return '<h3 class="jp-heading">入门练习</h3>'+stages.map(function(s){
      var list=group(s),a=result(s),n=list.filter(evidence).length;
      var detail={open:'',legacy:' · 保留旧进度',passed:' · 已达标过',continued:' · 已自主继续'}[a.status];
      var html='<section class="op-stat"><b>'+s+' · 练过 '+n+' / '+list.length+' 个主题</b>';
      if(eligible(s)){
        html+='<p>'+(a.rounds?'最近小测 '+a.score+' / 5':'还没小测')+detail+'</p>';
        html+='<button class="op-line" data-act="fdCheck" data-v="'+s+'">'+(a.miss.length?'查看错项与补练':'阶段小测 · 5 题')+' →</button>';
      }
      return html+'<details class="fd-hint"><summary>跟课练习 · 看示范</summary>'+list.map(function(u){
        return '<button class="op-line" data-act="fdLesson" data-v="'+u.id+'">'+e(u.title)+(a.miss.indexOf(u.id)>=0?' · 上次错项':'')+' →</button>';
      }).join('')+'</details></section>';
    }).join('');
  }
  Y.action('fdLesson',function(el){var u=byId[el.getAttribute('data-v')];if(u)lesson(u);});
  Y.action('fdCheck',function(el){open(el.getAttribute('data-v'),'/growth');});
  Y.route('/foundation',render);
  Y.Foundation={initial:initial,valid:valid,clear:clear,suggest:suggest,lesson:lesson,needsCheck:needsCheck,result:result,open:open,growth:growth};
})(window);
