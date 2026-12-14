/* Curated links into the offline V4 book. Chapter proximity alone never promotes a question. */
(function(g){
  'use strict';
  var Y=g.YQ,D=g.YQ_ATLAS,C=Y.Coach,e=Y.esc;
  if(!D||!['art','words','grammar','chapters','quiz'].every(function(k){return Array.isArray(D[k]);})){Y.route('/atlas',function(){return '<div class="op">未找到本地图解包。主线仍可正常使用。</div>';});return;}
  var tabs={art:'联想图',grammar:'语法',words:'单词',chapters:'章节',quiz:'练习'};
  var tab='art',filter='',term='',page=0,task=null,serial=0,context=null;
  var links={l06:[40],l04:[97,165],l09:[44,25,124],l08:[56,57],l10:[31,51,52,53,129],l11:[96,158],l14:[54],l15:[62,63,138],l16:[21,33,134],l17:[24,58,130,135],l18:[64],l19:[34,67],l22:[89],l24:[60,137],l27:[102,143],l28:[71]};
  // A source card can cover several tenses or particles. Only these focuses are taught.
  var taught={
    l06:/以名词说明身份或性质/, l04:/时刻|钟表|钟点|物品与量词/, l09:/场所|存在|地点|移动达到的终点|移动的朝向|动作或传递的来处/,
    l08:/形容词/, l10:/て形|行って|礼貌|音便和浊音で/, l11:/请求/, l14:/意向形|可能形/,
    l15:/（たら）|（と）|（なら）|（ば）|假定形＋ば/, l16:/受惠|もらう|あげる|くれる|くださる|いただく|受领/,
    l17:/被动|使役/, l18:/（のに）|预期落空|已发生的让步/, l19:/样态|そうだ|ようだ|みたいだ|らしい|观察迹象/,
    l22:/定语|限定人物/, l24:/对内对外|对外敬重|对外描述己方|ご～ください/, l27:/をもって|べからず|正式终界/, l28:/余儀なくされる/
  };
  var byQuestion=Object.create(null),byLesson={},wordIndex=Object.create(null),grammarIndex=Object.create(null),questionLinks=Object.create(null);
  function norm(x){return String(x||'').replace(/[〜～~\s]/g,'');}
  function add(map,key,val){var a=map[key]||(map[key]=[]);if(a.indexOf(val)<0)a.push(val);}
  function keyOf(i){return 's:atlas4:'+D.quiz[i].id;}
  D.words.forEach(function(w,i){add(wordIndex,w.term+'|'+w.reading,i);});
  D.grammar.forEach(function(w,i){[w.term,w.form,w.label].forEach(function(v){if(norm(v).length>=2)add(grammarIndex,w.level+':'+norm(v),i);});});
  D.quiz.forEach(function(q,i){byQuestion[keyOf(i)]=i;});
  var groups=Object.create(null);
  D.quiz.forEach(function(q,i){if(q.kind!=='pitch' && Number.isInteger(q.card) && q.card>=0)add(groups,[q.lv,q.ch,q.card].join(':'),i);});
  function related(a){return groups[[a.lv,a.ch,a.card].join(':')]||[];}
  Object.keys(Y.Knowledge.lessons).forEach(function(uid){
    var l=Y.Knowledge.lessons[uid].lesson;
    var row=byLesson[uid]={art:[],grammar:[],words:[]};
    (links[uid]||[]).forEach(function(id){
      var i=D.art.findIndex(function(a){return +a.id===id&&a.lv===l.lv;});if(i<0)return;
      row.art.push(i);related(D.art[i]).forEach(function(q){
        if(taught[uid]&&taught[uid].test(D.quiz[q].focus||''))add(questionLinks,keyOf(q),uid);
      });
    });
    (l.grammarPoints||[]).forEach(function(topic){topic.split('・').forEach(function(t){
      var ids=grammarIndex[l.lv+':'+norm(t)]||[];if(ids.length===1)add(row,'grammar',ids[0]);
    });});
    Y.Knowledge.lessons[uid].words.forEach(function(w){(wordIndex[w.w+'|'+w.r]||[]).forEach(function(i){if(D.words[i].level===l.lv)add(row,'words',i);});});
  });
  function grammar(g){
    var ids=grammarIndex[g.l+':'+norm(g.p)]||[];
    return ids.length===1?button('言の庭 · 查同级语法与例句 →','atOpen','grammar:'+ids[0],'btn ghost wide mt12'):'';
  }
  function dictionary(w){
    var ids=(wordIndex[w.w+'|'+w.r]||[]).filter(function(i){return D.words[i].level===(w.lv||w.l);});
    return ids.length===1?button('言の庭 · 看同级例句与练习 →','atOpen','words:'+ids[0],'btn ghost wide mt12'):'';
  }
  function sharedWord(i){
    var w=D.words[i];
    if(!w||Y.Progress.getCurrentStage().stage!==w.level)return null;
    return Object.keys(byLesson).some(function(uid){return byLesson[uid].words.indexOf(i)>=0&&Y.Progress.isLessonDone(uid);}) ? g.YQ_SRS.vocabKey(w.term,w.reading):null;
  }
  function due(stage,at){
    var out=[];
    Object.keys(questionLinks).forEach(function(k){var v=C.evidence(k,'use'),i=byQuestion[k],q=D.quiz[i];
      if(!v||v.due>at||q.lv!==stage||!questionLinks[k].some(Y.Progress.isLessonDone))return;
      out.push({id:k,atlas:'quiz:'+i,skill:'use',title:q.focus||q.tag,related:true,weak:!v.run,due:v.due});
    });return out;
  }
  function button(label,action,val,cls){return '<button type="button" class="'+(cls||'op-line')+'" data-act="'+action+'" data-v="'+e(String(val))+'">'+label+'</button>';}
  function level(v){return v.lv||v.level||'未分级';}
  function name(v){return v.term||v.title||v.focus||v.tag||v.prompt;}
  function image(id){return 'atlas/'+id+'.webp';}
  function speak(t,reading){return !t?'':Y.speechButton('mini-speak','朗读日语',t,{isJa:true,reading:reading||''});}
  function example(jp,zh){return jp?'<div class="at-example"><div lang="ja">'+Y.Knowledge.ruby(jp)+' '+speak(jp)+'</div>'+(zh?'<p>'+e(zh)+'</p>':'')+'</div>':'';}
  function status(i){
    if(D.quiz[i].kind==='pitch')return '仅供查阅';
    var v=C.evidence(keyOf(i),'use');
    return !v?'未做':!v.run?'待巩固':v.due<=Date.now()?'到期复习':'已答对';
  }
  function row(k,i){
    var v=D[k][i],quiz=k==='quiz';
    return button((k==='art'?'<img loading="lazy" src="'+image(v.id)+'" alt="">':'')+
      '<span><small>'+e(level(v))+' · '+(quiz?e(v.id):e(v.reading||v.category||''))+'</small><b>'+e(name(v))+'</b>'+
      (quiz?'<small data-at-status="'+i+'">'+status(i)+'</small>':'<small>'+e(String(v.zh||v.lead||(k==='art'?v.title:'')).slice(0,46))+'</small>')+
      '</span><b>›</b>','atOpen',k+':'+i,'op-line at-row');
  }
  function groupStats(ids){
    var wrong=[],done=0;
    ids.forEach(function(i){var v=C.evidence(keyOf(i),'use');if(v){done++;if(!v.run)wrong.push(i);}});
    return {wrong:wrong,done:done,label:'已练 '+done+'/'+ids.length+' · 最近答对 '+(done-wrong.length)+' 题'};
  }
  function groupPanel(ids){
    var stats=groupStats(ids);
    return '<b>'+stats.label+'</b>'+(stats.wrong.length?button('重练错题 '+stats.wrong.length,'atRetry','','op-small'):'');
  }
  function quizList(ids){
    var items=ids.filter(function(i){return D.quiz[i].kind!=='pitch';});
    return (items.length?'<div class="op-strip at-group">'+groupPanel(items)+'</div>':'')+ids.map(function(i){return row('quiz',i);}).join('');
  }
  function lesson(uid){var x=byLesson[uid];if(!x||!x.art.length&&!x.grammar.length&&!x.words.length)return '';
    return '<section class="op at-related"><b>言の庭 · 同级拓展</b>'+x.art.map(function(i){return row('art',i);}).join('')+x.grammar.map(function(i){return row('grammar',i);}).join('')+(x.words.length?'<details><summary>本课词典 · '+x.words.length+' 词</summary>'+x.words.map(function(i){return row('words',i);}).join('')+'</details>':'')+'</section>';
  }
  function list(){var ids=[],search=term.trim().toLowerCase();
    D[tab].forEach(function(v,i){if(filter==='review'){
      var rec=tab==='words'?C.evidence('s:atlasWord:'+i,'meaning'):C.evidence(keyOf(i),'use');
      if(tab==='words'){
        var main=C.evidence(g.YQ_SRS.vocabKey(v.term,v.reading),'meaning');
        if(main&&(!rec||main.last>=rec.last)&&sharedWord(i))rec=main;
      }
      if(!rec||rec.run&&rec.due>Date.now())return;
    }else if(filter&&level(v)!==filter)return;
    if(!search||[name(v),v.id,v.reading,v.title,v.zh,v.example,v.prompt,v.passage,v.form,v.category,v.ch?'第'+v.ch+'章':''].join(' ').toLowerCase().indexOf(search)>=0)ids.push(i);});
    page=Math.min(page,Math.max(0,Math.ceil(ids.length/20)-1));
    var start=page*20;
    return '<p>'+ids.length+' 条 · '+(ids.length?'第 '+(page+1)+' / '+Math.ceil(ids.length/20)+' 页':'换个关键词或级别试试')+'</p>'+ids.slice(start,start+20).map(function(i){return row(tab,i);}).join('')+'<div class="op-strip">'+(page?button('← 上页','atPage',page-1,'op-border'):'')+(start+20<ids.length?button('下页 →','atPage',page+1,'op-border'):'')+'</div>';
  }
  function listenGuide(){
    var examples=[['は','ha'],['わ','wa'],['私は','watashi wa'],['私は学生です。','watashi wa gakusei desu']];
    return '<details class="at-listen"><summary>听一听 · は 和 わ 有什么不同？</summary><p>单独的「は」读 ha，在「私は」里作助词，读 wa。点下面的日语对比。'+(C.quiet()?'当前为静音，先在学习页开启声音。':'')+'</p><div class="op-options">'+examples.map(function(pair,i){return '<button type="button" data-act="speak" data-ja="1" '+(i<2?'data-kana="1" ':'')+'data-text="'+pair[0]+'"><b lang="ja">'+pair[0]+'</b><small>'+pair[1]+'</small></button>';}).join('')+'</div></details>';
  }
  Y.route('/atlas',function(){return '<div class="op atlas"><button class="op-small" data-act="back" data-fallback="/explore">← 返回</button><h2>言の庭 <small>离线学习室</small></h2><p>V4 预览版 · nangongyuyou　｜　自主拓展，不计主线通关</p>'+listenGuide()+'<div class="op-options">'+Object.keys(tabs).map(function(k){return '<button data-act="atTab" data-v="'+k+'" aria-pressed="'+(tab===k)+'">'+tabs[k]+'</button>';}).join('')+'</div><div class="at-search"><input id="atQuery" type="search" value="'+e(term)+'" placeholder="查日语、中文或题号" aria-label="搜索言の庭"><select id="atLv" aria-label="级别">'+['','N5','N4','N3','N2','N1','专题','未分级'].concat(tab==='quiz'||tab==='words'?['review']:[]).map(function(l){return '<option value="'+l+'" '+(l===filter?'selected':'')+'>'+(l==='review'?'错题与到期':l||'全级别')+'</option>';}).join('')+'</select></div><div id="atResults">'+list()+'</div></div>';});
  function refresh(){var box=document.getElementById('atResults');if(box)box.innerHTML=list();}
  document.addEventListener('input',function(ev){if(ev.target.id==='atQuery'){term=ev.target.value;page=0;refresh();}});
  document.addEventListener('change',function(ev){if(ev.target.id==='atLv'){filter=ev.target.value;page=0;refresh();}});
  function val(el){return el.getAttribute('data-v');}
  Y.action('atTab',function(el){tab=val(el);page=0;term='';filter='';Y.render();});
  Y.action('atPage',function(el){page=+val(el);Y.render();});
  function scene(a,f){
    var frames=a.frames||[a],x=frames[f]||a;
    return '<h3>'+e(a.title)+'</h3><div class="at-photo"><img alt="'+e(a.title)+'" src="'+image(x.image||a.id)+'">'+(x.anchors||[]).map(function(b,i){return button(String(i+1),'atHint',i,'at-dot').replace('class="at-dot"','class="at-dot" aria-pressed="false" aria-controls="atHint" style="left:'+Math.min(94,Math.max(6,(b.badgeX||b.x)*100/1024))+'%;top:'+Math.min(91,Math.max(9,(b.badgeY||b.y)*100/683))+'%"');}).join('')+'</div><p id="atHint" role="status" aria-live="polite">'+((x.anchors||[]).length?'点图中数字看提示':'')+'</p>'+
      (frames.length>1?'<div class="op-options">'+frames.map(function(frame,i){return '<button aria-pressed="'+(i===f)+'" data-act="atFrame" data-v="'+i+'">'+e(frame.label||'分镜 '+(i+1))+'</button>';}).join('')+'</div>':'')+
      (x.jp?example(x.jp,x.zh)+'<p>'+e(x.change||'')+'</p>':a.dialogues.map(function(d){return example(d.jp,d.zh);}).join(''))+
      '<p>'+e((a.explain||[]).join(' '))+'</p><h3>易错点</h3><p>'+e(a.trap)+'</p>'+quizList(related(a).slice(0,4));
  }
  // Push only on a real drill-down. Redrawing a question or switching frames stays on the same level.
  function enter(el){
    var child=!!(el&&el.closest&&el.closest('#sheet'));
    var parent=child?context:null;
    return {child:child,chapter:parent&&parent.k==='chapters'?parent.i:null,restore:child?function(box){
      Y.stopSpeak();task=null;context=parent;
      box.querySelectorAll('[data-at-status]').forEach(function(node){node.textContent=status(+node.getAttribute('data-at-status'));});
      var panel=box.querySelector('.at-group');
      if(panel&&parent&&parent.ids)panel.innerHTML=groupPanel(parent.ids);
      if(Y.WordPlan)box.querySelectorAll('[data-act="wpPlan"]').forEach(Y.WordPlan.refreshButton);
    }:null};
  }
  function sheet(html){
    var restore=context.restore;context.restore=null;
    Y.sheet('<section class="op atlas">'+button(context.child?'← 返回':'关闭 ×','closeSheet','','op-small')+' '+html+'</section>',{
      tall:true,restoreParent:restore,replaceChild:context.child,
      after:function(box){box.scrollTop=0;},onDismiss:function(){
        Y.stopSpeak();task=null;context=null;if(Y.current().name==='/home')Y.render();else refresh();
      }
    });
  }
  function open(key,frame,entry){var pair=key.split(':'),k=pair[0],i=+pair[1],v=D[k]&&D[k][i];if(!v)return;
    Y.stopSpeak();context=Object.assign({k:k,i:i,f:frame||0},entry);task=null;
    if(k==='quiz'){task={q:v,i:i,id:keyOf(i),token:++serial,order:[],done:false};return question();}
    if(k==='art')context.ids=related(v).slice(0,4);
    var html='<small>'+tabs[k]+'　/　'+e(level(v))+'</small><h2>'+e(name(v))+'</h2>';
    if(k==='art')html+=scene(v,context.f);
    else if(k==='chapters'){
      html+='<p>'+e(v.lead)+'</p>'+v.cards.map(function(c){return '<details><summary>'+e(c.title)+'</summary>'+c.points.map(function(p){return '<p>'+e(p)+'</p>';}).join('')+example(c.jp,c.zh)+'</details>';}).join('');
      ['art','grammar','quiz'].forEach(function(kind){
        var ids=[];D[kind].forEach(function(r,j){if((r.ch||r.chapter)===v.id)ids.push(j);});
        if(kind==='quiz')context.ids=ids.filter(function(j){return D.quiz[j].kind!=='pitch';});
        if(ids.length)html+='<details><summary>'+tabs[kind]+' · '+ids.length+'</summary>'+
          (kind==='quiz'?quizList(ids):ids.map(function(j){return row(kind,j);}).join(''))+'</details>';
      });
    }else{
      html+='<p>'+e(v.reading||'')+' '+(k==='words'?Y.Pitch.badge(v.term,v.reading)+speak(v.term,v.reading):'')+'</p><h3>'+e(v.zh||'')+'</h3><p>'+e(v.connection||v.usage||'')+'</p>'+(v.warning?'<p>注意：'+e(v.warning)+'</p>':'')+example(v.example,v.exampleZh);
      if(k==='words'&&Y.WordPlan)html+=Y.WordPlan.planButton(v.term,v.reading);
      if(k==='words'&&v.zh)html+=button('看词辨义 · 练一次','atWord',i,'op-main');
      if(k==='grammar'&&v.chapter){var ci=D.chapters.findIndex(function(c){return c.id===v.chapter;});if(ci>=0)html+=context.chapter===ci?button('← 返回本章图解和练习','closeSheet',''):button('查阅同章图解和练习（自选）','atOpen','chapters:'+ci);}
      D.art.forEach(function(a,j){if(a.lv===v.level&&a.term.split(/[・／]/).indexOf(v.term)>=0)html+=row('art',j);});
    }
    sheet(html+'<p class="at-source">来源：言の庭 V4　'+e(v.source||'')+'</p>');
  }
  Y.action('atOpen',function(el){
    var key=val(el),entry=enter(el);
    if(key.indexOf('quiz:')===0&&entry.child&&context)entry.ids=context.ids;
    open(key,0,entry);
  });
  Y.action('atFrame',function(el){if(context&&context.k==='art')open('art:'+context.i,+val(el),{child:context.child});});
  Y.action('atRetry',function(el){
    if(!context||!context.ids||task)return;
    var ids=groupStats(context.ids).wrong;
    if(ids.length)open('quiz:'+ids[0],0,Object.assign(enter(el),{ids:ids,retry:true}));
  });
  Y.action('atHint',function(el){
    var a=D.art[context.i],x=(a.frames||[a])[context.f],i=+val(el),b=x.anchors[i];
    var hint=document.getElementById('atHint');if(!hint||!b)return;
    el.parentNode.querySelectorAll('.at-dot').forEach(function(dot){dot.setAttribute('aria-pressed',String(dot===el));});
    hint.textContent=(i+1)+' · '+b.label+' — '+b.tip;
  });
  Y.action('atWord',function(el){var w=D.words[+val(el)],opts=[w.zh];Y.shuffle(D.words.filter(function(r){return r.level===w.level&&r.zh&&r.term!==w.term;})).some(function(r){if(opts.indexOf(r.zh)<0)opts.push(r.zh);return opts.length===4;});if(opts.length<2)return Y.toast('没有足够的同级选项');
    Y.stopSpeak();context=enter(el);
    context.k='wordQuiz';
    var options=Y.shuffle(opts);task={word:w,shared:sharedWord(+val(el)),id:'s:atlasWord:'+val(el),token:++serial,done:false,q:{kind:'word',prompt:'选择词义',passage:w.term,options:options,answer:options.indexOf(w.zh),explain:w.reading+' · '+w.zh}};question();});
  function starFrame(t){
    var q=t.q,parts=q.frame.split(/【\s*】/),html=Y.Knowledge.ruby(parts[0]);
    var words=t.order.map(function(i){return q.blocks[i];});
    if(t.done&&!t.ok)words=q.order;
    parts.slice(1).forEach(function(part,i){
      html+='<span class="at-slot">'+(words[i]?Y.Knowledge.ruby(words[i]):'　')+'</span>'+Y.Knowledge.ruby(part);
    });
    var j=0,full=t.done?q.frame.replace(/【\s*】/g,function(){return words[j++];}):'';
    return '<div class="at-example" lang="ja">'+html+(full?' '+speak(full):'')+'</div>';
  }
  function nextId(t){
    var ids=context.ids||[],at=ids.indexOf(t.i);
    if(at<0)return null;
    if(context.retry)return ids[at+1];
    for(var j=1;j<ids.length;j++){
      var i=ids[(at+j)%ids.length],v=C.evidence(keyOf(i),'use');
      if(!v||v.due<=Date.now())return i;
    }
    return null;
  }
  function finish(t){
    var ids=context.ids,group=ids&&ids.indexOf(t.i)>=0,html='',more=false;
    if(group){
      var stats=groupStats(ids),next=nextId(t);
      html+='<p class="at-summary">'+(context.retry?'错题重练':'本组')+' · '+stats.label+'</p>';
      if(next!=null)html+=button('下一题 →','atNext',t.token,'op-main');
      else if(stats.wrong.length)html+=button('重练错题 '+stats.wrong.length,'atNext',t.token+':retry','op-main');
      more=next!=null||stats.wrong.length>0;
    }
    return html+button(group?'完成 · 返回列表':context.child?'完成 · 返回上一页':'完成','closeSheet','',more?'op-line':'op-main');
  }
  Y.action('atNext',function(el){
    var v=val(el).split(':'),t=task;
    if(!t||!t.done||+v[0]!==t.token||!context.ids)return;
    var retry=v[1]==='retry',ids=retry?groupStats(context.ids).wrong:context.ids;
    var i=retry?ids[0]:nextId(t);
    if(i!=null)open('quiz:'+i,0,{ids:ids,retry:retry||context.retry,child:context.child});
  });
  function question(){var t=task,q=t.q;
    var html='<small>言の庭　/　'+e(q.lv||'辨义')+'</small><h3>'+e(q.prompt)+'</h3>'+(q.kind==='star'?starFrame(t):example(q.passage||q.frame,''));
    if(q.kind==='pitch')html+='<p>原题需配套真人录音，此处仅供核对解析，不计分。</p><details><summary>查看答案</summary>'+e(q.options[q.answer])+' · '+e(q.explain)+'</details>';
    else if(t.done)html+='<h3>'+(t.ok?'✓ 答对了':'再看一次')+'</h3><p>答案：'+e(t.correct)+'</p>'+(t.reason?'<p>你的选择：'+e(t.reason)+'</p>':'')+'<p>'+e(q.explain||'')+'</p><p>可复习时间：'+e(new Date(C.evidence(t.id,t.word?'meaning':'use').due).toLocaleString())+(t.shared?' · 已关联主线单词':t.word?' · 单词 → 错题与到期':' · 练习 → 错题与到期')+'</p>'+finish(t);
    else if(q.kind==='spell')html+='<input id="atSpell" lang="ja" placeholder="输入日语" aria-label="输入日语">'+button('检查答案','atAnswer',t.token+':spell','op-main');
    else if(q.kind==='star')html+='<div class="op-options">'+q.blocks.map(function(s,i){return t.order.indexOf(i)>=0?'':button(e(s),'atBlock',i,'at-piece');}).join('')+'</div>'+button('撤回','atUndo','','op-small')+button('检查顺序','atAnswer',t.token+':star','op-main');
    else html+=q.options.map(function(o,i){return button(e(o),'atAnswer',t.token+':'+i);}).join('');
    sheet(html+'<p class="at-source">'+e(q.src||'自主练习，不计通关')+'</p>');
  }
  Y.action('atBlock',function(el){var i=+val(el);if(task&&!task.done&&task.order.indexOf(i)<0){task.order.push(i);question();}});
  Y.action('atUndo',function(){if(task&&!task.done){task.order.pop();question();}});
  Y.action('atAnswer',function(el){var t=task,params=val(el).split(':');if(!t||t.done||t.token!==+params[0]||t.q.kind==='pitch')return;
    var q=t.q;
    if(q.kind==='star'){
      if(t.order.length!==q.blocks.length)return Y.toast('请先排好全部词块');
      var order=t.order.map(function(i){return q.blocks[i];});t.ok=[q.order].concat(q.alternates||[]).some(function(a){return JSON.stringify(a)===JSON.stringify(order);});t.correct=(t.ok?order:q.order).join(' ');
    }else if(q.kind==='spell'){
      var input=document.getElementById('atSpell').value.trim();if(!input)return Y.toast('请先输入答案');t.correct=q.expect;t.ok=[q.expect].concat(q.accept||[]).indexOf(input)>=0;
    }else{t.correct=q.options[q.answer];t.ok=+params[1]===q.answer;if(!t.ok&&q.distractorReasons)t.reason=q.distractorReasons[+params[1]];}
    t.done=true;
    if(t.shared){
      var prior=g.YQ_SRS.getCard(t.shared);
      if(!prior||!prior.last||new Date(prior.last).toDateString()!==new Date().toDateString()){
        g.YQ_SRS.rate(t.shared,t.ok?3:1,{type:'v',w:t.word.term,r:t.word.reading,m:t.word.zh,lv:t.word.level});g.YQ_SRS.flush();
      }
      t.id=t.shared;
    }
    C.record(t.id,t.word?'meaning':'use',t.ok);Y.recordStudy(1,t.ok?1:0);question();
  });
  Y.Atlas={grammar:grammar,dictionary:dictionary,open:open,due:due,lesson:lesson,byLesson:byLesson,words:wordIndex,questions:questionLinks};
})(window);
