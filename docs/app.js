/* Neue Oberfläche (neu.html), Paket D1: Gerüst, Navigation, Suche, Farbmodus, Bereich „Heute“. Paket D2: Steckbrief als eigene Seite. Paket D3: Aktien-Liste. Paket D4: Zonen heute. Paket D5: Chancen. Paket D6: Markt und Depot.
   Liest nur vorhandene Dateien (data.json mit Marktteil mx, changes.json) und den Browser-Speicher der alten Seite
   (Watchlist, Depot, Farbmodus). Schreibt nur den Farbmodus und (auf Klick) die Watchlist im selben Format wie index.html. index.html bleibt unverändert. */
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
function stockHref(s){return"#aktie="+encodeURIComponent(s)}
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
  $("main").addEventListener("click",function(e){var w=e.target.closest("[data-watch]");if(w){watchToggle(w.dataset.watch);render();return}
    var p=e.target.closest("[data-per]");if(p){SB.per=+p.dataset.per;render();return}
    var v=e.target.closest("[data-view]");if(v){if(window.matchMedia&&matchMedia("(max-width:900px)").matches)AK.mview=v.dataset.view;else{AK.view=v.dataset.view;akSave()}render();return}
    var s=e.target.closest("[data-sort]");if(s){var k=s.dataset.sort;if(AK.sort===k)AK.dir=-AK.dir;else{AK.sort=k;AK.dir=k==="name"||k==="pe"||k==="hpe"||k==="rsi"||k==="d52"||k==="zone"?1:-1}akSave();render();return}
    var u=e.target.closest("[data-unf]");if(u){var f=u.dataset.unf;if(f==="all"||f==="pre")AK.pre="all";if(f==="all"||f==="min")AK.min=0;if(f==="all"||f==="reg")AK.reg="";if(f==="all"||f==="sek")AK.sek="";if(f==="all"||f==="q")AK.q="";akSave();render();return}
    var mo=e.target.closest("[data-more]");if(mo){var y=window.scrollY;if(mo.dataset.more==="c")AK.cshown=(AK.cshown||25)+25;else AK.shown+=100;render();window.scrollTo(0,y);return}
    var kg=e.target.closest("[data-katgo]");if(kg){CH.kat=kg.dataset.katgo;return}
    var kt=e.target.closest("[data-kat]");if(kt){CH.kat=kt.dataset.kat;CH.shown=24;render();return}
    var cm=e.target.closest("[data-chmore]");if(cm){var yy=window.scrollY;CH.shown=(CH.shown||24)+24;render();window.scrollTo(0,yy);return}
    var zp=e.target.closest("[data-akpre]");if(zp){AK.pre=zp.dataset.akpre;AK.min=0;AK.reg="";AK.sek="";AK.q="";AK.sort=zp.dataset.akpre==="fvu"?"fv":"zone";AK.dir=zp.dataset.akpre==="fvu"?-1:1;akSave();return}
    var tr=e.target.closest("tr[data-go]");if(tr&&!e.target.closest("a"))location.hash="#aktie="+encodeURIComponent(tr.dataset.go)});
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

