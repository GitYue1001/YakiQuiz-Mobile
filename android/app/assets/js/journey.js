/* A souvenir is a projection of distinct cleared nodes. No separate reward ledger. */
(function(g){
  'use strict';
  var Y=g.YQ;
  var stops=[
    ['东京','TOKYO',1,'东京塔','駅はどこですか。','车站在哪里？','M30 5V12M27 13H33L35 25H25ZM21 26H39V30H21ZM25 31Q22 44 13 53H20Q30 39 40 53H47Q38 44 35 31ZM21 39H39M8 54H52'],
    ['横滨','YOKOHAMA',3,'港湾帆船','海が見えます。','能看见大海。','M30 6V40M26 11L10 35H26ZM35 12Q48 20 50 35H35ZM5 40H55L47 47H14ZM6 53Q12 48 18 53T30 53T42 53T54 53'],
    ['静冈','SHIZUOKA',6,'富士山','富士山はきれいですね。','富士山真美啊。','M4 48L24 15H35L56 48ZM16 29L24 25L29 32L35 24L44 30M5 53H55M8 19H16M43 11H55M47 16H58'],
    ['名古屋','NAGOYA',12,'金鯱城','お城に行きたいです。','我想去城堡。','M14 51V39H46V51M18 32V24H42V32M6 39L30 25L54 39ZM12 23L30 11L48 23ZM30 6V11M22 44V48M30 44V48M38 44V48M7 53H53'],
    ['京都','KYOTO',18,'千本鸟居','ここで写真を撮ってもいいですか。','可以在这里拍照吗？','M4 10Q30 17 56 10L53 17H7ZM9 26H51M15 18L12 53H19L21 18M39 18L41 53H48L45 18M30 18V26M8 53H23M37 53H52'],
    ['大阪','OSAKA',24,'浪花灯笼','たこ焼きを一つください。','请给我一份章鱼烧。','M23 6H37V12H23ZM23 48H37V54H23ZM23 12C8 12 8 48 23 48H37C52 48 52 12 37 12ZM14 22H46M13 30H47M14 38H46M26 13Q16 30 26 47M34 13Q44 30 34 47']
  ];
  function progress(){
    var n=Y.campaignClears(), count=stops.filter(function(s){return n>=s[2];}).length;
    return {n:n,count:count,next:stops[count]};
  }
  function seal(i,earned){
    var s=stops[i];
    return '<svg class="jp-seal '+(earned?'inked':'')+'" viewBox="0 0 100 100" aria-hidden="true" fill="none" stroke="currentColor"><circle cx="50" cy="50" r="47" stroke-width="3"/><circle cx="50" cy="50" r="41" stroke-dasharray="2 2"/><path d="'+s[6]+'" transform="translate(20 17)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><text x="50" y="83" font-size="10" letter-spacing="1" text-anchor="middle" fill="currentColor" stroke="none">'+s[1]+'</text></svg>';
  }
  function message(p){return p.next?'再过 '+(p.next[2]-p.n)+' 关，收下'+p.next[0]+'章':'东海道全线到站，看看你的六枚纪念章';}
  function ticket(){
    var p=progress();return '<button class="jp-ticket" data-act="goto" data-to="/explore">'+seal(Math.min(5,p.count),!p.next)+'<span><small>东海道集章　'+p.count+' / 6</small><b>'+message(p)+'</b></span><strong>→</strong></button>';
  }
  function station(i,p,book){
    var s=stops[i],earned=i<p.count,cur=i===p.count;
    return '<button type="button" data-act="jpStop" data-i="'+i+'" class="jp-stop '+(earned?'earned':cur?'next':'')+'" aria-label="'+s[0]+'，'+(earned?'已集章':'累计 '+s[2]+' 关可得章')+'">'+
      (book?seal(i,earned):'<span class="jp-point">'+(earned?'✓':cur?'▶':'0'+(i+1))+'</span>')+
      '<b>'+s[0]+'</b><small>'+(earned?(book?s[3]:'已到站'):cur?'还差 '+(s[2]-p.n)+' 关':s[2]+' 关')+'</small></button>';
  }
  function map(){
    var p=progress();return '<section class="jp-map"><div class="op-strip"><small>東海道　/　TOKYO → OSAKA</small><b>'+p.count+' / 6 站</b></div><h2>'+(p.next?'下一站，'+p.next[0]:'终点，大阪')+'</h2>'+
      '<div class="jp-line">'+[0,1,2,5,4,3].map(function(i){return station(i,p,false);}).join('')+'</div>'+
      '<p>点站名翻旅行短句。每过一个新关卡，列车就更近一站。</p><button class="op-main" data-act="goto" data-to="'+(p.next?'/home':'/growth')+'">'+(p.next?'去学习 · 还差 '+(p.next[2]-p.n)+' 关':'打开纪念册')+' <b>→</b></button></section>';
  }
  function book(){var p=progress();return '<div class="jp-book"><div class="op-strip"><small>東海道　/　旅の記録</small><b>'+p.count+' / 6 枚</b></div><h2>我的集章册</h2><div class="jp-grid">'+stops.map(function(_,i){return station(i,p,true);}).join('')+'</div><button class="op-line" data-act="goto" data-to="/explore">'+message(p)+'<b>↗</b></button></div>';}
  Y.action('jpStop',function(el){
    var i=+el.getAttribute('data-i'),s=stops[i],p=progress();if(!s)return;
    var earned=i<p.count;
    Y.sheet('<div class="op jp-postcard">'+seal(i,earned)+'<small>'+s[1]+'　/　'+(earned?'已盖章':'未到站')+'</small><h2>'+s[0]+' · '+s[3]+'</h2><p>主线累计 '+p.n+' 关　/　'+(earned?'已达成 '+s[2]+' 关':'还差 '+(s[2]-p.n)+' 关')+'</p><div class="jp-phrase"><small>旅行短句 · 猜猜这句话的意思</small><h3 lang="ja">'+Y.ruby(s[4])+'</h3><details><summary>翻看译文</summary>'+s[5]+'</details></div><button class="op-main" data-act="jpGo">继续主线 <b>→</b></button><button class="op-line" data-act="closeSheet">再逛一站</button></div>');
  });
  Y.action('jpGo',function(){Y.closeSheet();Y.go('/home');});
  Y.Journey={progress:progress,ticket:ticket,map:map,book:book};
})(window);
