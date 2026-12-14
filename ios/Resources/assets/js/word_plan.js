/* One vocabulary identity and one due date, regardless of the study entrance. */
(function(g){
  'use strict';
  var Y=g.YQ,S=g.YQ_SRS,C=Y.Coach,e=Y.esc;
  var books={N5:'N5 入门',N4:'N4 初级',N3:'N3 中级',N2:'N2 进阶',N1:'N1 高阶',plan:'我的记忆计划',saved:'我的收藏'};
  var index=Object.create(null), levels=Object.create(null), examples=Object.create(null);
  function id(w){return S.vocabKey(w.w,w.r);}
  function validBook(k){return Object.prototype.hasOwnProperty.call(books,k);}
  function selected(stage){var b=Y.state.settings.wordBook;return validBook(b)?b:level(stage);}
  function level(stage){return /^N[1-5]$/.test(stage)?stage:'N5';}
  function focused(){return Y.state.settings.studyMode==='words';}
  function save(){if(!Y.save(true))Y.toast('空间不足，本次更改暂时只在当前会话生效');}
  (g.YQ_VOCAB||[]).forEach(function(w){
    if(!w.w||!w.r||!w.m||index[id(w)])return;
    index[id(w)]=w;(levels[w.lv]||(levels[w.lv]=[])).push(w);
  });
  // Only match exact spellings AND readings. Never overwrite the dictionary with a homograph.
  (g.YQ_ATLAS&&g.YQ_ATLAS.words||[]).forEach(function(a){
    if(!a.term||!a.reading||!a.zh)return;
    var w={w:a.term,r:a.reading,m:a.zh,lv:a.level,ex:a.example||''},k=id(w);
    if(!index[k])index[k]=w;
    if(index[k].lv===a.level&&a.example&&a.exampleZh){
      examples[k]=Object.prototype.hasOwnProperty.call(examples,k)?null:a;
    }
  });
  function planIds(){return Array.isArray(Y.state.words.plan)?Y.state.words.plan:[];}
  function members(book){
    if(levels[book])return levels[book];
    var seen=Object.create(null),list=[];
    var keys=book==='plan'?planIds():book==='saved'?Y.state.words.saved.filter(Boolean).map(id):[];
    keys.forEach(function(k){if(index[k]&&!seen[k]){seen[k]=true;list.push(index[k]);}});
    return list;
  }
  function status(w,now){
    var c=S.getCard(id(w));
    if(c&&c.reps)return c.due<=now?'due':'learning';
    if(c)return 'pending';
    var known=Y.state.words.known||{};
    return known[w.w+'|'+w.r]||known[w.w]?'marked':'fresh';
  }
  function collect(book,now){
    var group={due:[],pending:[],fresh:[],marked:[],learning:[],total:0};
    members(book).forEach(function(w){group[status(w,now)].push(w);group.total++;});
    group.due.sort(function(a,b){return S.getCard(id(a)).due-S.getCard(id(b)).due;});
    return group;
  }
  function summary(book){
    var t=collect(book,Date.now());
    var mastered=t.learning.filter(function(w){var c=S.getCard(id(w));return c.state==='review'&&c.s>=21;}).length;
    return {total:t.total,practiced:t.due.length+t.learning.length,mastered:mastered,due:t.due.length,pending:t.pending.length+t.fresh.length,marked:t.marked.length};
  }
  function pick(stage,unit,solo){
    var book=solo?selected(stage):level(stage), now=Date.now(), pool=collect(book,now);
    var count=solo?({5:3,10:5,20:7,30:9}[C.prefs().minutes]||5):2;
    // An atlas-only entry with the same level label is not part of the graded book.
    function inBook(w){return w&&w.lv===book&&levels[book]&&levels[book].indexOf(w)>=0;}
    var topic=solo||stage==='S0'?[]:(unit&&unit.words||[]).map(function(w){return index[id(w)];}).filter(inBook);
    var priority=members('plan').filter(inBook);
    var featured=Y.Guided.featured().map(function(k){return index[k];}).filter(inBook);
    var items=[],seen=Object.create(null), overdue=pool.due;
    // Keep earlier books in circulation without injecting them into a chosen word book.
    if(!solo&&book!=='N5'){
      overdue=Object.keys(levels).filter(function(k){return k>=book;}).reduce(function(list,k){
        return list.concat(k===book?pool.due:levels[k].filter(function(w){return status(w,now)==='due';}));
      },[]).sort(function(a,b){return S.getCard(id(a)).due-S.getCard(id(b)).due;});
    }
    function take(list,n,accept){
      for(var i=0;i<list.length&&items.length<count&&n>0;i++){
        var w=list[i],k=id(w),s=status(w,now);
        if(seen[k]||!accept(s))continue;
        seen[k]=true;items.push({word:w,review:s==='due'});n--;
      }
    }
    function fresh(s){return s==='pending'||s==='fresh';}
    function due(s){return s==='due';}
    // Under pressure reserve a new word every few groups instead of every time.
    // Advance the cycle only when a group is actually graded, never on preview.
    var cycle=Y.state.words.mixedGroups||0;
    var interval=solo?1:overdue.length>=18?6:overdue.length>=6?3:1;
    var newSlot=solo||cycle%interval===0;
    take(overdue,newSlot?count-1:count,due);
    var carry=!solo&&book!=='N5'&&Y.Foundation&&!Y.Foundation.needsCheck('N5');
    if(carry&&Math.floor(cycle/interval)%3===0)take(levels.N5,1,fresh);
    take(priority,count,fresh);
    take(pool.pending,count,fresh);
    take(topic,1,fresh);
    if(levels[book])take(featured,count,fresh);
    take(pool.fresh,count,fresh);
    // A manual 'known' flag is not a successful recall. Verify it after unseen entries.
    take(pool.marked,count,function(s){return s==='marked';});
    if(carry)take(levels.N5,count,fresh);
    take(overdue,count,due);
    return {book:book,items:items};
  }
  function switcher(solo){
    return '<div class="wp-switch" role="group" aria-label="学习模式">'+['综合学习','专注背词'].map(function(t,i){
      return '<button type="button" data-act="wpMode" data-v="'+(i?'words':'mixed')+'" aria-pressed="'+(!!i===solo)+'">'+t+'</button>';
    }).join('')+'</div>';
  }
  function planButton(word,reading){
    var k=S.vocabKey(word,reading);if(!index[k])return '';
    var on=planIds().indexOf(k)>=0;
    return '<button type="button" class="btn ghost wide mt8 wp-plan" data-act="wpPlan" data-v="'+e(k)+'" aria-pressed="'+on+'">'+(on?'已加入记忆计划 · 移出':'＋ 加入记忆计划')+'</button>';
  }
  function refreshButton(el){
    var now=planIds().indexOf(el.getAttribute('data-v'))>=0;
    el.setAttribute('aria-pressed',String(now));el.textContent=now?'已加入记忆计划 · 移出':'＋ 加入记忆计划';
  }
  Y.action('wpPlan',function(el){
    var k=el.getAttribute('data-v'),w=index[k];if(!w)return;
    var ids=planIds().slice(),i=ids.indexOf(k);
    var created=Y.state.words.planCreated;
    if(!created||typeof created!=='object'||Array.isArray(created))created=Y.state.words.planCreated={};
    if(i<0){
      ids.push(k);if(!S.getCard(k))created[k]=true;
      S.ensureEnrolled(k,w);
    }
    else {
      ids.splice(i,1);var c=S.getCard(k);
      if(c&&!c.reps&&created[k]===true)S.removeCard(k);
      delete created[k];
    }
    Y.state.words.plan=ids;
    var now=i<0;refreshButton(el);
    var stored=S.flush();
    if(!Y.save(true)||stored===false)Y.toast('空间不足，计划可能无法保留');
    else Y.toast(now?'已加入「专注背词 → 我的记忆计划」':'已移出计划，已练记录保留');
  });
  Y.action('wpMode',function(el){
    Y.state.settings.studyMode=el.getAttribute('data-v')==='words'?'words':'mixed';save();Y.render();
  });
  Y.action('wpBooks',function(el){openBooks(el.getAttribute('data-v'));});
  function openBooks(stage){
    var chosen=selected(stage);
    var html=Object.keys(books).map(function(b){
      var info=summary(b);
      return '<button type="button" class="op-line" data-act="wpBook" data-v="'+b+'" aria-pressed="'+(b===chosen)+'"><strong>'+(b===chosen?'✓ ':'')+books[b]+'</strong><small>练过 '+info.practiced+' / '+info.total+' · 掌握 '+info.mastered+'</small></button>';
    }).join('');
    Y.sheet('<div class="op wp-books"><div class="op-strip"><h2>选择词书</h2><button type="button" data-act="closeSheet" aria-label="关闭词书选择">关闭 ×</button></div><p>只改变背词范围，不影响主线等级。不同词书里的同一个词共用复习进度。</p>'+html+'<p>查词时点「加入记忆计划」，就能在这里集中练习。</p></div>');
  }
  Y.action('wpBook',function(el){
    var b=el.getAttribute('data-v');if(!validBook(b))return;
    Y.state.settings.wordBook=b;save();Y.closeSheet();Y.render();
  });
  Y.WordPlan={refreshButton:refreshButton,openBooks:openBooks,id:id,selected:selected,focused:focused,books:books,members:members,summary:summary,pick:pick,switcher:switcher,planButton:planButton,
    example:function(w){return examples[id(w)];}};
})(window);
