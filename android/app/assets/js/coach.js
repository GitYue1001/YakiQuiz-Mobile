/* Local learning policy. Evidence describes observed tasks, not proficiency estimates. */
(function(g){
  'use strict';
  var Y=g.YQ, KEY='yq_coach_v1', DAY=86400000;
  var goals={daily:'日常交流',exam:'JLPT 备考',media:'动漫游戏',work:'留学工作',fun:'兴趣学习'};
  var skills={kana:'假名辨认',listen:'听音辨义',spell:'单词拼写',meaning:'看词辨义',use:'句型理解',recall:'主动回想'};
  var emphasis={daily:['listen','use'],exam:['meaning','use'],media:['listen','meaning'],work:['spell','use'],fun:['recall','kana']};
  var data, warned=false;
  function date(at){var d=new Date(at);return [d.getFullYear(),d.getMonth()+1,d.getDate()].join('-');}
  function valid(raw){
    function obj(v){return !!v && typeof v==='object' && !Array.isArray(v);}
    function count(n){return Number.isSafeInteger(n) && n>=0;}
    if(!obj(raw)||raw.v!==1||!obj(raw.items)||!Array.isArray(raw.pins)||
      !raw.pins.every(function(p){return typeof p==='string' && p.charAt(0)==='/';})||
      !Object.prototype.hasOwnProperty.call(goals,raw.goal)||[5,10,20,30].indexOf(raw.minutes)<0)return false;
    if(raw.day && (!obj(raw.day.seen)||typeof raw.day.key!=='string'||!count(raw.day.answers)||!count(raw.day.returns)))return false;
    return Object.keys(raw.items).every(function(id){
      return /^(s|v|k):/.test(id) && obj(raw.items[id]) && Object.keys(raw.items[id]).every(function(k){
        var v=raw.items[id][k];
        return Object.prototype.hasOwnProperty.call(skills,k)&&obj(v)&&count(v.n)&&count(v.right)&&v.right<=v.n&&
          count(v.run)&&v.run<=v.right&&Number.isFinite(v.trend)&&v.trend>=0&&v.trend<=1&&count(v.last)&&count(v.due);
      });
    });
  }
  function load(){
    var raw;
    try{raw=JSON.parse(g.localStorage.getItem(KEY));}catch(ignore){}
    return valid(raw)?raw:{v:1,items:{},goal:'daily',minutes:10,pins:[]};
  }
  data=load();
  function day(){
    var key=date(Date.now());
    if(!data.day || data.day.key!==key || !data.day.seen)data.day={key:key,answers:0,returns:0,seen:{}};
    return data.day;
  }
  function persist(){
    try{g.localStorage.setItem(KEY,JSON.stringify(data));return true;}
    catch(e){if(!warned)Y.toast('空间不足，学习档案暂时只保存在本次会话');warned=true;return false;}
  }
  function configure(stage,goal,minutes,quiet){
    if(!Object.prototype.hasOwnProperty.call(goals,goal)||[5,10,20,30].indexOf(minutes)<0)return false;
    if(stage && !Y.Progress.setStartStage(stage))return false;
    data.goal=goal;data.minutes=minutes;data.ready=true;data.quiet=!!quiet;
    if(data.quiet && Y.stopSpeak)Y.stopSpeak();
    return persist();
  }
  function record(id,skill,ok){
    if(!id || !Object.prototype.hasOwnProperty.call(skills,skill) || !/^(?:s:|v:|k:)/.test(id))return;
    var group=data.items[id]||(data.items[id]={});
    var v=group[skill]||(group[skill]={n:0,right:0,run:0,trend:0});
    var now=Date.now();
    v.n++;v.right+=ok?1:0;v.last=now;v.run=ok?v.run+1:0;
    v.trend=0.65*v.trend+(ok?0:0.35);
    v.due=now+(ok?[1,3,7,14,30][Math.min(4,v.run-1)]*DAY:600000);
    if(skill==='recall')day().returns++;else day().answers++;
    day().seen[id]=now;
    persist();
  }
  function word(w,skill,ok){if(w && w.w)record(g.YQ_SRS.vocabKey(w.w,w.r||''),skill,ok);}
  function evidence(id,skill){var group=data.items[id];return group && group[skill];}
  function focus(id,at){
    var group=data.items[id]||{}, chosen=null;
    Object.keys(skills).forEach(function(skill){
      var v=group[skill];
      if(!v || !v.n || (skill==='listen' && data.quiet))return;
      if(skill==='recall' && chosen)return;
      var late=Math.max(0,at-v.due)/DAY;
      var need=Math.min(1,v.trend+Math.min(0.35,late/14)+(v.run===0?0.2:0));
      var boost=emphasis[data.goal].indexOf(skill)>=0?0.1:0;
      if(!chosen || need+boost>chosen.need+chosen.boost)chosen={skill:skill,need:need,boost:boost,v:v};
    });
    return chosen;
  }
  function score(id,due,related,prereq,at){
    var f=focus(id,at),age=Math.max(0,at-due)/DAY;
    var risk=Math.min(1,0.3+age/7);
    return risk*30+(f?f.need*25:0)+(related?20:0)+(prereq?15:0)+(f?100*f.boost:0);
  }
  function cap(){return {5:2,10:4,20:6,30:8}[data.minutes];}
  function ready(){
    var p=Y.Progress.getProfile();
    return !!(data.ready||p.stageConfirmed||Object.keys(Y.state.lessons||{}).length||Y.state.stats.answered||Object.keys(data.items).length||Object.keys(Y.state.words.known||{}).length||Object.keys(Y.state.kana.mastered||{}).length||g.YQ_SRS.getAllCards().some(function(c){return c.reps>0;}));
  }
  function summary(){
    var out={};Object.keys(skills).forEach(function(s){out[s]={n:0,right:0,weak:0};});
    Object.keys(data.items).forEach(function(id){Object.keys(skills).forEach(function(skill){
      var v=evidence(id,skill);if(!v||!v.n)return;
      out[skill].n+=v.n;out[skill].right+=v.right;if(!v.run)out[skill].weak++;
    });});return out;
  }
  // An existing, actually attempted item can return for a short targeted exercise.
  // Restrict to the active syllabus, and never infer a tested skill from a card view.
  function plan(stage,unit){
    var rank=['S0','N5','N4','N3','N2','N1'].indexOf(stage),at=Date.now();
    var unitWords=(unit && unit.words||[]).map(function(w){return g.YQ_SRS.vocabKey(w.w,w.r);});
    var cardMap={}, allowed={}, candidates=[], starter={}, today=day(), mixed=[];
    try{starter=(JSON.parse(g.localStorage.getItem('yq_interleave_v1'))||{}).starter||{};}catch(ignore){}
    Object.keys(Y.Knowledge.lessons).forEach(function(uid){
      var l=Y.Knowledge.lessons[uid], r=['S0','N5','N4','N3','N2','N1'].indexOf(l.lesson.lv);
      if(r<0||r>rank||!Y.Progress.isLessonDone(uid))return;
      l.words.forEach(function(w){allowed[w.key]=1;});
      if(r && mixed.length===0){
        var question=Y.Knowledge.practice(l.lesson).find(function(q){
          var v=evidence(q.point,'use');return !today.seen[q.point] && (!v || v.due<=at);
        });
        var word=l.words.find(function(w){
          var v=evidence(w.key,'meaning'), card=g.YQ_SRS.getCard(w.key);
          return w.m && !today.seen[w.key] && (!v||v.due<=at) && !(card&&(card.due>at||card.last&&date(card.last)===date(at)));
        });
        if(question&&word && l.words.some(function(w){return w.m&&w.m!==word.m;})){
          mixed=[{id:word.key,skill:'meaning',word:Object.assign({lv:l.lesson.lv},word),pool:l.words,lesson:uid},{id:question.point,skill:'use',question:question,lesson:uid}];
        }
      }
      l.points.forEach(function(p){
        if(!r||!p.examples.length)return;
        var f=focus(p.id,at);
        if(!Y.Knowledge.weak(p.id)&&(!f||f.v.due>at))return;
        candidates.push({id:p.id,skill:'use',title:p.title,lesson:uid,due:f?f.v.due:at,weak:Y.Knowledge.weak(p.id),related:unit && uid===unit.id});
      });
    });
    g.YQ_SRS.getAllCards().forEach(function(c){
      if(c.type!=='v'||!c.w||!c.r||!c.m)return;
      var r=['S0','N5','N4','N3','N2','N1'].indexOf(c.lv);
      if(!allowed[c.key] && !(starter[c.key] && c.reps && r<=1) && !(c.reps && r>0 && r<=rank))return;
      cardMap[c.key]=c;
      var f=focus(c.key,at),due=f?Math.min(c.due,f.v.due):c.due;
      if(due>at || date(c.last||c.created)===date(at))return;
      var skill=f&&f.v.run===0?f.skill:(emphasis[data.goal].indexOf('listen')>=0&&!data.quiet?'listen':'meaning');
      if(skill==='recall'||skill==='kana'||skill==='use'||(skill==='listen'&&data.quiet))skill='meaning';
      candidates.push({id:c.key,skill:skill,title:c.w,due:due,weak:f&&f.v.run===0,related:unitWords.indexOf(c.key)>=0});
    });
    var kana=Y.KanaDrills&&Y.KanaDrills.getStats().items||{};
    var pairs=g.YQ_KANA_FLAT||{};
    Object.keys(kana).forEach(function(ch){
      var k=kana[ch], v=evidence('k:'+ch,'kana');
      if(!k.lastTs||date(k.lastTs)===date(at)||k.dueTs>at)return;
      if(v && v.last>=k.lastTs && v.due>at)return;
      var set=(pairs.hira||[]).concat(pairs.kata||[]), hit=set.find(function(c){return c.k===ch;});
      if(!hit)return;
      candidates.push({id:'k:'+ch,skill:'kana',title:ch,reading:hit.r,due:k.dueTs,weak:v?!v.run:k.wrong>k.ok,related:(unit&&unit.words||[]).some(function(w){return w.r&&w.r.indexOf(ch)>=0;})});
    });
    if(Y.Atlas)Y.Atlas.due(stage,at).forEach(function(c){candidates.push(c);});
    var pool=Object.keys(cardMap).map(function(id){return cardMap[id];});
    var ranked=candidates.filter(function(c){return !today.seen[c.id] && Number.isFinite(c.due);});
    ranked.forEach(function(c){
      var value=score(c.id,c.due,c.related,c.related&&c.skill==='kana',at)+(c.weak?10:0);
      c.score=value;c.word=cardMap[c.id];c.pool=pool;c.kana=kana;
      c.reason=c.weak?'这里有过失误，再练一次确认。':c.atlas?'已学课的图解练习到期了。':c.related?'本单元会用到，正好到复习时间。':'上次学过的内容已到复习时间。';
    });
    ranked.sort(function(a,b){return b.score-a.score||a.due-b.due;});
    if(!mixed.length){
      var practiced=(pairs.hira||[]).concat(pairs.kata||[]).filter(function(x){return kana[x.k]&&kana[x.k].lastTs;});
      var first=ranked.find(function(c){return c.skill==='kana'&&practiced.some(function(x){return x.r&&x.r!==c.reading;});});
      var second=ranked.find(function(c){return c.word&&pool.some(function(w){return w.m&&w.m!==c.word.m;});});
      if(first&&second)mixed=[first,Object.assign({},second,{skill:'meaning'})];
    }
    return {best:ranked[0]||null,weak:ranked.filter(function(c){return c.weak;}),due:ranked.filter(function(c){return !c.weak;}),mixed:mixed};
  }
  // A round owns only its ungraded queue. The ordinary quiz owns navigation and feedback.
  function round(stage,unit,node){
    var seen=Object.create(null),retries=[],last='',missed=false,done=0,start=Date.now();
    var limit=cap(), deadline=start+data.minutes*60000, fresh=null;
    if(node && node.kind==='lesson' && unit.lesson){
      var intro=Y.Knowledge.practice(unit.lesson)[0];
      if(intro)fresh={id:intro.point,question:intro,skill:'use',intro:true,lesson:unit.id};
    }
    function make(c){
      var q,skill=c.skill,options,answer;
      if(c.atlas){
        var a=g.YQ_ATLAS.quiz[+c.atlas.split(':')[1]];
        if(!a || !Array.isArray(a.options) || !Number.isInteger(a.answer) || a.kind==='pitch')return null;
        q={head:a.passage||a.prompt,hint:a.passage?a.prompt:'选择正确答案',speak:a.passage||'',options:a.options.slice(),answer:a.answer,explain:a.explain,chineseOptions:a.optionLang==='zh'};
      } else if(c.question || skill==='use'){
        var source=c.question||Y.Knowledge.practice(Y.Knowledge.lessons[c.lesson].lesson).find(function(x){return x.point===c.id;});
        if(!source)return null;
        q={head:source.q,speak:source.ja||'',reading:source.rd||'',options:source.o.slice(),answer:source.a,explain:source.e,hint:source.hint,chineseOptions:source.cn,promptZh:source.promptZh,answerZh:source.answerZh};
        if(c.intro)q.hint='先看例句 · '+source.e;
      } else {
        var kana=skill==='kana',w=c.word;
        if(!kana&&!w)return null;
        // Recognition is not spelling. Never award a spelling or listening grade for a visual choice.
        if(!kana)skill='meaning';
        var pool=kana?(g.YQ_KANA_FLAT.hira||[]).concat(g.YQ_KANA_FLAT.kata||[]).filter(function(x){return c.kana[x.k]&&c.kana[x.k].lastTs;}).map(function(x){return x.r;}):c.pool.map(function(x){return x.m;});
        answer=kana?c.reading:w.m;options=[answer];
        Y.shuffle(pool).some(function(x){if(x&&options.indexOf(x)<0)options.push(x);return options.length===4;});
        if(options.length<2)return null;
        options=Y.shuffle(options);
        q={head:kana?c.title:w.w,speak:kana?c.title:w.w,reading:kana?'':w.r,isKana:kana,options:options,answer:options.indexOf(answer),chineseOptions:true,hint:kana?'选择读音':'选择词义',explain:kana?c.title+' · '+answer:w.r+' · '+answer};
      }
      q.drill=true;q.small=true;
      q.adapt={id:c.id,skill:skill,word:c.word,atlas:!!c.atlas,kana:skill==='kana'?c.title:null,intro:c.intro,label:c.intro?'新课预习':c.weak?'巩固易错点':c.due?'到期复习':'综合练习'};
      return q;
    }
    function next(){
      if(done>=limit || Date.now()>=deadline)return null;
      if(retries.length && retries[0].after<=done)return retries.shift().q;
      var p=plan(stage,unit),all=p.weak.concat(p.due,p.mixed);
      if(!all.length && !done)return null;
      if(fresh && done>0 && !missed && !seen[fresh.id])all.unshift(fresh);
      function rank(c){
        var same=last && (c.word?'meaning':c.skill)===last;
        return (c.intro?120:c.score||12)+(c.weak?12:0)+(same?(missed?18:-65):0);
      }
      all.sort(function(a,b){return rank(b)-rank(a);});
      for(var i=0;i<all.length;i++){
        var c=all[i];if(seen[c.id])continue;
        var q=make(c);if(q){seen[c.id]=true;return q;}
      }
      return null;
    }
    function answer(q,ok){
      var t=q.adapt;if(t.answered)return;
      t.answered=true;done++;last=t.skill;missed=!ok;
      if(!t.retry){
        if(t.skill==='use'&&!t.atlas)Y.Knowledge.evidence(t.id,ok);
        else record(t.id,t.skill,ok);
        if(t.word){g.YQ_SRS.rate(t.id,ok?3:1,t.word);g.YQ_SRS.flush();}
        if(t.kana && Y.KanaDrills)Y.KanaDrills.recordResult(t.kana,ok);
        if(!ok && done+1<limit){
          var retry=Object.assign({},q,{adapt:Object.assign({},t,{answered:false,retry:true,label:'再试一次'})});
          var right=q.options[q.answer];retry.options=Y.shuffle(q.options.slice());retry.answer=retry.options.indexOf(right);
          retries.push({q:retry,after:done+1});
        }
      }
    }
    return {next:next,answer:answer,limit:limit};
  }
  function pick(stage,unit){
    return plan(stage,unit).best;
  }
  function skip(id){day().seen[id]=Date.now();persist();}
  function pin(id){var i=data.pins.indexOf(id);if(i>=0)data.pins.splice(i,1);else data.pins.unshift(id);persist();}
  Y.Coach={valid:valid,goals:goals,skills:skills,prefs:function(){return data;},day:day,configure:configure,ready:ready,record:record,word:word,
    score:score,cap:cap,focus:focus,summary:summary,pick:pick,plan:plan,round:round,evidence:evidence,skip:skip,pin:pin,quiet:function(){return !!data.quiet;},
    reset:function(){try{g.localStorage.removeItem(KEY);}catch(ignore){}data=load();}};
})(window);
