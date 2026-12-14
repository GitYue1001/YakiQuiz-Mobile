/* Short, local word lessons. New items are shown before recall, due ones start at recall. */
(function(g){
  'use strict';
  var Y=g.YQ,W=Y.WordPlan,S=g.YQ_SRS,e=Y.esc,run=null,serial=0;
  var scenes=Object.create(null);
  // Each pair is authored together; a verb frame is never applied to arbitrary dictionary entries.
  function pair(place,note,suffix,zh,rows){
    var variants=rows.map(function(a){return {w:a[0],r:a[1],m:a[2],jp:a[0]+suffix,cn:zh.replace('〇',a[2]),romaji:a[3]};});
    variants.forEach(function(v,i){scenes[W.id(v)]={place:place,note:note,v:v,variants:variants,index:i};});
  }
  pair('聊聊喜欢的动物','把喜欢的东西放在「が」前面。日常聊天里，知道是谁在说时可以省略「我」。','が好きです。','我喜欢〇。',[['猫','ねこ','猫','neko'],['犬','いぬ','狗','inu']]);
  pair('在咖啡店点单','想要什么，就把它放在「をください」前。这里的「を」读作 o。','をください。','请给我〇。',[['水','みず','水','mizu'],['お茶','おちゃ','茶','ocha']]);
  pair('向路人问路','「は」在这里读 wa。「どこですか」用来礼貌地询问地点。','はどこですか。','〇在哪里？',[['駅','えき','车站','eki'],['学校','がっこう','学校','gakkō']]);
  pair('计划怎么出发','「で」跟在交通工具后，表示用什么方式去。','で行きます。','我坐〇去。',[['電車','でんしゃ','电车','densha'],['バス','バス','公交车','basu']]);
  pair('午餐时间','「を」标出吃的东西。「食べます」是礼貌的说法。','を食べます。','我吃〇。',[['パン','パン','面包','pan'],['魚','さかな','鱼','sakana']]);
  pair('周末看什么','看电影、看照片，都可以用「見ます」。','を見ます。','我看〇。',[['映画','えいが','电影','eiga'],['写真','しゃしん','照片','shashin']]);
  pair('看天气预报','「です」用来礼貌地说明情况。这里用天气名词作答。','です。','是〇天。',[['雨','あめ','雨','ame'],['雪','ゆき','雪','yuki']]);
  pair('第一次见面','说自己的身份用「です」。介绍自己的职业通常说「教師」，不自称「先生」。','です。','我是〇。',[['学生','がくせい','学生','gakusei'],['会社員','かいしゃいん','公司职员','kaishain']]);
  pair('选一个颜色','「がいいです」在做选择时，能表达“我想要这个”。','がいいです。','我想要〇。',[['赤','あか','红色','aka'],['青','あお','蓝色','ao']]);
  pair('谈谈兴趣','「が好きです」也能用来聊兴趣。试试把喜爱的事物换进去。','が好きです。','我喜欢〇。',[['音楽','おんがく','音乐','ongaku'],['旅行','りょこう','旅行','ryokō']]);
  function context(w){
    var s=scenes[W.id(w)],a=W.example(w);
    if(s)return s;
    return {place:w.p||'词语用法',note:a&&a.warning||'',v:{m:w.m,jp:a?a.example:w.ex,cn:a?a.exampleZh:''}};
  }
  function start(stage,unit,solo,resume){
    var group=W.pick(stage,unit,solo);
    if(!group.items.length){
      var part=!solo&&Y.Foundation.suggest(stage,unit);
      if(part)Y.Foundation.lesson(part,resume);
      else if(resume)resume();
      else {Y.toast('暂无可练的单词，试试其他词书');Y.go('/home');}
      return;
    }
    var steps=[],scene=null;
    // Keep new material in pairs to avoid holding a long list in working memory.
    for(var i=0;i<group.items.length;i+=2){
      var chunk=group.items.slice(i,i+2);
      chunk.forEach(function(it){
        it.ctx=context(it.word);
        if(!it.review)steps.push({kind:'teach',it:it});
        if(!scene&&it.ctx.variants)scene=it.ctx;
      });
      chunk.forEach(function(it){steps.push({kind:'recall',it:it});});
    }
    run={steps:steps,at:0,stage:stage,unit:unit,solo:solo,resume:resume,items:group.items,book:group.book,
      scene:solo?null:scene,variant:null,correct:0,misses:[],graded:0,token:++serial};
    if(Y.current().name==='/guided')Y.render();else Y.go('/guided');
  }
  function action(text,cmd,cls){
    return '<button type="button" class="'+(cls||'op-main')+'" data-act="gwStep" data-v="'+run.token+':'+cmd+'">'+text+'</button>';
  }
  function voice(jp,reading){
    if(Y.Coach.quiet())return reading?'<small>已静音</small>':'';
    return '<button type="button" class="gw-play" data-act="speak" data-ja="1" data-text="'+e(jp)+'" data-reading="'+e(reading||'')+'" aria-label="朗读'+e(jp)+'">▶ 听</button>';
  }
  function example(v){
    if(!v.jp)return '';
    return '<section class="gw-example"><div class="op-strip"><strong lang="ja">'+Y.Knowledge.ruby(v.jp)+'</strong>'+voice(v.jp)+'</div>'+(v.cn?'<p>'+e(v.cn)+'</p>':'')+'</section>';
  }
  function ink(w){
    if(w.w!=='猫'&&w.w!=='犬')return '';
    var cat=w.w==='猫';
    return '<svg class="gw-ink" aria-hidden="true" viewBox="0 0 128 112" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><circle cx="64" cy="57" r="47" fill="currentColor" opacity=".08" stroke="none"/>'+
      (cat?'<path d="M21 53L24 13L49 32Q64 28 79 32L104 13L107 53C127 119 1 119 21 53ZM6 60L32 64M8 74L32 71M122 60L96 64M120 74L96 71"/>':'<path d="M27 55Q37 18 64 23Q91 18 101 55L104 77C99 111 29 111 24 77ZM43 28Q17 7 6 56Q2 91 27 55M85 28Q111 7 122 56Q126 91 101 55M56 83Q64 109 72 83"/>')+
      '<path d="M45 55V60M83 55V60M60 69H68L64 73ZM64 74Q59 87 50 79M64 74Q69 87 78 79"/></svg>';
  }
  function card(it,show){
    var w=it.word,v=it.ctx.v,record=Y.Coach.evidence(W.id(w),'recall');
    var fade=!show&&it.review&&record&&record.run>=2&&w.w!==w.r;
    var reading='<div class="gw-reading">'+e(w.r)+' '+Y.Pitch.badge(w.w,w.r)+(v.romaji&&run.stage==='S0'&&(show||!record||!record.run)?'　'+e(v.romaji):'')+'</div>'; 
    return '<div class="gw-word"><div class="op-strip"><small>'+e(w.lv||w.l)+'　/　'+e(show?it.ctx.place:'回想词义')+'</small>'+voice(w.w,w.r)+'</div>'+
      (show?ink(w):'')+'<h2 lang="ja">'+e(w.w)+'</h2>'+(fade?'<details class="fd-hint"><summary>查看读音</summary>'+reading+'</details>':reading)+
      (show?'<strong class="gw-meaning">'+e(v.m)+'</strong>':'')+'</div>';
  }
  function meaning(it){
    var v=it.ctx.v;
    return example(v)+(it.ctx.note?'<p class="gw-note">'+e(it.ctx.note)+'</p>':'');
  }
  function sceneView(){
    var s=run.scene,v=s.variants[run.variant===null?s.index:run.variant];
    return '<div class="op-label">把词用起来　/　'+e(s.place)+'</div><h2>换个词，说一句</h2>'+example(v)+
      '<p class="gw-note">'+e(s.note)+'</p><div class="gw-picks">'+s.variants.map(function(x,i){
        return action(Y.rubyWord(x.w,x.r)+' · '+e(x.m),'variant'+i,'gw-pick'+(x===v?' chosen':''));
      }).join('')+'</div><p>点上面的词换一句，再听听完整的说法。</p>'+action('看本组回顾　→','finish');
  }
  function summary(){
    var r=run,html='<div class="op-label">'+(r.solo?W.books[r.book]:'本组回顾')+'</div><h2>练习了 '+r.graded+' 个词</h2>'+
      '<p>首次回想记得 '+r.correct+' 个'+(r.misses.length?'，另外 '+r.misses.length+' 个会提前复习。':'。下次到期时再试试。')+'</p>';
    if(r.scene)html+=example(r.scene.variants[r.variant===null?r.scene.index:r.variant]);
    html+='<div class="gw-list">'+r.items.map(function(it){return '<div><b>'+Y.rubyWord(it.word.w,it.word.r)+'</b><span>'+e(it.ctx.v.m)+'</span><small>'+(it.ok?'记得':'再巩固')+'</small></div>';}).join('')+'</div>';
    if(!r.solo){
      var part=Y.Foundation.suggest(r.stage,r.unit);
      return html+action(part?'用一用 · '+e(part.title)+'　→':'继续主线　→','course');
    }
    return html+(W.pick(r.stage,r.unit,true).items.length?action('再背一组　→','again'):'<p>本词书暂无到期或待学词。</p>')+action('今天先到这里','exit','op-line');
  }
  function render(){
    if(!run)return '<div class="op"><button class="op-line" data-act="goto" data-to="/home">返回首页，继续学习 →</button></div>';
    var r=run,t=r.steps[r.at],it=t&&t.it;
    var html='<div class="op gw"><div class="op-strip"><button type="button" data-act="goto" data-to="/home">← 学习</button><small>'+(r.solo?W.books[r.book]:'综合学习')+'　'+r.graded+' / '+r.items.length+' 词</small></div>'+
      '<div class="op-track"><i style="width:'+Math.round(100*r.graded/r.items.length)+'%"></i></div>';
    if(!t)html+=r.scene&&!r.finished?sceneView():summary();
    else if(t.kind==='teach')html+='<div class="op-label">先认识　/　'+(r.items.indexOf(it)+1)+' · '+r.items.length+'</div>'+card(it,true)+meaning(it)+action(r.steps[r.at+1].kind==='teach'?'看看下一个词　→':'试着回想　→','next');
    else {
      html+='<div class="op-label">'+(t.retry?'再试一次':it.review?'到期复习':'遮住答案，想一想')+'</div>'+card(it,!!t.revealed);
      if(!t.revealed)html+='<p class="gw-note">这个词是什么意思？先在心里说一遍。</p>'+action('看看答案','show');
      else html+=meaning(it)+'<p class="gw-note">揭晓之前，想起词义了吗？</p><div class="gw-picks">'+action('没想起','miss','gw-pick')+action('想起来了','ok','gw-pick chosen')+'</div>';
    }
    if(!r.solo&&t)html+=action('这次直接去主线','course','gw-skip');
    return html+'</div>';
  }
  Y.action('gwStep',function(el){
    var parts=el.getAttribute('data-v').split(':'),r=run;
    if(!r||+parts[0]!==r.token)return;
    var cmd=parts[1],t=r.steps[r.at];
    if(cmd==='course'&&!r.solo){
      var next=r.resume,part=!t&&Y.Foundation.suggest(r.stage,r.unit);
      run=null;Y.stopSpeak();
      if(part)Y.Foundation.lesson(part,next);else next();
      return;
    }
    if(!t){
      if(cmd==='exit'){run=null;Y.go('/home');return;}
      if(cmd==='again'&&r.solo){start(r.stage,r.unit,true,null);return;}
      if(cmd==='finish')r.finished=true;
      else if(/^variant[01]$/.test(cmd)&&r.scene)r.variant=+cmd.slice(-1);
      else return;
    }else if(t.kind==='teach'&&cmd==='next')r.at++;
    else if(t.kind==='recall'&&cmd==='show'&&!t.revealed)t.revealed=true;
    else if(t.revealed&&(cmd==='miss'||cmd==='ok')){
      var it=t.it,ok=cmd==='ok',w=it.word;
      if(!t.retry){
        it.ok=ok;r.graded++;
        if(!r.solo&&r.graded===r.items.length){
          var words=Y.state.words;
          words.mixedGroups=(Number.isSafeInteger(words.mixedGroups)?words.mixedGroups:0)+1;
        }
        if(ok)r.correct++;else {
          r.misses.push(w);
          r.steps.push({kind:'recall',it:it,retry:true});
        }
        S.rate(W.id(w),ok?3:1,w);Y.Coach.word(w,'recall',ok);
        // Count the day and streak, not an objectively scored answer.
        Y.recordStudy(0,0);
        var stored=S.flush();if(!Y.save(true)||stored===false)Y.toast('空间不足，练习进度可能无法保留');
      }
      r.at++;
    }else return;
    r.token=++serial;Y.render();
  });
  Y.route('/guided',render);
  Y.Guided={start:start,featured:function(){return Object.keys(scenes);},clear:function(){run=null;}};
})(window);
