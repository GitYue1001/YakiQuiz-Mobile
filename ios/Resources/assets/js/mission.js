/* Tactical learning hub. Existing campaign nodes own progression, not this view. */
(function(g){
  'use strict';
  var Y=g.YQ,C=Y.Coach,e=Y.esc, draft, launch;
  var stages={S0:'零基础',N5:'入门',N4:'初级',N3:'中级',N2:'进阶',N1:'高阶'};
  var tools=[['/roadmap','主线路线','按单元续学'],['/checkin','七日打卡','每日一词 · 盖章'],['/learn','五十音','认读 · 描红'],['/learn/words','单词','拼写 · 听辨'],['/kanji','汉字','字形 · 读音'],['/learn/lessons','系统课','语法 · 例句'],['/practice','自由练习','分级题库'],['/review','间隔复习','到期记忆卡'],['/lookup','查表','查词与假名'],['/lab','朗读实验室','输入日语点读'],['/me/wrong','错题本','重练错题'],['/atlas','言の庭','图解 · 词典']];
  function btn(label,act,val,cls){return '<button type="button" class="'+(cls||'op-line')+'" data-act="'+act+'" data-v="'+e(val||'')+'">'+label+'</button>';}
  function link(to,label,cls){return '<button type="button" class="'+(cls||'op-line')+'" data-act="goto" data-to="'+to+'">'+label+'<b aria-hidden="true">↗</b></button>';}
  function title(code,text){return '<div class="op-label"><i></i>'+code+'</div><h2>'+text+'</h2>';}
  function field(label,key,values){return '<fieldset><legend>'+label+'</legend><div class="op-options">'+Object.keys(values).map(function(id){return '<button type="button" data-act="opChoose" data-k="'+key+'" data-v="'+id+'" aria-pressed="'+(String(draft[key])===id)+'">'+values[id]+'</button>';}).join('')+'</div></fieldset>';}
  function init(){var p=C.prefs();draft={stage:Y.Progress.getProfile().startStage||'S0',minutes:p.minutes,goal:p.goal,quiet:C.quiet()?'yes':'no'};}
  function setup(first){
    return '<section class="op op-form" data-first="'+first+'">'+title('YAKIQUIZ / 0.2.0',first?'从哪里开始？':'调整学习计划')+
      '<p>按你的起点推荐任务，随时可以改。已有进度会保留。</p>'+
      field('01　学习起点','stage',{S0:'五十音',N5:'N5',N4:'N4',N3:'N3',N2:'N2',N1:'N1'})+
      field('02　最想做什么','goal',C.goals)+field('03　每天计划','minutes',{5:'5 分钟',10:'10 分钟',20:'20 分钟',30:'30 分钟'})+
      field('04　声音','quiet',{no:'正常朗读',yes:'安静学习'})+
      btn(first?'生成今日路线　→':'保存计划','opSave','','op-main')+(first?btn('跳过，从五十音开始','opSkipSetup','','op-small'):btn('取消','closeSheet','','op-small'))+'</section>';
  }
  Y.action('opEdit',function(){init();Y.sheet(setup(false));});
  Y.action('opChoose',function(el){var k=el.getAttribute('data-k');draft[k]=el.getAttribute('data-v');var b=el.parentNode.querySelectorAll('button');for(var i=0;i<b.length;i++)b[i].setAttribute('aria-pressed',String(b[i]===el));});
  Y.action('opSave',function(){
    var saved=C.configure(draft.stage,draft.goal,+draft.minutes,draft.quiet==='yes');
    if(!saved)Y.toast('计划未能保存，当前会话仍可学习');
    Y.closeSheet();Y.render();
  });
  Y.action('opSkipSetup',function(){C.configure('S0','daily',10,false);Y.render();});
  Y.action('opQuiet',function(){var p=C.prefs();C.configure(null,p.goal,p.minutes,!p.quiet);Y.render();});
  function pinned(){var pins=C.prefs().pins;return tools.filter(function(t){return pins.indexOf(t[0])>=0;});}
  function planButton(p){
    var icon='<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 7h4m6 0h8M3 17h9m6 0h3"/><circle cx="10" cy="7" r="3"/><circle cx="15" cy="17" r="3"/></svg>';
    return btn('<span class="op-goal"><small>我的学习计划</small><strong>'+C.goals[p.goal]+' · '+p.minutes+' 分钟</strong></span><span class="op-adjust">'+icon+'调整计划</span>','opEdit','','op-edit');
  }
  function landscape(){
    return '<svg aria-hidden="true" class="op-mountain" viewBox="0 0 200 168" fill="none">'+
      '<circle cx="130" cy="69" r="49" fill="#e5fa1a"/><circle cx="130" cy="69" r="60" stroke="#e5fa1a" stroke-dasharray="1 5"/>'+
      '<path d="M55 38h49m-24 6h43m21 29h56m-39 6h31" stroke="#18191b" stroke-width="3"/>'+
      '<path d="M0 155L60 115 93 81 113 81 145 111 200 136V168H0Z" fill="#22242a"/>'+
      '<path d="M58 118L93 81H113L153 117 126 105 131 114 109 99 103 110 97 96 80 115 84 104Z" fill="#fafafa"/>'+
      '<path d="M0 155L60 115 93 81H113L145 111 200 136M25 158L89 107M172 141L120 106" stroke="#f2f2f2" stroke-opacity=".45"/>'+
      '<path d="M0 168L65 147 109 144 163 121 200 125V168Z" fill="#101114"/><path d="M71 153L134 143 177 127 200 128" stroke="#777b84"/></svg>';
  }
  function home(stage,unit,node,counts,idx,streak){
    Y.Guided.clear();Y.Foundation.clear();
    var gate=!node&&Y.Foundation.needsCheck(stage)&&Y.Progress.stageComplete(stage);
    var p=C.prefs(),ratio=counts.total?Math.round(counts.done*100/counts.total):0;
    var label=node?unit.title:'当前阶段已完成', display=node?node.title:'下一段旅程';
    var W=Y.WordPlan,solo=W.focused(),book=W.selected(stage),info=solo?W.summary(book):null;
    var top=btn('<strong>'+stage+'</strong>'+stages[stage]+' ▾','openStagePicker','','op-switch');
    var mark='YQ / '+stage+'　UNIT '+('0'+(idx+1)).slice(-2),counter=counts.done+' / '+counts.total+' 关';
    var note=streak?'连续学习 '+streak+' 天':'今日旅程',cta=counts.done?'继续学习':'开始学习';
    if(solo){
      top=btn('<strong>'+W.books[book]+'</strong> ▾','wpBooks',stage,'op-switch');
      mark='WORD BOOK';counter='练过 '+info.practiced+' / '+info.total+' 词';
      ratio=info.total?Math.round(100*info.practiced/info.total):0;
      note=info.due?'到期复习 '+info.due+' 词':'专注背词';
      display=info.total?W.books[book]:'还没有单词';
      label=info.total?'待学 '+info.pending+' 词'+(info.marked?' · 待验证 '+info.marked+' 词':''):(book==='saved'?'查词时点星标收藏':'查词时点「加入记忆计划」');
      cta=!info.total?'去查词':info.practiced===info.total&&!info.due?'换一本词书':info.practiced?'继续背词':'开始背词';
      if(info.total&&info.practiced===info.total&&!info.due)label='这本词书都练过了，暂无到期词';
    }else if(gate){
      var last=Y.Foundation.result(stage);
      mark='YQ / '+stage+'　CHECK';note='主线关卡已完成';
      display=last.rounds?'再巩固一下':'阶段小测';
      label=last.rounds?'上次答对 '+last.score+' / 5，可先补练 '+last.miss.length+' 个主题':'共 5 题，答对 4 题就达标';
      cta=last.rounds?'查看错项与补练':'去小测';
    }else{
      var part=node&&Y.Foundation.suggest(stage,unit);
      label=part?'先练一小组词，再试试'+part.goal:node?'先练一小组词，再学'+label:'下一站，看看学习路线';
    }
    function continueCourse(){
      if(!C.ready())C.configure(null,p.goal,p.minutes,p.quiet);
      function resume(){
        if(node)Y.launchStudyNode(node.kind,unit.id,unit.lesson&&unit.lesson.i);
        else Y.go('/roadmap');
      }
      try {
        var round=C.round(stage,unit,node), first=round.next();
        if(first && g.YQ_QUIZ.startDrill({title:'今日学习',level:stage,questions:[first],adaptive:round,resume:resume}))return;
      } catch(error){console.warn('Adaptive warm-up unavailable',error);}
      resume();
    }
    launch=function(){
      if(!solo&&gate){Y.Foundation.open(stage,'/home');return;}
      if(solo&&!info.total){Y.openWordDictionary();return;}
      if(solo&&info.total===info.practiced&&!info.due){W.openBooks(stage);return;}
      function begin(){Y.Guided.start(stage,unit,solo,solo?null:continueCourse);}
      if(!solo&&node)Y.Personal.before(stage,unit,begin);else begin();
    };
    return '<div class="op op-home one-home"><div class="op-strip op-controls">'+
      top+
      '<div>'+btn(C.quiet()?'静音':'声音开','opQuiet','','op-sound')+btn(p.minutes+' 分钟 ▾','opEdit','','op-small')+'</div></div>'+
      '<section class="op-hero" data-guide="campaign-map"><div class="op-coordinate"><b>'+mark+'</b><span>'+counter+'</span></div>'+
      '<div class="op-track" role="progressbar" aria-label="'+(solo?'词书练习进度':'阶段进度')+'" aria-valuenow="'+ratio+'" aria-valuemin="0" aria-valuemax="100"><i style="width:'+ratio+'%"></i></div>'+
      '<div class="op-scene">'+landscape()+'<div class="op-now">'+note+'</div><h1>'+e(display)+'</h1><p>'+e(label)+'</p></div></section>'+
      W.switcher(solo)+'<button type="button" class="op-main" data-act="opStudy" data-kind="'+(node?node.kind:gate&&!solo?'check':'clear')+'" data-unit="'+e(unit?unit.id:'')+'"><span>'+cta+'</span><b aria-hidden="true">→</b></button>'+
      (Y.Checkin&&Y.Checkin.strip?Y.Checkin.strip():'')+'</div>';
  }
  Y.action('opStudy',function(){if(launch){var start=launch;launch=null;start();}});
  function explore(){return '<div class="op">'+(pinned().length?'<div class="op-pins">'+pinned().map(function(t){return link(t[0],t[1]);}).join('')+'</div>':'')+Y.Journey.map()+link('/atlas','言の庭 · 图解语法与词典')+'<h3 class="jp-heading">自由练习</h3><p>点星标，把常用工具置顶。</p><div class="op-grid">'+tools.map(function(t,i){var on=pinned().indexOf(t)>=0;return '<div class="op-tool">'+link(t[0],'<span>'+t[1]+'<small>'+t[2]+'</small></span>','op-tool-link')+'<button class="op-star" aria-label="固定'+t[1]+'" aria-pressed="'+on+'" data-act="opPin" data-v="'+i+'">'+(on?'★':'☆')+'</button></div>';}).join('')+'</div></div>';}
  Y.route('/explore',explore);
  Y.action('opPin',function(el){var scroll=document.getElementById('view'), y=scroll.scrollTop;C.pin(tools[+el.getAttribute('data-v')][0]);Y.render();scroll.scrollTop=y;});
  Y.route('/growth',function(){
    var scores=C.summary(),keys=Object.keys(scores).filter(function(k){return scores[k].n>0;});
    var stats=keys.map(function(k){
      var v=scores[k],pct=Math.round(v.right/v.n*100);
      return '<section class="op-stat"><div class="op-strip"><strong>'+C.skills[k]+'</strong><span>'+(k==='recall'?'自评记得 ':'答对 ')+v.right+' / '+v.n+'</span></div><div class="op-track"><i style="width:'+pct+'%"></i></div><small>'+(k==='recall'?(v.weak?v.weak+' 个词上次没想起':'上次回想时都选了记得'):v.weak?v.weak+' 项上次没答对或不确定':'已练过的项目最近一次均答对')+'</small></section>';
    }).join('');
    return '<div class="op">'+Y.Journey.book()+Y.Personal.panel()+Y.Foundation.growth()+'<h3 class="jp-heading">练习足迹</h3>'+
      (stats||'<p>第一次练习后，来这里看看哪些音、词和句子还需要巩固。</p>'+link('/home','去练第一关'))+
      link('/stats','全部学习进度')+link('/me/wrong','错题本')+link('/me/history','作答记录')+'</div>';
  });
  function profile(){
    var p=C.prefs();
    return '<div class="op jp-me">'+title('YAKIQUIZ　/　TRAVEL PASS','我的学习通行证')+planButton(p)+
      '<div class="jp-preferences">'+Y.Pitch.control()+'</div><section class="jp-shelf">'+link('/me/words','单词本')+link('/me/wrong','错题本')+link('/me/history','练习记录')+link('/growth','纪念册')+'</section>'+
      link('/settings','设置 · 存档与更新')+link('/guides','使用引导')+link('/about','关于 YakiQuiz')+'</div>';
  }
  Y.Mission={home:home,profile:profile};
})(window);
