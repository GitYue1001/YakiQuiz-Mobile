/* Build supplemental questions for the existing quiz. No overlay or extra navigation. */
(function (global) {
  'use strict';
  var YQ = global.YQ;
  var KEY = 'yq_interleave_v1', DAY = 86400000;
  var stages = ['S0','N5','N4','N3','N2','N1'];
  var romaji, warned = false;
  var db = read();

  function read() {
    var raw;
    try { raw = JSON.parse(global.localStorage.getItem(KEY)); } catch (ignore) {}
    if (!raw || !raw.memory || typeof raw.memory !== 'object' || Array.isArray(raw.memory)) return { memory: {} };
    return raw;
  }
  function persist() {
    try { global.localStorage.setItem(KEY, JSON.stringify(db)); }
    catch (e) {
      if (!warned) YQ.toast('随课回想暂时只能保存在本次学习中');
      warned = true;
    }
  }
  function today(at) {
    var d = new Date(at);
    d.setHours(0,0,0,0);
    var start = d.getTime();
    if (db.day !== start || !db.seen || typeof db.seen !== 'object') {
      db.day = start;
      db.seen = {};
      db.count = 0;
      db.retry = null;
    }
    d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  function kanaReading(ch) {
    if (!romaji) {
      romaji = {};
      ['hira','kata'].forEach(function (type) {
        var table = (global.YQ_KANA || {})[type];
        (table && table.groups || []).forEach(function (g) {
          (g.rows || []).forEach(function (row) {
            (row.cells || []).forEach(function (c) { if (c && c[0] && c[1]) romaji[c[0]] = c[1]; });
          });
        });
      });
    }
    return romaji[ch];
  }
  function lessonById(id) {
    return (global.YQ_LESSONS || []).find(function (l) { return l.i === id; });
  }
  function select(ctx, at, tomorrow) {
    var progress = YQ.Progress, srs = global.YQ_SRS;
    var lesson = lessonById(ctx.lessonId);
    var stage = lesson ? lesson.lv : ctx.stage;
    var rank = stages.indexOf(stage);
    if (rank < 0 || !srs || !progress) return null;
    var profile = progress.getProfile(), enrolled = profile.enrolledLessons || {};
    var retry = db.retry, candidates = [], pool = [];

    var context = String(ctx.text || '') + (lesson ? JSON.stringify(lesson.words || []) : '');
    function consider(item, base, related) {
      var schedule = item.type === '单词' ? base : db.memory[item.id];
      if (!schedule || (base.last && base.last > schedule.last)) schedule = base;
      var again = retry && retry.id === item.id && schedule.last === retry.last;
      pool.push(item);
      if (ctx.excludeIds && ctx.excludeIds.indexOf(item.id)>=0) return;
      if (!again && (db.seen[item.id] || schedule.last >= db.day || schedule.due >= tomorrow)) return;
      var late = Math.max(0, (at - schedule.due) / DAY);
      item.score = (again ? 1000 : 0) + (related ? 5 : 0) + (item.type !== db.prev ? 4 : 0) +
        (schedule.state === 'relearning' || schedule.state === 'learning' ? 3 : 0) + Math.min(10, late);
      if (YQ.Coach) {
        if (!again && YQ.Coach.day().seen[item.id]) return;
        item.score = (again ? 1000 : 0) + YQ.Coach.score(item.id,schedule.due,related,related && item.type==='假名',at) + (item.type!==db.prev?5:0);
      }
      if (YQ.Knowledge && YQ.Knowledge.weak(item.id)) item.score += 12;
      item.again = !!again;
      item.schedule = schedule;
      candidates.push(item);
    }
    var stats = YQ.KanaDrills && YQ.KanaDrills.getStats();
    var items = stats && stats.items || {};
    Object.keys(items).forEach(function (ch) {
      var it = items[ch];
      if (!it.lastTs || !kanaReading(ch) || ch === ctx.exclude) return;
      consider({ id: 'k:' + ch, type: '假名', source: '五十音', question: ch,
        ask: '试着读出这个音，再用手指写一遍。', answer: kanaReading(ch), speech: ch,
        hint: '听一遍，再不看答案跟读。' }, { last: it.lastTs, due: it.dueTs || it.lastTs }, context.indexOf(ch) >= 0);
    });
    var fromLesson = Object.create(null);
    (global.YQ_LESSONS || []).forEach(function (l) {
      var level = stages.indexOf(l.lv);
      if (level < 0 || level > rank || !progress.isLessonDone(l.i)) return;
      (l.words || []).forEach(function (v) {
        var key = srs.vocabKey(v.w || v[0], v.r || v[1]);
        fromLesson[key] = l;
      });
      if (!level || l === lesson) return;
      (l.sec || []).forEach(function (section, index) {
        var ex = (section.ex || []).find(function (line) { return line && line[0] && line[2]; });
        if (!ex) return;
        var stamp = Number(enrolled[l.i]) || 1;
        consider({ id: 's:' + l.i + ':' + index, type: '句型', source: l.unitCode || l.lv,
          question: ex[2], ask: '试着用日语说这句话，不必逐字相同。', answer: ex[0], reading: ex[1],
          speech: ex[0], hint: section.h || l.t }, { last: stamp, due: stamp },
          !!(lesson && (l.grammarPoints || []).some(function (p) { return (lesson.grammarPoints || []).indexOf(p) >= 0; })));
      });
    });
    srs.getAllCards().forEach(function (c) {
      if (c.type !== 'v' || !c.w || !c.m || c.w === ctx.exclude) return;
      var src = fromLesson[c.key];
      if (!src && (!c.reps || stages.indexOf(c.lv) < 0 || stages.indexOf(c.lv) > Math.max(1,rank))) return;
      if (!rank && !src && !(db.starter && db.starter[c.key])) return;
      if (src && src === lesson && (!retry || retry.id !== c.key)) return;
      var when = c.last || c.created || (src && enrolled[src.i]);
      if (!when) return;
      consider({ id: c.key, type: '单词', source: src ? src.unitCode : (rank ? c.lv : '入门拼词'),
        question: c.m, ask: '看到意思，能想起这个日语词吗？', answer: c.w, reading: c.r,
        speech: c.w, hint: '先念读音，再试着把它拼出来。' },
        Object.assign({}, c, { last: when }), context.indexOf(c.w) >= 0);
    });
    candidates.sort(function(a,b){return b.score-a.score;});
    for (var n=0;n<candidates.length;n++) {
      var item=candidates[n];
      if (!item.again && db.count >= (YQ.Coach ? YQ.Coach.cap() : 8)) continue;
      var q=question(item,pool);
      if(q)return q;
    }
    return null;
  }

  function grade(item, value) {
    var srs = global.YQ_SRS, at = Date.now();
    today(at);
    if (item.type === '单词') {
      srs.rate(item.id, value);
      srs.flush();
      at = srs.getCard(item.id).last;
    } else {
      // Reuse the word scheduler without synthesizing answers in the kana drill or quiz history.
      var next = srs.nextFor(item.schedule, value, at);
      next.last = at;
      db.memory[item.id] = next;
    }
    if (YQ.Coach) YQ.Coach.record(item.id,'recall',value===3);
    if (db.retry && db.retry.id === item.id) db.retry = null;
    if (value === 1 && !item.again) db.retry = { id: item.id, last: at };
    persist();
  }
  // The visible Japanese prompt is the single audio source. Only use learned distractors.
  function question(item,pool) {
    var kana=item.type==='假名', correct=kana?item.answer:item.question;
    var options=[correct], prompt=item.speech;
    var clean=function(s){return String(s).replace(/[\s。、！？，,.!?]/g,'');};
    var distractors=pool.filter(function(x){return x.type===item.type&&clean(x.speech)!==clean(prompt);});
    YQ.shuffle(distractors).some(function(x){
      var opt=kana?x.answer:x.question;
      if(opt&&!options.some(function(v){return clean(v)===clean(opt);}))options.push(opt);
      return options.length===4;
    });
    if(options.length<2)return null;
    options=YQ.shuffle(options);
    return {drill:true,small:true,head:prompt,speak:prompt,reading:item.reading||'',isKana:kana,
      chineseOptions:true,hint:kana?'选择读音':'选择对应的中文意思',options:options,answer:options.indexOf(correct),
      answerZh:correct,explain:item.hint,promptZh:correct,recall:item};
  }
  function plan(ctx) {
    var at=Date.now();
    return select(ctx,at,today(at));
  }
  function answer(q,ok) {
    var item=q && q.recall;
    if(!item || item.graded)return;
    item.graded=true;
    today(Date.now());
    if(db.seen[item.id] && !item.again)return;
    if(!item.again)db.count++;
    db.prev=item.type;db.seen[item.id]=true;
    try { grade(item,ok?3:1); } catch(err) { YQ.toast('本次复习记录未保存'); }
  }
  YQ.Recall = {
    plan:plan,answer:answer,question:question,
    starterWord: function (key) {
      if (!db.starter) db.starter = {};
      if (!db.starter[key]) { db.starter[key] = true; persist(); }
    },
    reset: function () {
      db = { memory: {} };
      try { global.localStorage.removeItem(KEY); } catch (ignore) {}
    }
  };
})(window);
