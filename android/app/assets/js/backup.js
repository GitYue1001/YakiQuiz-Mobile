(function(g){
  'use strict';
  var Y=g.YQ, stateKey='yakiquiz.state.v1', busy=false;
  var accepted=/^(?:yakiquiz\.(?:state\.v1|fz|rate|skin|voice|theme)|yq_(?:coach_v1|points_v1|accum_v1|daily_done_v1|daily_goal_min|flick_(?:lesson|done_[\w-]+)|guides_seen_v5|guide_done_[\w-]+|interleave_v1|kana_(?:group|lesson|sprint_script_v1|stats_v1)|lab_hist|nemo_default_v42|progress_v1|s0_sent_v1|sfx_enabled|sfx_on|show_furigana|srs_v1|streak_freeze_week|unit_(?:kana|lesson|flick|quiz|words)_[\w-]+|wd_ime))$/;
  function snapshot(){
    if(!Y.save(true))throw Error('保存当前进度失败');
    g.YQ_SRS.flush();
    var data={}, s=g.localStorage;
    for(var i=0;i<s.length;i++){var k=s.key(i);if(accepted.test(k))data[k]=s.getItem(k);}
    return data;
  }
  // Detect accidental truncation or corruption. A backup is not a signed document.
  function checksum(data){var str=JSON.stringify(data),sum=2166136261;for(var i=0;i<str.length;i++)sum=Math.imul(sum^str.charCodeAt(i),16777619);return (sum>>>0).toString(16);}
  function object(x){return x && typeof x==='object' && !Array.isArray(x);}
  function parse(text){
    var doc=JSON.parse(text), invalid=Error('不是有效的 YakiQuiz 存档');
    if(!doc||doc.app!=='YakiQuiz'||doc.version!==1||!object(doc.data)||doc.hash!==checksum(doc.data))throw invalid;
    var data=doc.data;
    Object.keys(data).forEach(function(k){
      if(!accepted.test(k)||typeof data[k]!=='string')throw invalid;
      if(/^yq_unit_/.test(k)&&data[k]!=='1')throw invalid;
      if(/^(?:yakiquiz\.state\.v1|yq_(?:coach|progress|points|srs|interleave|kana_stats)_v1)$/.test(k)){
        var v=JSON.parse(data[k],function(key,val){if(key==='__proto__'||key==='prototype'||key==='constructor'||(typeof val==='string'&&/<\s*\/?[a-z][^>]*>/i.test(val)))throw invalid;return val;});
        if(!object(v))throw invalid;
        if(k==='yq_coach_v1' && (!Y.Coach || !Y.Coach.valid(v)))throw invalid;
        if(k==='yq_srs_v1'&&!object(v.cards))throw invalid;
        if(k==='yq_kana_stats_v1'&&!object(v.items))throw invalid;
        if(k==='yq_progress_v1'&&(!object(v.enrolledLessons)||!Array.isArray(v.enrolledWords)))throw invalid;
        if(k==='yq_interleave_v1'&&!object(v.memory))throw invalid;
      }
    });
    var state=JSON.parse(data[stateKey]);
    if(!object(state)||!object(state.settings)||!object(state.stats)||!object(state.stats.days)||!object(state.lessons)||!object(state.kana)||!object(state.words)||!Array.isArray(state.words.saved)||!Array.isArray(state.wrong)||!Array.isArray(state.history))throw invalid;
    if(state.practiceLog!==undefined&&Y.Personal&&!Y.Personal.valid(state.practiceLog))throw invalid;
    if(state.foundation!==undefined && Y.Foundation && !Y.Foundation.valid(state.foundation))throw invalid;
    return {data:data,count:Object.keys(state.lessons).length,answered:Number(state.stats.answered)||0};
  }
  function replace(data,before){
    var s=g.localStorage;
    function write(old,next){Object.keys(old).forEach(function(k){s.removeItem(k);});Object.keys(next).forEach(function(k){s.setItem(k,next[k]);});}
    try{write(before,data);}catch(e){write(data,before);throw e;}
  }
  function exportFile(){
    if(busy)return;
    try{
      var data=snapshot(), doc=JSON.stringify({app:'YakiQuiz',version:1,created:new Date().toISOString(),hash:checksum(data),data:data});
      parse(doc);busy=true;g.Android.exportProgress(doc);
    }catch(e){busy=false;Y.toast('导出失败，请检查本地记录及可用空间');}
  }
  function receive(status,text){
    busy=false;
    if(status==='cancel')return;
    if(status==='saved'){Y.toast('存档已导出');return;}
    if(status!=='loaded'){Y.toast('读写失败，请检查文件权限和大小（上限 12 MB）');return;}
    var incoming;
    try{incoming=parse(text);}catch(e){Y.toast('存档损坏或版本不兼容，未更改进度');return;}
    busy=true;
    Y.confirm('恢复本地存档？','已完成 '+incoming.count+' 课 · 作答 '+incoming.answered+' 次。将覆盖当前进度和设置，建议先导出备份。','覆盖并恢复').then(function(ok){
      busy=false;if(!ok)return;
      try{replace(incoming.data,snapshot());}catch(e){Y.toast('恢复失败，请检查可用空间');return;}
      g.location.reload();
    });
  }
  Y.action('backupSave',exportFile);
  Y.action('backupLoad',function(){if(busy)return;try{busy=true;g.Android.importProgress();}catch(e){busy=false;Y.toast('无法打开文件选择器');}});
  Y.Backup={receive:receive,panel:function(){
    if(!g.Android||!g.Android.exportProgress)return '';
    return '<section class="card"><div class="card-title">本地存档</div><p class="muted tiny">包含学习记录、错题、复习及设置。文件未加密，请妥善保管，仅导入自己的备份。</p><button class="btn ghost wide" data-act="backupSave">导出存档</button><button class="btn ghost wide" data-act="backupLoad">导入存档</button></section>';
  }};
})(window);
