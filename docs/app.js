/* Neue Oberfläche (neu.html), Paket D1: Gerüst, Navigation, Suche, Farbmodus, Bereich „Heute“.
   Liest nur vorhandene Dateien (data.json mit Marktteil mx, changes.json) und den Browser-Speicher der alten Seite
   (Watchlist, Depot, Farbmodus). Schreibt nichts außer dem Farbmodus. index.html bleibt unverändert. */
(function(){
"use strict";
var D={all:[],by:{},daily:null /* = data.json mx */,chg:null,updated:null},AREA="heute";
var AREAS=[["heute","Heute"],["aktien","Aktien"],["chancen","Chancen"],["markt","Markt"],["depot","Depot"]];
var ICON={
 heute:'<path d="M4 5h16v14H4z"/><path d="M8 9h8M8 13h5"/>',
 aktien:'<path d="M4 19V5"/><path d="M4 19h16"/><path d="M8 15l3-4 3 2 5-6"/>',
 chancen:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
 markt:'<path d="M5 19v-6M10 19V9M15 19v-9M20 19V5"/>',
 depot:'<path d="M4 8h16v11H4z"/><path d="M9 8V5h6v3"/>'};
function $(id){return document.getElementById(id)}
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function load(k,def){try{var v=JSON.parse(localStorage.getItem(k)||"null");return v==null?def:v}catch(e){return def}}
function num(v,d){if(v==null||isNaN(v))return"–";return Number(v).toLocaleString("de-DE",{minimumFractionDigits:d||0,maximumFractionDigits:d||0})}
function pct(v,d){if(v==null||isNaN(v))return"–";return(v>0?"+":v<0?"−":"")+num(Math.abs(v),d==null?1:d)+" %"}
function cls(v){return v>0?"good":v<0?"bad":"muted"}
function dat(s){if(!s)return"";var p=String(s).slice(0,10).split("-");return p.length===3?p[2]+"."+p[1]+".":s}
var CUR={USD:"$",EUR:"€",GBP:"£",JPY:"¥",CHF:"CHF"};
function price(x){return num(x.p,x.p>=1000?0:2)+" "+(CUR[x.cur]||x.cur||"")}
function stockHref(s){return"index.html#aktie="+encodeURIComponent(s)}
function svg(name){return'<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(ICON[name]||"")+"</svg>"}
function spark(x){var v=x.sp;if(!v||v.length<8)return"";var W=120,H=32,n=v.length;
  var p=v.map(function(y,i){return(i*W/(n-1)).toFixed(1)+","+(H-1-y/99*(H-2)).toFixed(1)}).join(" ");
  return'<svg class="spark" viewBox="0 0 120 32" preserveAspectRatio="none" aria-hidden="true"><polyline fill="none" stroke="var(--'+(x.spc>=0?"good":"bad")+')" stroke-width="1.5" points="'+p+'"/></svg>'}
var KLC={S:"good",D:"mid",F:"bad"};
function klPill(x){if(!x.kl)return"";return'<span class="pill '+(KLC[x.kl[0]]||"")+'">'+esc(x.kl[1])+"</span>"}
var SUC={"Anlauf":"good","Trendstark":"good","Qualitäts-Dip":"mid","Qualität im Rücksetzer":"mid","Turnaround-Kandidat":"mid"};

/* Farbmodus: gleicher Speicher wie die alte Seite ("theme") */
function theme(t){var r=document.documentElement;if(t==="light"||t==="dark"){r.dataset.theme=t;try{localStorage.setItem("theme",t)}catch(e){}}else{delete r.dataset.theme;try{localStorage.removeItem("theme")}catch(e){}}}

/* Gerüst */
function shell(){
  var nav=AREAS.map(function(a){return'<a href="#'+a[0]+'" data-area="'+a[0]+'">'+svg(a[0])+"<span>"+a[1]+"</span></a>"}).join("");
  document.body.insertAdjacentHTML("afterbegin",
   '<div class="nuebar">Neue Oberfläche im Aufbau. <a href="index.html">Zur bisherigen Seite</a></div>'+
   '<header class="hd"><a class="brand" href="#heute">Screener</a><nav class="nav" aria-label="Hauptbereiche">'+nav+'</nav><span class="sp"></span>'+
   '<button class="mk" id="mk" type="button" hidden></button>'+
   '<div class="search"><label>'+'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>'+
   '<input id="q" type="search" placeholder="Aktie suchen" aria-label="Aktie suchen" autocomplete="off"><span class="kbd">/</span></label><div class="sres" id="sres" role="listbox"></div></div>'+
   '<span class="stand" id="stand"><span class="dot"></span><span class="tx">lädt …</span></span>'+
   '<div class="menu"><button class="btn" id="mehr" type="button" aria-expanded="false" aria-label="Mehr"><span class="mtx">Mehr ▾</span><span class="mic" aria-hidden="true">⋯</span></button><div class="pop" id="pop">'+
   '<a href="index.html">Trefferquote (bisherige Seite)</a><a href="index.html">Methodik (bisherige Seite)</a><hr>'+
   '<button type="button" data-th="light">Farbmodus: hell</button><button type="button" data-th="dark">Farbmodus: dunkel</button><button type="button" data-th="auto">Farbmodus: wie Gerät</button>'+
   '</div></div></header>'+
   '<main class="main" id="main"></main>'+
   '<nav class="tabbar" aria-label="Hauptbereiche">'+nav+"</nav>");
  $("mehr").addEventListener("click",function(e){e.stopPropagation();var p=$("pop"),on=!p.classList.contains("on");p.classList.toggle("on",on);this.setAttribute("aria-expanded",on)});
  $("pop").addEventListener("click",function(e){var b=e.target.closest("[data-th]");if(b){theme(b.dataset.th);$("pop").classList.remove("on")}});
  document.addEventListener("click",function(e){if(!e.target.closest(".menu"))$("pop").classList.remove("on");if(!e.target.closest(".search"))$("sres").classList.remove("on")});
  $("mk").addEventListener("click",function(){location.hash="#markt"});
  search();
}

/* Suche über alle Aktien */
function search(){var q=$("q"),box=$("sres"),hits=[],act=0;
  function draw(){box.innerHTML=hits.length?hits.map(function(x,i){return'<a href="'+stockHref(x.s)+'" class="'+(i===act?"act":"")+'" role="option"><b>'+esc(x.n)+"</b><small>"+esc(x.s)+"</small></a>"}).join(""):'<div class="empty" style="padding:10px">Keine Aktie gefunden.</div>';box.classList.add("on")}
  q.addEventListener("input",function(){var t=q.value.trim().toLowerCase();act=0;if(!t){box.classList.remove("on");return}
    hits=D.all.filter(function(x){return x.s.toLowerCase().indexOf(t)===0||(x.n||"").toLowerCase().indexOf(t)>=0}).sort(function(a,b){var as=a.s.toLowerCase()===t?0:1,bs=b.s.toLowerCase()===t?0:1;return as-bs||b.tot-a.tot}).slice(0,8);draw()});
  q.addEventListener("keydown",function(e){if(!box.classList.contains("on"))return;
    if(e.key==="ArrowDown"){act=Math.min(act+1,hits.length-1);draw();e.preventDefault()}
    else if(e.key==="ArrowUp"){act=Math.max(act-1,0);draw();e.preventDefault()}
    else if(e.key==="Enter"&&hits[act]){location.href=stockHref(hits[act].s)}
    else if(e.key==="Escape"){box.classList.remove("on");q.blur()}});
  document.addEventListener("keydown",function(e){if(e.key==="/"&&!/INPUT|TEXTAREA|SELECT/.test((document.activeElement||{}).tagName||"")){e.preventDefault();q.focus()}});
}

function setArea(){var h=(location.hash||"").slice(1);AREA=AREAS.some(function(a){return a[0]===h})?h:"heute";
  document.querySelectorAll("[data-area]").forEach(function(a){if(a.dataset.area===AREA)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current")});
  $("mk").hidden=(AREA==="heute"||AREA==="markt"||!D.daily||!D.daily.light);
  render();window.scrollTo(0,0)}

function render(){var m=$("main");try{
  if(!D.all.length){m.innerHTML='<p class="empty">Daten werden geladen …</p>';return}
  m.innerHTML=AREA==="heute"?heute():wip(AREA);
  document.title=(AREAS.filter(function(a){return a[0]===AREA})[0]||["","Screener"])[1]+" · Screener";
}catch(e){m.innerHTML='<p class="empty">Dieser Bereich konnte nicht angezeigt werden.</p>';if(window.console)console.error(e)}}

function wip(a){var t={aktien:["Aktien","D3"],chancen:["Chancen","D5"],markt:["Markt","D6"],depot:["Depot","D6"]}[a];
  return'<section class="card wip"><h1>'+t[0]+'</h1><p class="muted">Dieser Bereich wird in Paket '+t[1]+' neu gebaut. Bis dahin steht er auf der bisherigen Seite.</p><p><a class="btn" href="index.html">'+t[0]+" auf der bisherigen Seite öffnen</a></p></section>"}

/* Bereich Heute */
function idx(list,sym){var r=(list||[]).filter(function(x){return x[0]===sym})[0];if(!r)return null;return{n:r[1],v:r.length>4?r[3]:r[2]}}
function heute(){var y=D.daily||{},L=y.light||{},fg=y.fg||{},br=y.br||{};
  var wd=new Date().toLocaleDateString("de-DE",{weekday:"long",day:"numeric",month:"long"});
  var h='<section class="grid"><div class="s7 lead" style="display:flex;flex-direction:column;gap:12px">'+
    '<div class="kick">'+esc(wd)+(y.d?" · Marktdaten vom "+dat(y.d):"")+"</div>";
  if(L.lb){h+="<h1>Marktampel: "+esc(L.lb)+"</h1><p>"+esc(L.t||"")+"</p>"}
  else h+="<h1>Markt heute</h1><p class=\"muted\">Keine Marktdaten vorhanden.</p>";
  h+='<div class="pills">'+(L.lb?'<span class="pill blue"><span class="dot '+esc(L.c)+'"></span>'+esc(L.lb)+(L.since?" seit "+dat(L.since):"")+"</span>":"")+
    (fg.v!=null?'<span class="pill">Angst/Gier '+num(fg.v)+" · "+esc(fg.lb)+"</span>":"")+
    (br.o50!=null?'<span class="pill">'+num(br.o50)+" % der US-Aktien über der 50-Tage-Linie</span>":"")+"</div>";
  if(y.upd&&y.upd.txt)h+='<p style="font-size:14px">'+esc(y.upd.txt)+"</p>";
  h+='</div><div class="s5 kpis">';
  [["us","^GSPC"],["us","^NDX"],["eu","^GDAXI"],["as","^N225"]].forEach(function(k){var r=idx(y[k[0]],k[1]);if(!r||!r.v)return;var v=r.v;
    h+='<div class="kpi"><div class="l">'+esc(r.n)+'</div><div class="v n">'+num(v.p,v.p<100?2:0)+'</div><div class="d n '+cls(v.d1)+'">'+pct(v.d1*100)+' <span class="muted" style="font-weight:400">· 1 M '+pct(v.m1*100)+"</span></div></div>"});
  h+="</div></section>";
  h+=deine();
  h+='<section class="grid"><div class="s8 card">'+chancen()+'</div><div class="s4" style="display:flex;flex-direction:column;gap:24px">'+termine()+aenderungen()+"</div></section>";
  h+=news();
  return h}

function deine(){var w=load("screener-watch-v1",[]),dp=load("screener-depot-v1",null),seen={},list=[];
  (Array.isArray(dp&&dp.pos)?dp.pos:[]).forEach(function(p){if(p&&p.s&&D.by[p.s]&&!seen[p.s]){seen[p.s]="Depot";list.push(D.by[p.s])}});
  (Array.isArray(w)?w:[]).forEach(function(s){if(D.by[s]&&!seen[s]){seen[s]="Watchlist";list.push(D.by[s])}});
  var h='<section class="card"><div class="ch"><h2>Deine Aktien</h2><span class="sub">Depot und Watchlist</span></div>';
  if(!list.length)return h+'<p class="empty">Noch keine Aktien in Depot oder Watchlist. Du kannst sie bisher auf der <a href="index.html">bisherigen Seite</a> anlegen; sie erscheinen dann automatisch hier.</p></section>';
  var top=list.slice(0,8);
  h+='<div class="cards4">'+top.map(function(x){return'<a class="sc" href="'+stockHref(x.s)+'"><div class="t"><b>'+esc(x.n)+'</b><span class="muted" style="font-size:12px">'+esc(x.s)+'</span></div><div class="px n"><span>'+price(x)+'</span><span class="'+cls(x.p1d)+'" style="font-weight:600">'+pct(x.p1d)+"</span></div>"+spark(x)+'<div class="pills" style="font-size:12px">'+klPill(x)+'<span class="pill">Score '+num(x.tot)+'</span><span class="pill">'+seen[x.s]+"</span></div></a>"}).join("")+"</div>";
  if(list.length>8)h+='<p class="note">'+(list.length-8)+" weitere Aktien in Depot und Watchlist.</p>";
  var E=(D.chg&&D.chg.ev||[]).filter(function(e){return seen[e[1]]});
  h+='<div style="border-top:1px solid var(--line2);padding-top:12px;display:flex;flex-direction:column;gap:6px"><div class="kick" style="letter-spacing:0;text-transform:none;font-size:13px">Neu bei deinen Aktien</div>';
  h+=E.length?E.slice(0,6).map(function(e){return'<div><span class="muted n">'+dat(e[0])+'</span> <b>'+esc(D.by[e[1]].n)+"</b> · "+esc(e[3])+"</div>"}).join(""):'<div class="empty" style="padding:0">Seit dem letzten Vergleich keine Änderungen bei deinen Aktien.</div>';
  return h+"</div></section>"}

function why(x){var m=/Einordnung: [^.]*\.\s*([^.]*\.)/.exec(x.txt||"");return m?m[1]:""}
function chancen(){var K=["Anlauf","Qualitäts-Dip","Turnaround-Kandidat","Qualität im Rücksetzer","Trendstark"],c={};
  D.all.forEach(function(x){if(K.indexOf(x.su)>=0)c[x.su]=(c[x.su]||0)+1});
  var h='<div class="ch"><h2>Chancen heute</h2><span class="sub">Einordnung aller '+D.all.length+' Aktien · keine Empfehlung</span><a class="act" href="#chancen">Zu den Chancen →</a></div><div class="cards4">';
  ["Anlauf","Qualitäts-Dip","Turnaround-Kandidat","Qualität im Rücksetzer"].forEach(function(k){h+='<div class="cnt"><div class="v n">'+(c[k]||0)+'</div><div style="font-size:13px">'+k+"</div></div>"});
  var top=D.all.filter(function(x){return K.indexOf(x.su)>=0}).sort(function(a,b){return b.tot-a.tot}).slice(0,5);
  h+='</div><div class="rows">'+top.map(function(x){return'<a href="'+stockHref(x.s)+'"><b>'+esc(x.n)+'</b><span class="pill '+(SUC[x.su]||"")+'" style="font-size:12px">'+esc(x.su)+'</span><span class="why">'+esc(why(x))+'</span><span class="n" style="text-align:right;font-weight:600">'+num(x.tot)+"</span></a>"}).join("")+"</div>";
  return h}

function termine(){var ev=(D.daily&&D.daily.ev||[]).filter(function(e){return e[3]>=0}).slice(0,6);
  return'<div class="card"><div class="ch"><h2>Termine</h2></div>'+(ev.length?'<div class="dl">'+ev.map(function(e){return'<span class="n muted">'+dat(e[0])+"</span><span>"+esc(e[1])+"</span>"}).join("")+"</div>":'<p class="empty">Keine Termine.</p>')+"</div>"}

function aenderungen(){var C=D.chg,E=C&&C.ev||[];
  var h='<div class="card"><div class="ch"><h2>Was sich geändert hat</h2></div>';
  if(!C)return h+'<p class="empty">Keine Daten.</p></div>';
  if(!E.length)return h+'<p class="empty">'+(C.pd?"Keine größeren Änderungen seit "+dat(C.pd)+".":"Der erste Vergleich ist nach dem ersten Datenlauf eines neuen Tages möglich.")+"</p></div>";
  function li(e){var x=D.by[e[1]];return'<div><span class="muted n">'+dat(e[0])+'</span> <a href="'+stockHref(e[1])+'">'+esc(x?x.n:e[1])+"</a> "+esc(e[3])+"</div>"}
  h+=E.slice(0,8).map(li).join("");
  if(E.length>8)h+="<details><summary>Alle "+E.length+" Änderungen</summary>"+E.slice(8,200).map(li).join("")+"</details>";
  return h+"</div>"}

function news(){var n=(D.daily&&D.daily.news||[]).slice(0,6);if(!n.length)return"";
  return'<section class="card"><div class="ch"><h2>Schlagzeilen</h2><span class="sub">Marktnachrichten, englisch</span></div><div class="news">'+
    n.map(function(a){return'<a href="'+esc(a.u)+'" target="_blank" rel="noopener">'+esc(a.t)+"<br><small>"+esc(a.p)+" · "+dat(a.d)+"</small></a>"}).join("")+"</div></section>"}

function stand(){var u=D.updated,el=$("stand");if(!u||!el)return;var t=new Date(u),age=(Date.now()-t)/36e5;
  el.innerHTML='<span class="dot '+(age<=72?"green":"yellow")+'"></span><span class="tx">Stand '+t.toLocaleDateString("de-DE",{day:"2-digit",month:"2-digit"})+", "+t.toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"})+"</span>";
  el.title="Datenstand "+t.toLocaleString("de-DE")}

function get(f){return fetch(f+"?t="+Date.now()).then(function(r){if(!r.ok)throw new Error(f);return r.json()})}

shell();setArea();
window.addEventListener("hashchange",setArea);
get("data.json").then(function(d){D.all=d.stocks||[];D.all.forEach(function(x){D.by[x.s]=x});D.updated=d.updated;D.daily=d.mx||null;var y=D.daily;if(y&&y.light&&y.light.lb){$("mk").innerHTML='<span class="dot '+esc(y.light.c)+'"></span>Markt: '+esc(y.light.lb)}stand();setArea()}).catch(function(){$("main").innerHTML='<p class="empty">data.json konnte nicht geladen werden.</p>'});
get("changes.json").then(function(c){D.chg=c;render()}).catch(function(){});
})();