var SYM=null;
function setArea(){var h=(location.hash||"").slice(1),m=/^aktie=([^&]+)(?:&r=(\w+))?/.exec(h);
  if(m){AREA="aktie";SYM=decodeURIComponent(m[1]);SB.tab=SBT.some(function(t){return t[0]===m[2]})?m[2]:"ueberblick"}
  else AREA=AREAS.some(function(a){return a[0]===h})?h:"heute";
  var navA=AREA==="aktie"?"aktien":AREA;
  document.querySelectorAll("[data-area]").forEach(function(a){if(a.dataset.area===navA)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current")});
  $("mk").hidden=(AREA==="heute"||AREA==="markt"||!D.daily||!D.daily.light);
  var sr=$("sres");if(sr)sr.classList.remove("on");if($("q")&&AREA==="aktie")$("q").value="";
  render();window.scrollTo(0,0)}

function render(){var m=$("main");try{
  if(!D.all.length){m.innerHTML='<p class="empty">Daten werden geladen …</p>';return}
  if(AREA==="aktie"){m.innerHTML=steckbrief(SYM);return}
  if(AREA==="aktien"){m.innerHTML=aktien();akBind();document.title="Aktien · Screener";return}
  if(AREA==="chancen"){m.innerHTML=chancenPage();document.title="Chancen · Screener";return}
  if(AREA==="markt"){m.innerHTML=markt();document.title="Markt · Screener";return}
  if(AREA==="depot"){m.innerHTML=depotPage();document.title="Depot · Screener";return}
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
  h+=zonenHeute();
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
  ["Anlauf","Qualitäts-Dip","Turnaround-Kandidat","Qualität im Rücksetzer"].forEach(function(k){h+='<a class="cnt" href="#chancen" data-katgo="'+esc(k)+'"><div class="v n">'+(c[k]||0)+'</div><div style="font-size:13px;color:var(--ink)">'+k+"</div></a>"});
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

/* ===== Paket D2: Steckbrief als eigene Seite (#aktie=SYM, Reiter über &r=…) ===== */
var SB={fv:null,fvS:0,ch:null,chS:0,tab:"ueberblick",per:156};
var SBT=[["ueberblick","Überblick"],["chart","Chart"],["bewertung","Bewertung"],["qualitaet","Qualität"],["kurz","Kurzfristig"],["analysten","Analysten & News"],["insider","Insider & Investoren"]];
var FK={revH:["Umsatzwachstum p. a. (Jahresabschlüsse)"," %",1,"≥"],revE:["Umsatzwachstum erwartet (Analysten)"," %",1,"≥"],ebitH:["EBIT-Wachstum p. a. (Jahresabschlüsse)"," %",1,"≥"],divG:["Dividendenwachstum 5 J. p. a."," %",1,"≥"],niH:["Gewinnwachstum p. a. (Jahresabschlüsse)"," %",1,"≥"],epsE:["Gewinnwachstum erwartet (Analysten)"," %",1,"≥"],
 margin:["EBIT-Marge"," %",1,"≥"],nm:["Nettomarge"," %",1,"≥"],roe:["Eigenkapitalrendite"," %",1,"≥"],roic:["Kapitalrendite (ROIC)"," %",1,"≥"],roa:["Gesamtkapitalrendite"," %",2,"≥"],fcfM:["Free-Cashflow-Marge"," %",1,"≥"],mTrend:["EBIT-Marge gegenüber dem ältesten Abschluss"," Pp.",1,"≥"],nmTrend:["Nettomarge gegenüber dem ältesten Abschluss"," Pp.",1,"≥"],roeMin:["Niedrigste Eigenkapitalrendite in den Abschlüssen"," %",1,"≥"],
 eq:["Eigenkapitalquote"," %",1,"≥"],eqA:["Eigenkapital / Bilanzsumme"," %",1,"≥"],debt:["Nettoverschuldung / EBITDA","",1,"≤"],cov:["Zinsdeckung (EBIT / Zinsaufwand)","",1,"≥"],liq:["Kurzfristige Liquidität (Umlaufvermögen / kurzfr. Schulden)","",2,"≥"],dil:["Veränderung der Aktienzahl p. a."," %",1,"≤"],payout:["Ausschüttungsquote"," %",0,"≤"],
 dec:["Gewinnrückgänge in den Abschlüssen","",0,"≤"],cash:["Operativer Cashflow / Jahresgewinn"," %",0,"≥"],fcfPos:["Jahre mit positivem Free Cashflow","",0,"="],pe5:["Erwartetes KGV in 5 J.","",1,"≤"],fcfY:["Free-Cashflow-Rendite"," %",1,"≥"],rev90:["Gewinnschätzung nächstes Jahr, Veränderung in 90 Tagen"," %",1,"≥"],accr:["Gewinnqualität: (Jahresgewinn − operativer Cashflow) / Bilanzsumme"," %",1,"≤"]};
var MK={gross:["Bruttomarge"," %",1],margin:["EBIT-Marge"," %",1],mStd:["Schwankung der EBIT-Marge"," Pp.",1],roic:["Kapitalrendite"," %",1],revDec:["Umsatzrückgänge in den Abschlüssen","",0],roe:["Eigenkapitalrendite"," %",1],roeMin:["Niedrigste Eigenkapitalrendite in den Abschlüssen"," %",1],roa:["Gesamtkapitalrendite"," %",2],niDec:["Gewinnrückgänge in den Abschlüssen","",0]};
var TK={long:"Kursentwicklung 5 J. p. a.",sma200:"Kurs über der 200-Tage-Linie",up200:"200-Tage-Linie steigt",cross:"50-Tage-Linie über der 200-Tage-Linie",stab:"Kein Einbruch über 30 % in 5 J.",hist:"Kurshistorie ab 10 Jahren",vol:"Wenig Handelsvolumen über dem Kurs (3 J.)",qual:"Gleichmäßiger Aufwärtstrend",hi52:"Höchstens 15 % unter dem 52-Wochen-Hoch",rs:"Stärke-Rang im Universum (12 M.)",acc:"Kaufdruck der letzten 13 Wochen: Note A oder B"};
var BLK={W:"Wachstum",P:"Profitabilität",B:"Bilanz",Q:"Gewinnqualität und Bewertung"};
var STC={"Aufwärtstrend":"good","Aufwärtstrend (Konsolidierung)":"","Erholung":"","Korrektur":"mid","Bodenbildung":"mid","Trendbruch":"bad","Abwärtstrend":"bad"};
var LAND={"United States":"USA","Germany":"Deutschland","France":"Frankreich","Netherlands":"Niederlande","Switzerland":"Schweiz","United Kingdom":"Großbritannien","Japan":"Japan","Taiwan":"Taiwan","Italy":"Italien","Spain":"Spanien","Belgium":"Belgien","India":"Indien","China":"China","Hong Kong":"Hongkong","Canada":"Kanada","Australia":"Australien","South Korea":"Südkorea","Ireland":"Irland","Denmark":"Dänemark","Sweden":"Schweden"};
function pxS(x,v){return v==null?"–":num(v,v>=1000?0:2)+" "+(CUR[x.cur]||x.cur||"")}
function logoS(x){var t=(x.n||x.s).replace(/[^A-Za-zÄÖÜäöü0-9 ]/g,"").trim().split(/\s+/),ini=((t[0]||"")[0]||"")+((t[1]||"")[0]||"");
  return'<span class="sblogo">'+esc(ini.toUpperCase())+(x.web?'<img src="https://icons.duckduckgo.com/ip3/'+esc(x.web)+'.ico" alt="" loading="lazy" onerror="this.remove()">':"")+"</span>"}
function fvOf(x){var F=SB.fv&&SB.fv.s&&SB.fv.s[x.s];return F&&F.p?F:null}
/* Kaufzonen: gleiche Rechnung wie kzCalc in index.html (übernommen, nicht verändert) */
function kzCalc(x){var F=fvOf(x),px=function(v){return pxS(x,v)};if(!F||!F.v)return{no:"Für diese Aktie gibt es keinen eigenen fairen Wert, deshalb keine Zonen."};
  if(F.w)return{no:"Der faire Wert weicht sehr stark vom Kurs ab, die Rechnung ist unsicher. Deshalb keine Zonen."};
  var v=F.v,p=x.p,zs=x.zs||[],zr=x.zr||[],o={v:v,b:F.b,z1:null,z2:null,zv:null,n1:"",n2:"",nv:""},i1=-1;
  if(!zs.length)o.n1="Unter dem Kurs gibt es keine Unterstützungszone.";
  else if(zs[0][1]<=v){o.z1={lo:zs[0][0],hi:zs[0][1],z:zs[0],k:"s"};i1=0}
  else o.n1="Die nächste Unterstützung ("+px(zs[0][0])+" – "+px(zs[0][1])+") liegt über dem fairen Wert.";
  var top=o.z1?o.z1.lo:p,c=[];
  zs.forEach(function(z,i){if(i>i1&&z[1]<top&&z[1]<=v)c.push({lo:z[0],hi:z[1],z:z,k:"s"})});
  if(x.s200&&x.s200*1.02<top&&x.s200*1.02<=v)c.push({lo:x.s200*0.98,hi:x.s200*1.02,k:"200"});
  if(F.b&&F.b*1.02<top&&F.b<v)c.push({lo:F.b*0.98,hi:F.b*1.02,k:"fb"});
  if(c.length){c.sort(function(a,b){return b.hi-a.hi});o.z2=c[0]}else o.n2="Unter "+(o.z1?"Kaufzone 1":"dem Kurs")+" gibt es keine tiefere Unterstützung, 200-Tage-Linie oder Szenario-Untergrenze unter dem fairen Wert.";
  if(!zr.length)o.nv="Über dem Kurs gibt es keinen Widerstand.";
  else if(zr[0][0]>=v)o.zv={lo:zr[0][0],hi:zr[0][1],z:zr[0],k:"r"};
  else o.nv="Der nächste Widerstand ("+px(zr[0][0])+" – "+px(zr[0][1])+") liegt unter dem fairen Wert.";
  return o}
function sbLoad(){
  if(!SB.fvS){SB.fvS=1;get("fv.json").then(function(f){SB.fv=f;SB.fvS=2;if(AREA==="aktie"||AREA==="aktien")render()}).catch(function(){SB.fvS=3;if(AREA==="aktie")render()})}
  if(!SB.chS){SB.chS=1;get("charts.json").then(function(c){SB.ch=c;SB.chS=2;if(AREA==="aktie")render()}).catch(function(){SB.chS=3;if(AREA==="aktie")render()})}}
function sbList(){var L=D.akList&&D.akList.length?D.akList:null;if(L&&SYM&&L.indexOf(D.by[SYM])>=0)return L;return D.all.slice().sort(function(a,b){return b.tot-a.tot})}
function watchOn(s){var w=load("screener-watch-v1",[]);return Array.isArray(w)&&w.indexOf(s)>=0}
function watchToggle(s){var w=load("screener-watch-v1",[]);if(!Array.isArray(w))w=[];var i=w.indexOf(s);if(i>=0)w.splice(i,1);else w.push(s);try{localStorage.setItem("screener-watch-v1",JSON.stringify(w))}catch(e){}}
function ring(v){v=Math.max(0,Math.min(100,v||0));return'<span class="ring" style="--v:'+v+'" title="Gesamtscore"><span class="n">'+num(v)+"</span></span>"}
function lamp(c,t){return'<span class="lamp"><span class="dot '+(c==="good"?"green":c==="bad"?"red":c==="mid"?"yellow":"")+'"></span>'+t+"</span>"}
function chk(ok,t){return'<li class="'+(ok?"ok":ok===false?"no":"na")+'"><span aria-hidden="true">'+(ok?"✓":ok===false?"✗":"○")+"</span><span>"+t+"</span></li>"}
function sentences(t,n){var m=(t||"").match(/[^.]+(?:\.\d[^.]*)*\./g)||[];return m.slice(0,n).join(" ").trim()}

function chartSvg(x,weeks,big){var C=SB.ch&&SB.ch[x.s];if(SB.chS<2)return'<p class="empty">Chart wird geladen …</p>';if(!C||C.length<10)return'<p class="empty">Keine Kursdaten.</p>';
  var a=C.slice(-weeks).filter(function(v){return v!=null&&v>0});if(a.length<5)return'<p class="empty">Keine Kursdaten.</p>';
  var K=kzCalc(x),zz=[];if(K.z1)zz.push([K.z1,"Kaufzone 1","good"]);if(K.z2)zz.push([K.z2,"Kaufzone 2","good"]);if(K.zv)zz.push([K.zv,"Verkaufszone","bad"]);
  var lo=Math.min.apply(null,a),hi=Math.max.apply(null,a);zz.forEach(function(z){lo=Math.min(lo,z[0].lo);hi=Math.max(hi,z[0].hi)});
  var W=720,H=big?320:240,pad=(hi-lo)*0.05;lo-=pad;hi+=pad;var y=function(v){return H-(v-lo)/(hi-lo)*H};
  var pts=a.map(function(v,i){return(i*W/(a.length-1)).toFixed(1)+","+y(v).toFixed(1)}).join(" ");
  var s='<svg class="sbchart" viewBox="0 0 '+W+" "+(H+4)+'" role="img" aria-label="Kursverlauf mit Zonen">';
  zz.forEach(function(z){s+='<rect x="0" width="'+W+'" y="'+y(z[0].hi).toFixed(1)+'" height="'+Math.max(3,y(z[0].lo)-y(z[0].hi)).toFixed(1)+'" fill="var(--'+z[2]+'-soft)"/><text x="'+(W-4)+'" y="'+(y(z[0].hi)-3).toFixed(1)+'" text-anchor="end" font-size="11" fill="var(--'+z[2]+')">'+z[1]+"</text>"});
  [0.25,0.5,0.75].forEach(function(f){var v=lo+(hi-lo)*f;s+='<line x1="0" x2="'+W+'" y1="'+y(v).toFixed(1)+'" y2="'+y(v).toFixed(1)+'" stroke="var(--line2)"/><text x="4" y="'+(y(v)-3).toFixed(1)+'" font-size="11" fill="var(--muted)">'+num(v,v<100?1:0)+"</text>"});
  s+='<polyline fill="none" stroke="var(--ink)" stroke-width="1.8" points="'+pts+'"/></svg>';
  return s}
function perBtns(){return'<div class="seg" role="group" aria-label="Zeitraum">'+[[52,"1 J"],[156,"3 J"],[260,"5 J"]].map(function(p){return'<button type="button" data-per="'+p[0]+'" aria-pressed="'+(SB.per===p[0])+'">'+p[1]+"</button>"}).join("")+"</div>"}
function zoneList(x){var K=kzCalc(x);if(SB.fvS<2)return'<p class="empty">Wird geladen …</p>';if(K.no)return'<p class="empty">'+esc(K.no)+"</p>";
  function z(o,t,c,n){if(!o)return'<div class="zn"><b>'+t+'</b><span class="muted">'+esc(n)+"</span></div>";var d=(o.hi/x.p-1)*100;
    return'<div class="zn" style="border-color:var(--'+c+')"><b>'+t+'</b><span class="n">'+pxS(x,o.lo)+" – "+pxS(x,o.hi)+'</span><span class="muted n">'+pct(d,0)+" zum Kurs"+(o.z&&o.z[2]?" · "+esc(o.z[2].join(", ")):o.k==="200"?" · 200-Tage-Linie":o.k==="fb"?" · vorsichtiges Szenario":"")+"</span></div>"}
  return'<div class="zones">'+z(K.z1,"Kaufzone 1","good",K.n1)+z(K.z2,"Kaufzone 2","good",K.n2)+z(K.zv,"Verkaufszone","bad",K.nv)+'</div><p class="note">Zonen aus Unterstützungen, 200-Tage-Linie und eigenem fairem Wert. Orientierung, keine Kauf- oder Verkaufsempfehlung.</p>'}

function sbHead(x,list){var i=list.indexOf(x),pv=list[i-1],nx=list[i+1],on=watchOn(x.s);
  return'<div class="sbhead"><div class="sbtop"><a href="#aktien">← Zur Liste</a><span class="sp"></span><span class="muted n" style="font-size:13px">'+(i+1)+" von "+list.length+" in der Liste</span>"+
   (pv?'<a class="btn" href="#aktie='+encodeURIComponent(pv.s)+'" aria-label="Vorherige Aktie: '+esc(pv.n)+'">◀</a>':'<span class="btn" aria-disabled="true">◀</span>')+
   (nx?'<a class="btn" href="#aktie='+encodeURIComponent(nx.s)+'" aria-label="Nächste Aktie: '+esc(nx.n)+'">▶</a>':'<span class="btn" aria-disabled="true">▶</span>')+"</div>"+
   '<div class="sbid">'+logoS(x)+'<div class="sbname"><h1>'+esc(x.n)+'</h1><span class="muted">'+esc(x.s)+" · "+esc(LAND[x.c]||x.c||"")+" · "+esc(x.ind||x.sec||"")+'</span></div>'+
   '<div class="sbpx n"><span class="serif">'+price(x)+'</span><span class="'+cls(x.p1d)+'">'+pct(x.p1d)+' heute</span></div><span class="sp"></span>'+ring(x.tot)+
   '<button class="btn" type="button" data-watch="'+esc(x.s)+'" aria-pressed="'+on+'">'+(on?"★ In der Watchlist":"☆ Watchlist")+'</button><a class="btn" href="index.html#aktie='+encodeURIComponent(x.s)+'">Alle Details</a></div>'+
   '<nav class="sbtabs" aria-label="Bereiche des Steckbriefs">'+SBT.map(function(t){return'<a href="#aktie='+encodeURIComponent(x.s)+(t[0]==="ueberblick"?"":"&r="+t[0])+'"'+(SB.tab===t[0]?' aria-current="page"':"")+">"+esc(t[1])+"</a>"}).join("")+"</nav></div>"}

function tiles(x){var F=fvOf(x),an=x.an||{};
  function t(l,v,s,c){return'<div class="kpi"><div class="l">'+l+'</div><div class="v n'+(c?" "+c:"")+'">'+v+'</div><div class="note n">'+s+"</div></div>"}
  return'<div class="kpis4">'+t("Fairer Wert (eigen)",F&&F.v?pxS(x,F.v):"–",F&&F.v?(F.b&&F.u?num(F.b,0)+" bis "+num(F.u,0)+" · ":"")+pct((F.v/x.p-1)*100,0)+" zum Kurs":SB.fvS<2?"lädt …":"keine Daten")+
   t("Kursziel Analysten",an.tgt?pxS(x,an.tgt):"–",an.tgt?pct(an.up,0)+" zum Kurs · "+an.n+" Analysten":"keine Daten")+
   t("KGV",x.pe!=null?num(x.pe,1):"–",x.hpe!=null?"eigener Schnitt "+num(x.hpe,1):"")+
   t("Abstand zum Hoch",x.d52!=null?"−"+num(x.d52,0)+" %":"–","52-Wochen-Hoch "+pxS(x,x.h52),x.d52>15?"bad":"")+"</div>"}

function tabUeberblick(x){var an=x.an||{},ka=x.ka||{};
  var h='<div class="grid"><div class="s5" style="display:flex;flex-direction:column;gap:20px"><section class="card"><div class="kick">Fazit</div><p class="serif" style="margin:0;font-size:19px;line-height:1.45">'+esc(sentences(x.txt,2))+"</p>"+
   '<div class="lamps">'+lamp(x.f>=7?"good":x.f>=5?"mid":"bad","Kennzahlen "+num(x.f,1)+" / 10")+lamp(x.m>=15?"good":x.m>=8?"mid":"bad","Burggraben "+num(x.m,0)+" / 25")+lamp(STC[x.st]||"","Trend: "+esc(x.st||"–"))+
   (ka.n!=null?lamp(ka.n>=6?"good":ka.n>=4?"mid":"bad","Kurzfristig "+num(ka.n,1)+" / 10"):"")+(an.mean?lamp(an.mean<=2?"good":an.mean<=3?"mid":"bad","Analysten "+num(an.mean,1)+" ("+an.n+")"):"")+(x.su?lamp(SUC[x.su]||"","Einordnung: "+esc(x.su)):"")+"</div></section>";
  if(x.pro&&x.pro.length)h+='<section class="card"><div class="ch"><h2>Stärken</h2></div><ul class="cl">'+x.pro.slice(0,6).map(function(t){return chk(true,esc(t))}).join("")+"</ul></section>";
  if(x.con&&x.con.length)h+='<section class="card"><div class="ch"><h2>Risiken</h2></div><ul class="cl">'+x.con.slice(0,6).map(function(t){return chk(false,esc(t))}).join("")+"</ul></section>";
  if(x.ez&&x.ez.length)h+='<section class="card"><div class="ch"><h2>Prüfsteine</h2><span class="sub">Was schon erfüllt ist</span></div><ul class="cl">'+x.ez.map(function(e){return chk(e[0]==="V"?true:null,esc(e[1])+(e[2]!=null?" ("+pxS(x,e[2])+(e[3]!=null?", "+pct(e[3]):"")+")":""))}).join("")+"</ul></section>";
  h+='</div><div class="s7" style="display:flex;flex-direction:column;gap:20px"><section class="card"><div class="ch"><h2>Kurs und Zonen</h2><span class="sub">Wochenkurse</span>'+perBtns()+"</div>"+chartSvg(x,SB.per)+zoneList(x)+"</section>"+tiles(x)+"</div></div>";
  return h}
function tabChart(x){var T=x.T||[];
  var h='<section class="card"><div class="ch"><h2>Chart</h2><span class="sub">Wochenkurse mit Kauf- und Verkaufszonen</span>'+perBtns()+"</div>"+chartSvg(x,SB.per,true)+zoneList(x)+"</section>";
  h+='<div class="grid"><section class="card s7"><div class="ch"><h2>Technische Prüfungen</h2><span class="sub">'+num(x.t,1)+' / 10</span></div><ul class="cl">'+T.map(function(c){var l=TK[c[0]]||c[0];return chk(c[2]>0,esc(l)+(typeof c[1]==="number"?' <span class="muted n">('+num(c[1],1)+")</span>":""))}).join("")+"</ul></section>";
  h+='<section class="card s5"><div class="ch"><h2>Linien</h2></div><div class="dl" style="grid-template-columns:1fr auto"><span>Kurs</span><b class="n">'+price(x)+"</b><span>50-Tage-Linie</span><span class=\"n\">"+pxS(x,x.s50)+"</span><span>200-Tage-Linie</span><span class=\"n\">"+pxS(x,x.s200)+"</span><span>52-Wochen-Hoch</span><span class=\"n\">"+pxS(x,x.h52)+"</span><span>52-Wochen-Tief</span><span class=\"n\">"+pxS(x,x.l52)+"</span><span>RSI 14 Tage</span><span class=\"n\">"+num(x.rsi,0)+"</span></div></section></div>";
  return h}
function tabBewertung(x){var F=fvOf(x),an=x.an||{};
  var h=tiles(x);
  if(SB.fvS<2)return h+'<p class="empty">Fairer Wert wird geladen …</p>';
  if(!F||!F.v)return h+'<section class="card"><p class="empty">Für diese Aktie gibt es keinen eigenen fairen Wert.</p></section>';
  var lo=Math.min(F.b||F.v,x.p,an.tgt||x.p)*0.9,hi=Math.max(F.u||F.v,x.p,an.tgt||x.p)*1.05,W=700,X=function(v){return(10+(v-lo)/(hi-lo)*(W-20)).toFixed(1)};
  function mk(v,lab,col,yl,up){return'<line x1="'+X(v)+'" x2="'+X(v)+'" y1="'+(up?40:52)+'" y2="'+(up?52:yl-14)+'" stroke="'+col+'" stroke-width="2"/><text x="'+X(v)+'" y="'+yl+'" text-anchor="middle" font-size="13" font-weight="600" fill="var(--ink)">'+num(v,v<100?1:0)+'</text><text x="'+X(v)+'" y="'+(yl+14)+'" text-anchor="middle" font-size="11" fill="var(--muted)">'+lab+"</text>"}
  h+='<section class="card"><div class="ch"><h2>Fairer Wert</h2><span class="sub">Spanne vorsichtig bis optimistisch, dazu Kurs und Analysten</span></div><svg viewBox="0 0 '+W+' 128" class="sbchart" role="img" aria-label="Fairer Wert im Vergleich zu Kurs und Kursziel">'+
   '<line x1="10" x2="'+(W-10)+'" y1="52" y2="52" stroke="var(--line)" stroke-width="2"/>'+
   (F.b&&F.u?'<rect x="'+X(F.b)+'" y="46" width="'+(X(F.u)-X(F.b)).toFixed(1)+'" height="12" rx="4" fill="var(--mid-soft)"/>':"")+
   mk(F.v,"fairer Wert","var(--brass)",14,true).replace('y1="40"','y1="34"')+mk(x.p,"Kurs","var(--ink)",82)+(an.tgt?mk(an.tgt,"Analysten","var(--blue)",108):"")+"</svg>";
  var M=F.m||{},ML={pe:"Kurs-Gewinn-Verhältnis im Vergleich",dcf:"Abgezinste Cashflows (DCF)",evebit:"Unternehmenswert zu EBIT",fy:"Free-Cashflow-Rendite",pb:"Kurs-Buchwert-Verhältnis"};
  h+='<div class="dl" style="grid-template-columns:1fr auto">'+Object.keys(M).map(function(k){var m=M[k];return"<span>"+esc(ML[k]||k)+(m[1]?"":" <small class=\"muted\">(nicht verwendet)</small>")+'</span><span class="n">'+pxS(x,m[0])+"</span>"}).join("")+"</div>";
  h+='<p class="note">Der faire Wert ist der Median der verwendeten Methoden; stark abweichende Methoden werden aussortiert. Details zur Rechnung stehen im <a href="index.html#aktie='+encodeURIComponent(x.s)+'">bisherigen Steckbrief</a>.</p></section>';
  h+='<section class="card"><div class="ch"><h2>Kauf- und Verkaufszonen</h2></div>'+zoneList(x)+"</section>";
  return h}
function tabQualitaet(x){var F=x.F||[],M=x.M||[],g={};F.forEach(function(c){(g[c[0]]=g[c[0]]||[]).push(c)});
  var h='<div class="grid">';
  Object.keys(BLK).forEach(function(b){if(!g[b])return;var ok=g[b].filter(function(c){return c[4]}).length;
    h+='<section class="card s6"><div class="ch"><h2>'+BLK[b]+'</h2><span class="sub">'+ok+" von "+g[b].length+' bestanden</span></div><ul class="cl">'+g[b].map(function(c){var k=FK[c[1]]||[c[1],"",1,""];
      return chk(!!c[4],esc(k[0])+': <b class="n">'+num(c[2],k[2])+k[1]+'</b> <span class="muted n">(Ziel '+k[3]+" "+num(c[3],k[2])+k[1]+")</span>")}).join("")+"</ul></section>"});
  h+='<section class="card s12"><div class="ch"><h2>Burggraben</h2><span class="sub">'+num(x.m,0)+' von 25 Punkten · '+esc(x.cat||"")+'</span></div><ul class="cl">'+M.map(function(c){var k=MK[c[0]]||[c[0],"",1];return chk(c[2]>=3?true:c[2]>0?null:false,esc(k[0])+': <b class="n">'+num(c[1],k[2])+k[1]+'</b> <span class="muted n">('+c[2]+" Punkte)</span>")}).join("")+"</ul></section></div>";
  return h}
function tabKurz(x){var kl=x.kl,ka=x.ka||{},ph=x.ph;
  var h='<div class="grid"><section class="card s7"><div class="ch"><h2>Kurzfristige Lage</h2>'+(kl?'<span class="pill '+(KLC[kl[0]]||"")+'">'+esc(kl[1])+"</span>":"")+(ka.n!=null?'<span class="sub">Note '+num(ka.n,1)+" / 10 · "+esc(ka.lb||"")+"</span>":"")+"</div>"+(kl?"<p style=\"margin:0\">"+esc(kl[2])+'</p><ul class="cl">'+(kl[3]||[]).map(function(c){return chk(c[2],esc(c[0])+(c[1]!=null?': <b class="n">'+esc(typeof c[1]==="number"?num(c[1],1):c[1])+"</b>":""))}).join("")+"</ul>":'<p class="empty">Keine Kurzfristanalyse.</p>')+"</section>";
  h+='<section class="card s5"><div class="ch"><h2>Stand der Wende</h2></div>'+(ph?'<div class="steps">'+[1,2,3,4].map(function(i){return'<span class="'+(i<=ph[0]?"on":"")+'">'+i+"</span>"}).join("")+'</div><p style="margin:0"><b>Phase '+ph[0]+" von 4: "+esc(ph[1])+"</b></p><p style=\"margin:0\">"+esc(ph[2])+"</p><p class=\"muted\" style=\"margin:0\">"+esc(ph[3]||"")+"</p>":'<p class="empty">Keine laufende Wende: Die Aktie ist in keinem Rücksetzer.</p>')+"</section></div>";
  h+='<p class="note">Externe Analysen, Marken und frühere Fälle stehen weiter im <a href="index.html#aktie='+encodeURIComponent(x.s)+'">bisherigen Steckbrief</a>.</p>';
  return h}
function tabAnalysten(x){var an=x.an||{},rc=an.rec,h='<div class="grid">';
  h+='<section class="card s7"><div class="ch"><h2>Analysten</h2><span class="sub">'+(an.n||0)+" mit Kursziel</span></div>";
  if(an.n){var tot=rc?rc.reduce(function(a,b){return a+b},0):0,L=["Stark kaufen","Kaufen","Halten","Verkaufen","Stark verkaufen"],C=["good","good","mid","bad","bad"];
    if(tot)h+='<div class="recbar">'+rc.map(function(v,i){return v?'<span style="flex:'+v+';background:var(--'+C[i]+(i===1||i===3?"-soft":"")+')" title="'+L[i]+": "+v+'"></span>':""}).join("")+'</div><div class="note">'+rc.map(function(v,i){return L[i]+" "+v}).join(" · ")+"</div>";
    h+='<div class="dl" style="grid-template-columns:1fr auto"><span>Mittleres Kursziel</span><b class="n">'+pxS(x,an.tgt)+" ("+pct(an.up,0)+")</b><span>Höchstes / niedrigstes</span><span class=\"n\">"+pxS(x,an.hi)+" / "+pxS(x,an.lo)+"</span><span>Gewinnschätzung, 90 Tage</span><span class=\"n "+cls(an.rev90)+"\">"+pct(an.rev90)+"</span></div>";
    if(an.stale)h+='<p class="note">Das Kursziel liegt weit über dem Kurs, nachdem die Aktie stark gefallen ist. Die Ziele sind vermutlich noch nicht angepasst.</p>';
    if(an.ud&&an.ud.length)h+='<div class="kick" style="text-transform:none;letter-spacing:0">Letzte Einstufungen</div><div class="dl" style="grid-template-columns:64px 1fr auto">'+an.ud.slice(0,8).map(function(u){return'<span class="muted n">'+dat(u[0])+"</span><span>"+esc(u[1])+'</span><span class="'+(u[4]==="up"?"good":u[4]==="down"?"bad":"muted")+'">'+esc(u[2])+(u[3]&&u[3]!==u[2]?" ← "+esc(u[3]):"")+"</span>"}).join("")+"</div>"}
  else h+='<p class="empty">Keine Analystendaten.</p>';
  h+="</section>";
  var eq=x.eq||[];h+='<section class="card s5"><div class="ch"><h2>Quartalszahlen</h2>'+(x.ev&&x.ev.earn?'<span class="sub">Nächste: '+dat(x.ev.earn)+"</span>":"")+"</div>"+(eq.length?'<div class="dl" style="grid-template-columns:1fr auto auto">'+eq.map(function(e){return'<span class="n">'+dat(e[0])+'</span><span class="muted n">Schätzung '+num(e[1],2)+'</span><b class="n '+cls(e[3])+'">'+(e[3]==null?"–":pct(e[3],0))+"</b>"}).join("")+'</div><p class="note">Gewinn je Aktie gegenüber der Schätzung.</p>':'<p class="empty">Keine Daten.</p>')+"</section></div>";
  var nw=x.news||[],NT={"1":["positiv","good"],"-1":["negativ","bad"],"0":["neutral",""]};
  h+='<section class="card"><div class="ch"><h2>Schlagzeilen</h2><span class="sub">30 Tage, englisch, Ton per Stichwortsuche</span></div>'+(nw.length?'<div class="news">'+nw.map(function(n){var t=n[4]==null?["älter",""]:NT[String(n[4])]||["neutral",""];return'<a href="'+esc(n[3])+'" target="_blank" rel="noopener noreferrer"><span class="pill '+t[1]+'" style="font-size:11px">'+t[0]+"</span> "+esc(n[0])+"<br><small>"+esc(n[1])+(n[2]?" · "+dat(n[2]):"")+"</small></a>"}).join("")+"</div>":'<p class="empty">Keine Schlagzeilen.</p>')+"</section>";
  return h}
function tabInsider(x){var i=x.ins,f=x.cur,h='<div class="grid"><section class="card s7"><div class="ch"><h2>Insidergeschäfte</h2><span class="sub">letzte 6 Monate</span></div>';
  function mon(v){return v>=1e9?num(v/1e9,1)+" Mrd.":v>=1e6?num(v/1e6,1)+" Mio.":num(v,0)}
  if(!i)h+='<p class="empty">Keine Insiderdaten (meist nur für US-Aktien verfügbar).</p>';
  else if(!i.nb&&!i.ns)h+='<p class="empty">Keine Insiderkäufe und -verkäufe am Markt.</p>';
  else{h+='<div class="pills"><span class="pill good">'+i.nb+" Käufe · "+mon(i.vb)+" "+esc(f)+'</span><span class="pill bad">'+i.ns+" Verkäufe · "+mon(i.vs)+" "+esc(f)+"</span></div>";
    h+='<div class="dl" style="grid-template-columns:64px 1fr auto">'+(i.last||[]).map(function(r){return'<span class="muted n">'+dat(r[0])+"</span><span>"+esc(r[1])+' <small class="muted">'+esc(r[2])+'</small></span><b class="n '+(r[3]==="B"?"good":"bad")+'">'+(r[3]==="B"?"Kauf ":"Verkauf ")+mon(r[5])+"</b>"}).join("")+'</div><p class="note">Verkäufe sind oft planmäßig und weniger aussagekräftig als Käufe. Aktienrückkäufe des Unternehmens zählen nicht.</p>'}
  h+='</section><section class="card s5"><div class="ch"><h2>Großinvestoren</h2></div>';
  var iv=x.iv||[];h+=iv.length?'<div class="dl" style="grid-template-columns:1fr auto auto">'+iv.slice(0,8).map(function(r){return"<span>"+esc(r[0])+'</span><span class="n">'+num(r[1]*100,1)+' %</span><span class="n '+cls(r[2])+'">'+(r[2]==null?"":pct(r[2]*100,1))+"</span>"}).join("")+'</div><p class="note">Anteil an den Aktien und Veränderung zum Vorquartal.</p>':'<p class="empty">Keine Angaben.</p>';
  if(x.sh)h+='<div class="dl" style="grid-template-columns:1fr auto"><span>Leerverkaufsquote</span><span class="n">'+num(x.sh[0],1)+" %</span></div>";
  return h+"</section></div>"}

function steckbrief(sym){var x=D.by[sym];if(!x)return'<section class="card wip"><h1>Aktie nicht gefunden</h1><p class="muted">„'+esc(sym)+'“ ist nicht im Screener.</p><p><a class="btn" href="#aktien">Zur Liste</a></p></section>';
  sbLoad();var list=sbList(),b;
  try{b={ueberblick:tabUeberblick,chart:tabChart,bewertung:tabBewertung,qualitaet:tabQualitaet,kurz:tabKurz,analysten:tabAnalysten,insider:tabInsider}[SB.tab](x)}
  catch(e){b='<p class="empty">Dieser Reiter konnte nicht angezeigt werden.</p>';if(window.console)console.error(e)}
  document.title=x.n+" · Screener";
  return sbHead(x,list)+'<div class="sbbody">'+b+"</div>"}

/* ===== Paket D4 (Rest): Zonen-Status wie kzStat in index.html (gleiche Regeln, ohne Balken) ===== */
var KZC={};
function kzStat(x){if(!SB.fv||!x.p)return null;var ck=x.s+"|"+x.p;if(KZC[x.s]&&KZC[x.s].ck===ck)return KZC[x.s].r;
  var o,r=null;try{o=kzCalc(x)}catch(e){o=null}
  if(o&&!o.no){var p=x.p,b=[o.z1,o.z2].filter(Boolean),inz=0;r={o:o};
    if(o.z1&&p>=o.z1.lo&&p<=o.z1.hi)inz=1;else if(o.z2&&p>=o.z2.lo&&p<=o.z2.hi)inz=2;
    if(o.zv&&p>=o.zv.lo){r.k="vz";r.t="In Verkaufszone";r.c="bad";r.s=900}
    else if(inz){r.k="kz";r.t="In Kaufzone "+inz;r.c="good";r.s=inz===1?0:0.5}
    else if(o.zv&&p>=o.zv.lo*0.97){r.k="nv";r.d=(o.zv.lo/p-1)*100;r.t="Nahe Verkaufszone";r.c="mid";r.s=800}
    else if(b.length){var top=Math.max.apply(null,b.map(function(z){return z.hi})),low=Math.min.apply(null,b.map(function(z){return z.lo}));
      if(p>top){r.d=(p/top-1)*100;r.k="ue";r.t=r.d<0.5?"Knapp über Kaufzone":num(r.d,r.d<10?1:0)+" % über Kaufzone";r.c=r.d<=5?"blue":"";r.s=1+r.d}
      else if(p<low){r.d=(p/low-1)*100;r.k="un";r.t=num(-r.d,r.d>-10?1:0)+" % unter Kaufzone";r.c="mid";r.s=300-r.d}
      else{r.k="zw";r.t="Zwischen Kaufzone 1 und 2";r.c="";r.s=1}}
    else{r.k="nk";r.t="Keine Kaufzone";r.c="";r.s=600}}
  KZC[x.s]={ck:ck,r:r};return r}
function fvLoad(){if(!SB.fvS){SB.fvS=1;get("fv.json").then(function(f){SB.fv=f;SB.fvS=2;render()}).catch(function(){SB.fvS=3;render()})}}
function zonenHeute(){fvLoad();var h='<section class="card"><div class="ch"><h2>Zonen heute</h2><span class="sub">Wo die Kurse zu den eigenen Kauf- und Verkaufszonen stehen · Rechenwerte, keine Empfehlung</span></div>';
  if(SB.fvS<2)return h+'<p class="empty">'+(SB.fvS===3?"Fairer Wert konnte nicht geladen werden.":"Wird berechnet …")+"</p></section>";
  var zk=0,zv=0,zu=0,zf=0;D.all.forEach(function(x){var Z=kzStat(x);if(Z){if(Z.k==="kz")zk++;else if(Z.k==="vz"||Z.k==="nv")zv++;else if(Z.k==="ue"&&Z.d<=5)zu++}var F=fvOf(x);if(F&&F.v&&!F.w&&x.p&&F.v>=1.15*x.p)zf++});
  function c(n,t,pre){return'<a class="cnt" href="#aktien" data-akpre="'+pre+'"><div class="v n">'+n+'</div><div style="font-size:13px;color:var(--ink)">'+t+"</div></a>"}
  return h+'<div class="cards4">'+c(zk,"in einer Kaufzone","kzin")+c(zu,"höchstens 5 % über einer Kaufzone","kznah")+c(zf,"mindestens 15 % unter fairem Wert","fvu")+c(zv,"an oder in der Verkaufszone","kzv")+"</div></section>"}

/* ===== Paket D3: Bereich Aktien (Liste, Spaltensätze, Karten, Heatmap) ===== */
var SEK={"Technology":"Technologie","Financial Services":"Finanzen","Financials":"Finanzen","Industrials":"Industrie","Healthcare":"Gesundheit","Consumer Cyclical":"Zyklischer Konsum","Energy":"Energie","Consumer Defensive":"Basiskonsum","Communication Services":"Kommunikation","Basic Materials":"Grundstoffe","Utilities":"Versorger","Real Estate":"Immobilien"};
var APAC={"Japan":1,"China":1,"India":1,"Taiwan":1,"Australia":1,"South Korea":1,"Singapore":1,"Hong Kong":1,"New Zealand":1};
function region(x){return x.c==="United States"||x.c==="Canada"?"Nordamerika":APAC[x.c]?"Asien-Pazifik":"Europa"}
var AKKEY="neu-aktien-v1";
var AK=(function(){var s=load(AKKEY,{})||{};return{q:"",pre:s.pre||"all",min:s.min||0,reg:s.reg||"",sek:s.sek||"",view:s.view||"tabelle",cols:s.cols||"standard",sort:s.sort||"tot",dir:s.dir||-1,shown:100}})();
function akSave(){try{localStorage.setItem(AKKEY,JSON.stringify({pre:AK.pre,min:AK.min,reg:AK.reg,sek:AK.sek,view:AK.view,cols:AK.cols,sort:AK.sort,dir:AK.dir}))}catch(e){}}
function fvd(x){var F=fvOf(x);return F&&F.v&&!F.w?(F.v/x.p-1)*100:null}
function akPresets(){var w=load("screener-watch-v1",[]),dp=load("screener-depot-v1",null),ws={},ds={};
  (Array.isArray(w)?w:[]).forEach(function(s){ws[s]=1});(dp&&Array.isArray(dp.pos)?dp.pos:[]).forEach(function(p){if(p&&p.s)ds[p.s]=1});
  return[["all","Alle",function(){return true}],["watch","Watchlist",function(x){return ws[x.s]}],["depot","Mein Depot",function(x){return ds[x.s]}],
   ["Anlauf","Anlauf",function(x){return x.su==="Anlauf"}],["Trendstark","Trendstark",function(x){return x.su==="Trendstark"}],["Qualitäts-Dip","Qualitäts-Dip",function(x){return x.su==="Qualitäts-Dip"}],
   ["Qualität im Rücksetzer","Qualität im Rücksetzer",function(x){return x.su==="Qualität im Rücksetzer"}],["Turnaround-Kandidat","Turnaround-Kandidat",function(x){return x.su==="Turnaround-Kandidat"}],
   ["kzin","In Kaufzone",function(x){var Z=kzStat(x);return!!(Z&&Z.k==="kz")}],["kznah","Bis 5 % über Kaufzone",function(x){var Z=kzStat(x);return!!(Z&&Z.k==="ue"&&Z.d<=5)}],["fvu","Mind. 15 % unter fairem Wert",function(x){var F=fvOf(x);return!!(F&&F.v&&!F.w&&x.p&&F.v>=1.15*x.p)}],["kzv","Nahe Verkaufszone",function(x){var Z=kzStat(x);return!!(Z&&(Z.k==="vz"||Z.k==="nv"))}],
   ["ins","Mit Insiderkäufen",function(x){return x.ins&&x.ins.nb>0}],["fin","Banken und Versicherer",function(x){return!!x.fin}]]}
function akRows(){var P=akPresets(),pf=(P.filter(function(p){return p[0]===AK.pre})[0]||P[0])[2],q=AK.q.trim().toLowerCase();
  return D.all.filter(function(x){return pf(x)&&(x.tot||0)>=AK.min&&(!AK.reg||region(x)===AK.reg)&&(!AK.sek||(SEK[x.sec]||x.sec)===AK.sek)&&(!q||x.s.toLowerCase().indexOf(q)===0||(x.n||"").toLowerCase().indexOf(q)>=0)})}
function cell(v,d,suf,c){return v==null||isNaN(v)?'<span class="muted">–</span>':'<span class="n'+(c?" "+cls(v):"")+'">'+(c?pct(v,d):num(v,d)+(suf||""))+"</span>"}
var COLS={
 tot:["Gesamt",function(x){return x.tot},function(x){return'<b class="n serif" style="font-size:16px">'+num(x.tot,1)+"</b>"},1],
 su:["Einordnung",function(x){return x.su||""},function(x){return x.su&&x.su!=="Neutral"?'<span class="pill '+(SUC[x.su]||"")+'" style="font-size:12px">'+esc(x.su)+"</span>":'<span class="muted">neutral</span>'}],
 kl:["Kurzfristig",function(x){return x.ka?x.ka.n:null},function(x){return x.kl?'<span class="lamp"><span class="dot '+({S:"green",D:"yellow",F:"red"}[x.kl[0]]||"")+'"></span>'+esc(x.kl[1])+"</span>":"–"}],
 d1:["Heute",function(x){return x.p1d},function(x){return cell(x.p1d,1,"",1)},1],
 m1:["1 Monat",function(x){return x.pf?x.pf[0]:null},function(x){return cell(x.pf&&x.pf[0],1,"",1)},1],
 m6:["6 Monate",function(x){return x.pf?x.pf[2]:null},function(x){return cell(x.pf&&x.pf[2],1,"",1)},1],
 y1:["1 Jahr",function(x){return x.pf?x.pf[3]:null},function(x){return cell(x.pf&&x.pf[3],1,"",1)},1],
 zone:["Zone",function(x){var Z=kzStat(x);return Z?Z.s:null},function(x){if(SB.fvS<2)return'<span class="muted">…</span>';var Z=kzStat(x);return Z?'<span class="pill '+(Z.c||"")+'" style="font-size:12px">'+esc(Z.t)+"</span>":'<span class="muted">–</span>'}],
 fv:["Fairer Wert zum Kurs",fvd,function(x){return SB.fvS<2?'<span class="muted">…</span>':cell(fvd(x),0,"",1)},1],
 an:["Kursziel zum Kurs",function(x){return x.an&&x.an.tgt?x.an.up:null},function(x){return cell(x.an&&x.an.tgt?x.an.up:null,0,"",1)},1],
 pe:["KGV",function(x){return x.pe},function(x){return cell(x.pe,1)},1],
 hpe:["KGV-Schnitt",function(x){return x.hpe},function(x){return cell(x.hpe,1)},1],
 dy:["Dividende",function(x){return x.dy},function(x){return cell(x.dy,1," %")},1],
 mc:["Börsenwert",function(x){return x.mc},function(x){return x.mc==null?"–":'<span class="n">'+num(x.mc,0)+" Mrd. $</span>"},1],
 f:["Kennzahlen",function(x){return x.f},function(x){return cell(x.f,1," / 10")},1],
 m:["Burggraben",function(x){return x.m},function(x){return cell(x.m,0," / 25")},1],
 st:["Trend",function(x){return x.st||""},function(x){return'<span class="lamp"><span class="dot '+({good:"green",bad:"red",mid:"yellow"}[STC[x.st]]||"")+'"></span>'+esc(x.st||"–")+"</span>"}],
 rsi:["RSI",function(x){return x.rsi},function(x){return cell(x.rsi,0)},1],
 d52:["Unter Hoch",function(x){return x.d52},function(x){return x.d52==null?"–":'<span class="n">−'+num(x.d52,0)+" %</span>"},1],
 sp:["60 Tage",null,function(x){return'<span class="spk">'+spark(x)+"</span>"}]};
var SETS={standard:["tot","su","zone","kl","m1","fv","sp"],bewertung:["tot","zone","pe","hpe","fv","an","dy","mc"],technik:["tot","st","kl","rsi","d52","m1","m6","y1"],qualitaet:["tot","f","m","su","fv"],alle:["tot","su","zone","kl","d1","m1","m6","y1","fv","an","pe","hpe","dy","f","m","st","rsi","d52","mc"]};
var SETN={standard:"Standard",bewertung:"Bewertung",technik:"Technik",qualitaet:"Qualität",alle:"Alle Spalten"};
function sel(id,val,opts,lab){return'<label class="selw"><span class="vh">'+lab+'</span><select id="'+id+'" aria-label="'+lab+'">'+opts.map(function(o){return'<option value="'+esc(o[0])+'"'+(String(o[0])===String(val)?" selected":"")+">"+esc(o[1])+"</option>"}).join("")+"</select></label>"}
function aktien(){sbLoad();var rows=akRows(),P=akPresets();
  var gs=COLS[AK.sort]&&COLS[AK.sort][1]||COLS.tot[1];
  rows.sort(function(a,b){var u=gs(a),v=gs(b);if(u==null&&v==null)return 0;if(u==null)return 1;if(v==null)return-1;return(typeof u==="string"?u.localeCompare(v):u-v)*AK.dir});
  D.akList=rows;
  var cnt={};P.forEach(function(p){cnt[p[0]]=D.all.filter(p[2]).length});
  var mob=window.matchMedia&&matchMedia("(max-width:900px)").matches,view=mob?(AK.mview||"karten"):AK.view;
  var h='<div class="ch"><h1 class="serif" style="margin:0;font-size:32px">Aktien</h1><span class="sub n">'+rows.length+" von "+D.all.length+" Aktien</span></div>";
  h+='<div class="tb"><label class="srch"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input id="akq" type="search" placeholder="In der Liste suchen" aria-label="In der Liste suchen" value="'+esc(AK.q)+'"></label>'+
   sel("akpre",AK.pre,P.map(function(p){return[p[0],p[1]+" ("+cnt[p[0]]+")"]}),"Auswahl")+
   sel("akmin",AK.min,[[0,"Score: alle"],[60,"Score ab 60"],[70,"Score ab 70"],[80,"Score ab 80"]],"Mindest-Score")+
   sel("akreg",AK.reg,[["","Region: alle"],["Nordamerika","Nordamerika"],["Europa","Europa"],["Asien-Pazifik","Asien-Pazifik"]],"Region")+
   sel("aksek",AK.sek,[["","Branche: alle"]].concat(Object.keys(SEK).filter(function(k){return k!=="Financials"}).map(function(k){return[SEK[k],SEK[k]]})),"Branche")+
   '<div class="seg" role="group" aria-label="Ansicht">'+[["tabelle","Tabelle"],["kompakt","Kompakt"],["karten","Karten"],["heatmap","Heatmap"]].map(function(v){return'<button type="button" data-view="'+v[0]+'" aria-pressed="'+(view===v[0])+'">'+v[1]+"</button>"}).join("")+"</div>"+
   (view==="tabelle"||view==="kompakt"?sel("akcols",AK.cols,Object.keys(SETS).map(function(k){return[k,"Spalten: "+SETN[k]]}),"Spaltensatz"):"")+"</div>";
  var chips=[];if(AK.pre!=="all")chips.push(["pre",(P.filter(function(p){return p[0]===AK.pre})[0]||["",""])[1]]);if(AK.min)chips.push(["min","Score ab "+AK.min]);if(AK.reg)chips.push(["reg",AK.reg]);if(AK.sek)chips.push(["sek",AK.sek]);if(AK.q)chips.push(["q","Suche: "+AK.q]);
  if(chips.length)h+='<div class="chips"><span class="muted">Aktive Filter:</span>'+chips.map(function(c){return'<span class="chip">'+esc(c[1])+'<button type="button" data-unf="'+c[0]+'" aria-label="Filter '+esc(c[1])+' entfernen">×</button></span>'}).join("")+'<button type="button" class="linkb" data-unf="all">Alle zurücksetzen</button></div>';
  if(!rows.length)return h+'<section class="card"><p class="empty">Keine Aktie passt zu diesen Filtern.</p></section>';
  if(view==="heatmap")return h+heat(rows);
  if(view==="karten"){var n=Math.min(rows.length,AK.shown<100?AK.shown:25*Math.ceil(AK.shown/25));
    h+='<div class="akcards">'+rows.slice(0,AK.cshown||25).map(akCard).join("")+"</div>";
    if(rows.length>(AK.cshown||25))h+='<p style="text-align:center"><button class="btn" type="button" data-more="c">Weitere 25 laden ('+(rows.length-(AK.cshown||25))+" übrig)</button></p>";return h}
  var cs=SETS[AK.cols]||SETS.standard;
  h+='<div class="tw"><table class="akt'+(view==="kompakt"?" komp":"")+'"><thead><tr><th class="nr">#</th><th class="firm"><button type="button" data-sort="name">Unternehmen'+(AK.sort==="name"?(AK.dir<0?" ▾":" ▴"):"")+"</button></th>"+cs.map(function(k){var c=COLS[k];return"<th"+(c[3]?' class="r"':"")+">"+(c[1]?'<button type="button" data-sort="'+k+'">'+c[0]+(AK.sort===k?(AK.dir<0?" ▾":" ▴"):"")+"</button>":c[0])+"</th>"}).join("")+"</tr></thead><tbody>";
  rows.slice(0,AK.shown).forEach(function(x,i){h+='<tr data-go="'+esc(x.s)+'"><td class="nr n muted">'+(i+1)+'</td><td class="firm"><a href="#aktie='+encodeURIComponent(x.s)+'"><b>'+esc(x.n)+'</b><small>'+esc(x.s)+" · "+esc(LAND[x.c]||x.c||"")+"</small></a></td>"+cs.map(function(k){return"<td"+(COLS[k][3]?' class="r"':"")+">"+COLS[k][2](x)+"</td>"}).join("")+"</tr>"});
  h+="</tbody></table></div>";
  if(rows.length>AK.shown)h+='<p style="text-align:center"><button class="btn" type="button" data-more="t">Weitere 100 laden ('+(rows.length-AK.shown)+" übrig)</button></p>";
  return h}
COLS.name=["Unternehmen",function(x){return x.n||""}];
function akCard(x){var Z=SB.fvS>=2?kzStat(x):null;return'<a class="sc" href="#aktie='+encodeURIComponent(x.s)+'"><div class="t"><b>'+esc(x.n)+'</b>'+ring(x.tot).replace('class="ring"','class="ring sm"')+'</div><div class="muted" style="font-size:12px">'+esc(x.s)+" · "+esc(LAND[x.c]||x.c||"")+'</div><div class="px n"><span>'+price(x)+'</span><span class="'+cls(x.p1d)+'" style="font-weight:600">'+pct(x.p1d)+"</span></div>"+spark(x)+'<div class="pills" style="font-size:12px">'+(x.su&&x.su!=="Neutral"?'<span class="pill '+(SUC[x.su]||"")+'">'+esc(x.su)+"</span>":"")+klPill(x)+(Z?'<span class="pill '+(Z.c||"")+'">'+esc(Z.t)+'</span>':"")+'</div><div class="why" style="font-size:13px;color:var(--ink2)">'+esc(sentences(x.txt,1))+"</div></a>"}
function heat(rows){var g={};rows.forEach(function(x){var k=SEK[x.sec]||x.sec||"Sonstige";(g[k]=g[k]||[]).push(x)});
  function col(v){if(v==null)return"var(--sunken)";var a=Math.min(1,Math.abs(v)/4);return v>=0?"color-mix(in srgb, var(--good) "+Math.round(20+a*70)+"%, var(--surface))":"color-mix(in srgb, var(--bad) "+Math.round(20+a*70)+"%, var(--surface))"}
  var h='<p class="note">Kachelgröße nach Börsenwert, Farbe nach Kursänderung am letzten Handelstag.</p><div class="heat">';
  Object.keys(g).sort(function(a,b){return g[b].length-g[a].length}).forEach(function(k){var L=g[k].sort(function(a,b){return(b.mc||0)-(a.mc||0)});
    h+='<section class="hsec"><h3>'+esc(k)+' <span class="muted n">'+L.length+'</span></h3><div class="htiles">'+L.map(function(x){var s=Math.max(1,Math.min(6,Math.round(Math.sqrt((x.mc||10)/40))));return'<a href="#aktie='+encodeURIComponent(x.s)+'" style="flex-grow:'+s+';flex-basis:'+(40+s*18)+'px;background:'+col(x.p1d)+'" title="'+esc(x.n)+'"><b>'+esc(x.s.split(".")[0])+'</b><span class="n">'+pct(x.p1d)+"</span></a>"}).join("")+"</div></section>"});
  return h+"</div>"}
function akBind(){var m=$("main");
  ["akpre","akmin","akreg","aksek","akcols"].forEach(function(id){var e=$(id);if(e)e.addEventListener("change",function(){var k={akpre:"pre",akmin:"min",akreg:"reg",aksek:"sek",akcols:"cols"}[id];AK[k]=k==="min"?+e.value:e.value;AK.shown=100;AK.cshown=25;akSave();render()})});
  var q=$("akq");if(q){q.addEventListener("input",function(){AK.q=q.value;AK.shown=100;AK.cshown=25;clearTimeout(AK.t);AK.t=setTimeout(function(){var pos=q.selectionStart;render();var n=$("akq");if(n){n.focus();try{n.setSelectionRange(pos,pos)}catch(e){}}},200)})}}

/* ===== Paket D5: Chancen als Karten, Insider als Kategorie, Regel-Depot ===== */
var CH={kat:"Anlauf",md:null,mdS:0};
var CHK=[["Anlauf","Anlauf","Mindestens sieben von acht Anlauf-Signalen und höchstens 10 % unter dem 52-Wochen-Hoch.",function(x){return x.su==="Anlauf"}],
 ["Trendstark","Trendstark","Qualität ab 65 und intakter Aufwärtstrend.",function(x){return x.su==="Trendstark"}],
 ["Qualitäts-Dip","Qualitäts-Dip","Qualität ab 85, Burggraben ab 20, 12 bis 35 % unter dem Hoch, Gewinnschätzungen nicht gesenkt, Kurs nicht im freien Fall.",function(x){return x.su==="Qualitäts-Dip"}],
 ["Qualität im Rücksetzer","Rücksetzer","Qualität ab 70, 15 bis 40 % unter dem Hoch, Wende noch nicht bestätigt.",function(x){return x.su==="Qualität im Rücksetzer"}],
 ["Turnaround-Kandidat","Turnaround","Mindestens fünf Turnaround-Prüfungen, 15 bis 50 % unter dem Hoch, die Wende hat begonnen (Phase 2 oder 3).",function(x){return x.su==="Turnaround-Kandidat"}],
 ["ins","Insiderkäufe","Aktien, bei denen Insider in den letzten sechs Monaten am Markt gekauft haben. Aktienrückkäufe des Unternehmens zählen nicht.",function(x){return x.ins&&x.ins.nb>0}],
 ["regel","Regel-Depot","Musterdepot nach festen Regeln, nur mit Screener-Aktien. Zeigt, wie die Regeln abschneiden. Keine Empfehlung.",null]];
function chWhy(x){var t=sentences((x.txt||"").replace(/^.*?Einordnung: [^.]*\.\s*/,""),1);return t||sentences(x.txt,1)}
function mon(v){return v>=1e9?num(v/1e9,1)+" Mrd.":v>=1e6?num(v/1e6,1)+" Mio.":v>=1e3?num(v/1e3,0)+" Tsd.":num(v,0)}
function chCard(x,extra){var Z=SB.fvS>=2?kzStat(x):null;
  return'<a class="sc chc" href="#aktie='+encodeURIComponent(x.s)+'"><div class="t" style="align-items:center;gap:10px">'+logoS(x).replace('class="sblogo"','class="sblogo sm"')+'<span style="flex:1;min-width:0"><b style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc(x.n)+'</b><small class="muted">'+esc(x.s)+" · "+esc(LAND[x.c]||x.c||"")+"</small></span>"+ring(x.tot).replace('class="ring"','class="ring sm"')+'</div><div class="px n"><span>'+price(x)+'</span><span class="'+cls(x.pf&&x.pf[0])+'" style="font-weight:600">1 M '+pct(x.pf&&x.pf[0])+"</span></div>"+spark(x)+
   '<div class="pills" style="font-size:12px">'+klPill(x)+(Z?'<span class="pill '+(Z.c||"")+'">'+esc(Z.t)+"</span>":"")+"</div>"+(extra||'<div class="why">'+esc(chWhy(x))+"</div>")+"</a>"}
function insExtra(x){var i=x.ins,B=(i.top&&i.top.length?i.top:(i.last||[]).filter(function(r){return r[3]==="B"})).slice(0,3);
  return'<div class="why"><b class="good">'+i.nb+(i.nb===1?" Kauf":" Käufe")+" · "+mon(i.vb)+" "+esc(x.cur)+"</b>"+(i.ns?' <span class="muted">· '+i.ns+" Verkäufe</span>":"")+"</div>"+
   (B.length?'<ul class="cl" style="font-size:13px;gap:4px">'+B.map(function(r){return'<li class="ok"><span>✓</span><span>'+esc(r[1])+' <small class="muted">'+esc(r[2])+" · "+dat(r[0])+"</small> · "+mon(r[5])+"</span></li>"}).join("")+"</ul>":"")}
function chancenPage(){fvLoad();var h='<div class="ch"><h1 class="serif" style="margin:0;font-size:32px">Chancen</h1><span class="sub">Einordnung nach festen Regeln · keine Kauf- oder Verkaufsempfehlung</span></div>';
  h+='<nav class="ktabs" aria-label="Kategorien">'+CHK.map(function(k){var n=k[3]?D.all.filter(k[3]).length:(CH.md&&CH.md.pos?CH.md.pos.length:"");return'<button type="button" data-kat="'+esc(k[0])+'" aria-pressed="'+(CH.kat===k[0])+'">'+esc(k[1])+(n!==""?' <span class="n">'+n+"</span>":"")+"</button>"}).join("")+"</nav>";
  var K=CHK.filter(function(k){return k[0]===CH.kat})[0]||CHK[0];
  h+='<p class="muted" style="margin:0">'+esc(K[2])+"</p>";
  if(K[0]==="regel")return h+regelDepot();
  var L=D.all.filter(K[3]);
  if(K[0]==="ins")L.sort(function(a,b){return(b.ins.vb||0)-(a.ins.vb||0)});else L.sort(function(a,b){return b.tot-a.tot});
  if(!L.length)return h+'<section class="card"><p class="empty">Zurzeit erfüllt keine Aktie diese Regeln.</p></section>';
  h+='<div class="akcards">'+L.slice(0,CH.shown||24).map(function(x){return chCard(x,K[0]==="ins"?insExtra(x):null)}).join("")+"</div>";
  if(L.length>(CH.shown||24))h+='<p style="text-align:center"><button class="btn" type="button" data-chmore="1">Weitere anzeigen ('+(L.length-(CH.shown||24))+")</button></p>";
  return h}
function regelDepot(){if(!CH.mdS){CH.mdS=1;get("musterdepot.json").then(function(m){CH.md=m;CH.mdS=2;render()}).catch(function(){CH.mdS=3;render()})}
  if(CH.mdS<2)return'<p class="empty">'+(CH.mdS===3?"Das Regel-Depot konnte nicht geladen werden.":"Wird geladen …")+"</p>";
  var m=CH.md,dy=m.days||[],last=dy[dy.length-1]||[null,m.cap,m.cap],pv=(last[1]/m.cap-1)*100,pm=(last[2]/m.cap-1)*100;
  var h='<div class="kpis4"><div class="kpi"><div class="l">Depotwert</div><div class="v n">'+num(last[1],0)+' €</div><div class="note n '+cls(pv)+'">'+pct(pv)+" seit "+dat(m.start)+'</div></div><div class="kpi"><div class="l">MSCI World, gleicher Betrag</div><div class="v n">'+num(last[2],0)+' €</div><div class="note n '+cls(pm)+'">'+pct(pm)+'</div></div><div class="kpi"><div class="l">Positionen</div><div class="v n">'+(m.pos||[]).length+" / "+((m.rules||{}).maxpos||15)+'</div><div class="note">Barbestand '+num(m.cash,0)+' €</div></div><div class="kpi"><div class="l">Abstand zum MSCI World</div><div class="v n '+cls(pv-pm)+'">'+pct(pv-pm).replace(" %"," Pp.")+'</div><div class="note">Prozentpunkte · Stand '+dat(last[0])+"</div></div></div>";
  if(dy.length>=2){var W=720,H=160,all=[];dy.forEach(function(d){all.push(d[1],d[2])});var lo=Math.min.apply(null,all),hi=Math.max.apply(null,all);if(hi===lo){hi+=1;lo-=1}var X=function(i){return(i*W/(dy.length-1)).toFixed(1)},Y=function(v){return(H-4-(v-lo)/(hi-lo)*(H-8)).toFixed(1)};
    h+='<section class="card"><div class="ch"><h2>Wertentwicklung</h2><span class="sub"><span style="color:var(--brass)">━</span> Regel-Depot · <span style="color:var(--blue)">━</span> MSCI World</span></div><svg class="sbchart" viewBox="0 0 '+W+" "+H+'" role="img" aria-label="Regel-Depot gegen MSCI World"><polyline fill="none" stroke="var(--blue)" stroke-width="1.8" points="'+dy.map(function(d,i){return X(i)+","+Y(d[2])}).join(" ")+'"/><polyline fill="none" stroke="var(--brass)" stroke-width="2.2" points="'+dy.map(function(d,i){return X(i)+","+Y(d[1])}).join(" ")+'"/></svg>'+(dy.length<10?'<p class="note">Erst '+dy.length+" Tageswerte. Aussagekräftig wird der Vergleich nach einigen Monaten.</p>":"")+"</section>"}
  h+='<section class="card"><div class="ch"><h2>Positionen</h2></div><div class="tw" style="max-height:none;border:0"><table class="akt"><thead><tr><th class="firm">Unternehmen</th><th>Gekauft</th><th class="r">Kaufkurs</th><th class="r">Kurs</th><th class="r">Ergebnis</th><th class="r">Wert</th><th>Warum</th></tr></thead><tbody>'+
   (m.pos||[]).map(function(p){return'<tr data-go="'+esc(p.s)+'"><td class="firm"><a href="#aktie='+encodeURIComponent(p.s)+'"><b>'+esc(p.nm)+"</b><small>"+esc(p.s)+'</small></a></td><td class="n">'+dat(p.kd)+'</td><td class="r n">'+num(p.kp,p.kp>=1000?0:2)+" "+esc(p.cur)+'</td><td class="r n">'+num(p.p,p.p>=1000?0:2)+'</td><td class="r n '+cls(p.g)+'">'+pct(p.g)+'</td><td class="r n">'+num(p.w,0)+' €</td><td style="white-space:normal;min-width:280px;font-size:13px;color:var(--ink2)">'+esc(p.why)+"</td></tr>"}).join("")+"</tbody></table></div></section>";
  var tx=m.tx||[];h+='<section class="card"><div class="ch"><h2>Käufe und Verkäufe</h2></div>'+(tx.length?'<div class="dl" style="grid-template-columns:64px auto 1fr">'+tx.slice(0,30).map(function(t){return'<span class="n muted">'+dat(t.d)+'</span><b class="'+(t.a==="K"?"good":"bad")+'">'+(t.a==="K"?"Kauf":"Verkauf")+"</b><span>"+esc(t.nm)+' <small class="muted">'+esc(t.why||"")+"</small></span>"}).join("")+"</div>":'<p class="empty">Noch keine Transaktionen.</p>')+"</section>";
  var r=m.rules||{};h+='<details class="card"><summary style="cursor:pointer;font-weight:600">Die Regeln</summary><p style="margin:0;font-size:13px;color:var(--ink2)">Startkapital '+num(m.cap,0)+" €, höchstens "+(r.maxpos||15)+" gleich große Positionen. Kauf: Qualität ab "+(r.qbuy||62)+", Kurs in Kaufzone 1 oder 2 und fairer Wert mindestens "+num(((r.fvmin||1.15)-1)*100,0)+" % über dem Kurs; freie Plätze nach Gesamtscore. Verkauf: Kurs erreicht die Verkaufszone, Kurs fällt "+num((1-(r.stop||0.92))*100,0)+" % unter die Unterkante der Kaufzone beim Kauf (Stopp), Qualität unter "+(r.qsell||48)+" oder die Aktie fällt aus dem Screener. Nach einem Verkauf wird dieselbe Aktie "+(r.cool||30)+" Tage nicht wieder gekauft. Gerechnet wird einmal am Tag mit dem Schlusskurs in Euro.</p></details>";
  return h}

/* ===== Paket D6: Markt als Übersicht, Depot (Ergebnis zuerst), Mehr ===== */
function gauge(v,lb){v=Math.max(0,Math.min(100,v||0));var a=Math.PI*(1-v/100),x=(100+80*Math.cos(a)).toFixed(1),y=(100-80*Math.sin(a)).toFixed(1);
  return'<svg viewBox="0 0 200 116" class="sbchart" style="max-width:260px;margin:0 auto" role="img" aria-label="Angst und Gier '+v+' von 100"><path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="var(--line)" stroke-width="14"/><path d="M20 100 A80 80 0 0 1 '+x+" "+y+'" fill="none" stroke="'+(v<45?"var(--bad)":v>55?"var(--good)":"var(--mid)")+'" stroke-width="14"/><text x="100" y="92" text-anchor="middle" font-size="30" font-weight="600" fill="var(--ink)" font-family="Source Serif 4,serif">'+v+'</text><text x="100" y="112" text-anchor="middle" font-size="12" fill="var(--muted)">'+esc(lb||"")+"</text></svg>"}
function line(vals,W,H,col){if(!vals||vals.length<2)return"";var lo=Math.min.apply(null,vals),hi=Math.max.apply(null,vals);if(hi===lo)hi+=1;
  return'<svg viewBox="0 0 '+W+" "+H+'" class="sbchart" aria-hidden="true"><polyline fill="none" stroke="'+col+'" stroke-width="1.6" points="'+vals.map(function(v,i){return(i*W/(vals.length-1)).toFixed(1)+","+(H-2-(v-lo)/(hi-lo)*(H-4)).toFixed(1)}).join(" ")+'"/></svg>'}
function markt(){var m=D.daily||{},L=m.light||{},fg=m.fg||{},br=m.br||{};if(!m.light)return'<section class="card"><p class="empty">Keine Marktdaten.</p></section>';
  var h='<div class="ch"><h1 class="serif" style="margin:0;font-size:32px">Markt</h1><span class="sub">Stand '+dat(m.d)+" · nur Anzeige, keine Vorhersage</span></div>";
  h+='<div class="grid"><section class="card s5"><div class="kick">Marktampel</div><h2 class="serif" style="margin:0;font-size:28px;display:flex;align-items:center;gap:10px"><span class="dot '+esc(L.c)+'" style="width:14px;height:14px"></span>'+esc(L.lb)+'</h2><p style="margin:0">'+esc(L.t||"")+"</p>"+
   '<ul class="cl" style="font-size:13px">'+(L.ev||[]).map(function(e){return'<li class="na"><span>·</span><span>'+esc(e)+"</span></li>"}).join("")+"</ul>"+
   (L.hist?'<div class="lhist" aria-label="Verlauf der Ampel">'+L.hist.map(function(q){return'<span class="dot '+esc(q[1])+'" title="'+dat(q[0])+'"></span>'}).join("")+'<small class="muted">letzte '+L.hist.length+" Handelstage"+(L.since?" · seit "+dat(L.since):"")+"</small></div>":"")+"</section>";
  h+='<section class="card s4"><div class="kick">Angst und Gier</div>'+gauge(fg.v,fg.lb)+'<div class="dl" style="grid-template-columns:1fr auto;font-size:13px"><span>vor einer Woche</span><span class="n">'+num(fg.w1)+"</span><span>vor einem Monat</span><span class=\"n\">"+num(fg.m1)+"</span><span>vor einem Jahr</span><span class=\"n\">"+num(fg.y1)+"</span></div></section>";
  h+='<section class="card" style="grid-column:span 3"><div class="kick">Marktbreite USA</div><div class="v serif n" style="font-size:32px;font-weight:600">'+num(br.o50)+' %</div><div class="note">über der 50-Tage-Linie · '+num(br.o200)+" % über der 200-Tage-Linie</div>"+line(br.o50h,200,60,"var(--brass)")+'<div class="note">Verlauf über '+(br.o50h||[]).length+" Tage · gestiegen "+num(br.adv)+" %, gefallen "+num(br.dec)+" %</div></section></div>";
  var A=m.as||[];if(A.length){h+='<section class="card"><div class="ch"><h2>Indizes und Anlageklassen</h2><span class="sub">Momentum 0–100: ab 66 stark, unter 33 schwach</span></div><div class="cards4 ixc">'+A.map(function(q){var v=q[3]||{},k=q[4]||{},w=k.v>=66?"good":k.v<33?"bad":"mid";
    return'<div class="kpi"><div class="l">'+esc(q[1])+' <small class="muted">'+esc(q[2])+'</small></div><div class="v n">'+num(v.p,v.p<10?2:v.p<1000?1:0)+'</div><div class="n" style="font-size:13px"><span class="'+cls(v.d1)+'">'+pct((v.d1||0)*100)+'</span> <span class="muted">· 1 M '+pct((v.m1||0)*100)+'</span></div><div class="pills" style="margin-top:6px;font-size:12px"><span class="pill '+w+'">Momentum '+k.v+'</span><span class="pill">'+(k.h!=null?pct(k.h,0)+" zum Hoch":"")+"</span></div></div>"}).join("")+"</div></section>"}
  h+='<section class="card"><div class="ch"><h2>Heatmap aller Aktien</h2></div>'+heat(D.all)+"</section>";
  var S=(m.sec||[]).slice().sort(function(a,b){return(b[2].m1||0)-(a[2].m1||0)}),mx=Math.max.apply(null,S.map(function(s){return Math.abs(s[2].m1||0)}).concat([0.01]));
  h+='<div class="grid"><section class="card s5"><div class="ch"><h2>Sektoren</h2><span class="sub">US-Sektor-ETFs, ein Monat</span></div><div class="bars">'+S.map(function(s){var v=(s[2].m1||0)*100,w=Math.abs(s[2].m1||0)/mx*50;return'<div class="bar"><span>'+esc(s[1])+'</span><span class="bt"><i class="'+(v>=0?"pos":"neg")+'" style="width:'+w.toFixed(1)+"%;"+(v>=0?"left:50%":"right:50%")+'"></i></span><span class="n '+cls(v)+'">'+pct(v)+"</span></div>"}).join("")+"</div></section>";
  h+='<section class="card s4"><div class="ch"><h2>Termine</h2></div><div class="dl" style="grid-template-columns:56px 1fr">'+(m.ev||[]).map(function(e){return'<span class="n muted">'+dat(e[0])+"</span><span><b>"+esc(e[1])+'</b><br><small class="muted">'+esc(e[4]||"")+"</small></span>"}).join("")+"</div></section>";
  var u=m.upd||{};h+='<section class="card" style="grid-column:span 3"><div class="ch"><h2>Marktupdate</h2></div><p style="margin:0;font-size:13px">'+esc(u.txt||"")+"</p>"+(u.eu?'<p style="margin:0;font-size:13px">'+esc(u.eu)+"</p>":"")+(u.trig?'<p class="note" style="margin:0">'+esc(u.trig)+"</p>":"")+"</section></div>";
  if(m.bot&&m.bot.length)h+='<details class="card"><summary style="cursor:pointer;font-weight:600">Bodensignale ('+m.bot.filter(function(b){return b[1]}).length+" von "+m.bot.length+' erfüllt)</summary><ul class="cl">'+m.bot.map(function(b){return chk(b[1],"<b>"+esc(b[0])+"</b>: "+esc(b[2]))}).join("")+'</ul><p class="note">Ab zwei erfüllten Signalen nach einer Stress- oder Abwärtsphase schaltet die Ampel auf „Boden in Bildung“.</p></details>';
  return h}

function depotPage(){fvLoad();var dp=load("screener-depot-v1",null),pos=dp&&Array.isArray(dp.pos)?dp.pos:[];
  var h='<div class="ch"><h1 class="serif" style="margin:0;font-size:32px">Depot</h1><span class="sub">Gespeichert nur in diesem Browser</span><a class="act btn" href="index.html">Positionen verwalten</a></div>';
  if(!pos.length)return h+'<section class="card wip"><h2 class="serif" style="margin:0">Noch keine Positionen</h2><p class="muted">Lege dein Depot auf der bisherigen Seite an. Es erscheint danach automatisch hier.</p><div class="pills" style="justify-content:center"><a class="btn" href="index.html">CSV vom Broker laden</a><a class="btn" href="index.html">Aktie hinzufügen</a></div><p class="note">Beides geht vorerst auf der bisherigen Seite im Reiter „Mein Depot“.</p></section>';
  var P=pos.map(function(p){var x=p.s?D.by[p.s]:null,v=p.q>0&&x&&x.pxe?Math.round(p.q*x.pxe*100)/100:(p.v||0);return{p:p,x:x,v:v,c:p.c||0}}),tot=P.reduce(function(a,q){return a+q.v},0),cost=P.reduce(function(a,q){return a+(q.c>0?q.c:0)},0),costV=P.reduce(function(a,q){return a+(q.c>0?q.v:0)},0),day=P.reduce(function(a,q){return a+(q.x&&q.x.p1d!=null?q.v-q.v/(1+q.x.p1d/100):0)},0);
  P.sort(function(a,b){return b.v-a.v});
  function t(l,v,s,c){return'<div class="kpi"><div class="l">'+l+'</div><div class="v n'+(c?" "+c:"")+'">'+v+'</div><div class="note n">'+s+"</div></div>"}
  h+='<div class="kpis4">'+t("Depotwert",num(tot,0)+" €",P.length+" Positionen")+t("Heute",(day>=0?"+":"−")+num(Math.abs(day),0)+" €",tot?pct(day/(tot-day)*100,2):"",cls(day))+
   t("Gewinn seit Kauf",cost?(costV-cost>=0?"+":"−")+num(Math.abs(costV-cost),0)+" €":"–",cost?pct((costV/cost-1)*100,1)+" auf "+num(cost,0)+" € Einstand":"Kein Einstand hinterlegt",cost?cls(costV-cost):"")+
   t("Größte Position",P[0]?num(P[0].v/tot*100,0)+" %":"–",P[0]?esc(P[0].x?P[0].x.n:P[0].p.n):"",P[0]&&P[0].v/tot>0.15?"mid":"")+"</div>";
  h+='<section class="card"><div class="ch"><h2>Positionen</h2></div><div class="tw" style="max-height:none;border:0"><table class="akt"><thead><tr><th class="firm">Unternehmen</th><th class="r">Wert</th><th class="r">Gewicht</th><th class="r">Heute</th><th class="r">Gewinn</th><th>Zone</th><th>Kurzfristig</th><th class="r">Score</th></tr></thead><tbody>'+
   P.map(function(q){var x=q.x,Z=x&&SB.fvS>=2?kzStat(x):null,g=q.c>0?(q.v/q.c-1)*100:null;return"<tr"+(x?' data-go="'+esc(x.s)+'"':"")+'><td class="firm">'+(x?'<a href="#aktie='+encodeURIComponent(x.s)+'"><b>'+esc(x.n)+"</b><small>"+esc(x.s)+"</small></a>":"<b>"+esc(q.p.n)+'</b><br><small class="muted">'+esc(q.p.t||"nicht im Screener")+"</small>")+'</td><td class="r n">'+num(q.v,0)+' €</td><td class="r n">'+num(q.v/tot*100,1)+' %</td><td class="r">'+(x?cell(x.p1d,1,"",1):"–")+'</td><td class="r">'+cell(g,1,"",1)+"</td><td>"+(Z?'<span class="pill '+(Z.c||"")+'" style="font-size:12px">'+esc(Z.t)+"</span>":"–")+"</td><td>"+(x&&x.kl?'<span class="lamp"><span class="dot '+({S:"green",D:"yellow",F:"red"}[x.kl[0]]||"")+'"></span>'+esc(x.kl[1])+"</span>":"–")+'</td><td class="r n">'+(x?num(x.tot,0):"–")+"</td></tr>"}).join("")+"</tbody></table></div></section>";
  function dist(f){var g={};P.forEach(function(q){var k=f(q);g[k]=(g[k]||0)+q.v});return Object.keys(g).map(function(k){return[k,g[k]/tot*100]}).sort(function(a,b){return b[1]-a[1]})}
  function bars(t,L){return'<section class="card s4"><div class="ch"><h2>'+t+'</h2></div><div class="bars">'+L.map(function(r){return'<div class="bar"><span>'+esc(r[0])+'</span><span class="bt"><i class="pos'+(r[1]>40?" warn":"")+'" style="left:0;width:'+Math.min(100,r[1]).toFixed(1)+'%"></i></span><span class="n">'+num(r[1],0)+" %</span></div>"}).join("")+"</div></section>"}
  h+='<div class="grid">'+bars("Branchen",dist(function(q){return q.x?(SEK[q.x.sec]||q.x.sec):"Sonstige"}))+bars("Regionen",dist(function(q){return q.x?region(q.x):"Sonstige"}))+bars("Einordnung",dist(function(q){return q.x?(q.x.su||"Neutral"):"nicht im Screener"}))+"</div>";
  h+='<p class="note">Werte wie auf der bisherigen Seite: Stückzahl × aktueller Kurs in Euro. Depot-Score, Risiken, Wertentwicklung und das Verwalten der Positionen stehen vorerst auf der <a href="index.html">bisherigen Seite</a>.</p>';
  return h}

function stand(){var u=D.updated,el=$("stand");if(!u||!el)return;var t=new Date(u),age=(Date.now()-t)/36e5;
  el.innerHTML='<span class="dot '+(age<=72?"green":"yellow")+'"></span><span class="tx">Stand '+t.toLocaleDateString("de-DE",{day:"2-digit",month:"2-digit"})+", "+t.toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"})+"</span>";
  el.title="Datenstand "+t.toLocaleString("de-DE")}

function get(f){return fetch(f+"?t="+Date.now()).then(function(r){if(!r.ok)throw new Error(f);return r.json()})}

shell();setArea();
window.addEventListener("hashchange",setArea);
get("data.json").then(function(d){D.all=d.stocks||[];D.all.forEach(function(x){D.by[x.s]=x});D.updated=d.updated;D.daily=d.mx||null;var y=D.daily;if(y&&y.light&&y.light.lb){$("mk").innerHTML='<span class="dot '+esc(y.light.c)+'"></span>Markt: '+esc(y.light.lb)}stand();setArea()}).catch(function(){$("main").innerHTML='<p class="empty">data.json konnte nicht geladen werden.</p>'});
get("changes.json").then(function(c){D.chg=c;render()}).catch(function(){});
})();
