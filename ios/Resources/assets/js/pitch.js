/* Tokyo word accent, independent of speech, spelling prompts and ruby. */
(function(g){
  'use strict';
  var Y=g.YQ, esc=Y.esc;
  function enabled(){return Y.state.settings.showPitch!==false;}
  function describe(word,reading){
    if(!word||!reading||!/^[ぁ-ゖァ-ヺー]+$/.test(reading))return null;
    var ac=Y.exactPitch(word,reading);
    var beats=reading.match(/.[ぁぃぅぇぉゃゅょゎァィゥェォャュョヮ]?/g)||[];
    if(!Number.isInteger(ac)||ac<0||ac>beats.length)return null;
    return {ac:ac,beats:beats,mark:ac===0?'⓪':ac<=20?String.fromCharCode(0x245f+ac):'('+ac+')',
      kind:ac===0?'平板型':ac===1?'头高型':ac===beats.length?'尾高型':'中高型',
      high:beats.map(function(_,i){return ac===1?i===0:i>0&&(ac===0||i<ac);})};
  }
  function badge(w,r){
    var a=enabled()&&describe(w,r);
    return a?'<button type="button" class="yq-pitch" data-act="pitchChart" data-w="'+esc(w)+'" data-r="'+esc(r)+'" aria-label="'+esc(w)+'，'+a.ac+' 型，查看音调">'+a.mark+'</button>':'';
  }
  function chart(w,r){
    var a=describe(w,r);if(!a)return '';
    var last=a.beats.length;
    var rows=a.beats.map(function(b,i){return {beat:b,high:a.high[i]};});
    if(a.ac===0||a.ac===last)rows.push({beat:'助词',high:!a.ac,extra:true});
    return '<section class="pitch-chart"><strong lang="ja">'+esc(w)+'　'+a.mark+' '+a.kind+'</strong><div class="pitch-beats">'+rows.map(function(row,i){
      return '<span class="'+(row.high?'hi':'lo')+(row.extra?' extra':'')+'"><b>'+esc(row.beat)+'</b><small>'+(row.high?'高':'低')+'</small></span>';
    }).join('')+'</div><p>'+(a.ac?'第 '+a.ac+' 拍后下降。':'词内没有降点，后接普通助词时保持高音。')+'</p><small>东京式单词音调 · 数字表示降点，不是音量。连读和变形时可能变化。</small></section>';
  }
  Y.action('pitchChart',function(el){
    if(!enabled())return;
    var html=chart(el.getAttribute('data-w'),el.getAttribute('data-r'));if(!html)return;
    var sheet=el.closest('#sheet');
    if(sheet){
      var old=sheet.querySelector('.pitch-chart');if(old)old.remove();
      var host=el.closest('.ks-main,.jp-phrase')||el;
      host.insertAdjacentHTML('afterend',html);return;
    }
    Y.sheet('<div class="op">'+html+'<button class="op-line" data-act="closeSheet">知道了　×</button></div>');
  });
  function control(){
    return '<div class="pitch-switch"><div><strong>日语音调</strong><small>东京式 · 点圈号看每拍高低</small></div><button type="button" class="switch'+(enabled()?' on':'')+'" data-act="pitchToggle" role="switch" aria-label="显示日语音调" aria-checked="'+enabled()+'"><i></i></button></div>'+
      (enabled()?'<div class="pitch-demo">试试看　雨 '+badge('雨','あめ')+'　飴 '+badge('飴','あめ')+'　橋 '+badge('橋','はし')+'</div>':'');
  }
  Y.action('pitchToggle',function(el){
    var pos=g.scrollY||0;Y.state.settings.showPitch=!enabled();
    if(!Y.save(true))Y.toast('偏好暂时只在本次使用中生效');
    Y.render();if(g.scrollTo)g.scrollTo(0,pos);
    var toggle=g.document.querySelector('[data-act="pitchToggle"]');if(toggle)toggle.focus({preventScroll:true});
  });
  Y.Pitch={badge:badge,control:control,describe:describe,chart:chart};
})(window);
