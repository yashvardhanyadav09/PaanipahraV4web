/* cctv.js - CCTV Vision Simulator page (scripted prototype, no API calls).
   Runs only on cctv.html. Element ids start with pp, styles live in cctv.css. */
(function(){
  /* ===== Settings ===== */
  const PHOTO_URL = "";      // e.g. "images/cooler_c1a.jpg" – puts a real photo behind the figures
  const STEP_MS   = 9000;    // time each scenario stays on screen

  const NS="http://www.w3.org/2000/svg", $=id=>document.getElementById(id);
  const SEV={ok:["#15803d","ALL CLEAR"],med:["#d97706","MEDIUM"],high:["#ea580c","HIGH"],crit:["#dc2626","CRITICAL"]};
  const OFF={x:1090,y:450};

  /* ===== Scenarios (scripted) ===== */
  const SCN=[
    {name:"Normal use",sev:"ok",
     people:[{i:0,x:405,y:332,p:"drink"},{i:1,x:450,y:415}],
     m:{people:2,dwell:7,wet:0.4,motion:0.12}, flag:[],
     title:"All clear at C-1A", rule:"2 students · 1 tap busy for 7 s · floor dry",
     action:"No alarm · status logged", banner:null,
     logic:["CCTV frame","Detector finds 2 people","All values under limits","Status: normal"]},
    {name:"Overcrowding",sev:"high",
     people:[{i:0,x:332,y:332,p:"drink"},{i:1,x:395,y:332,p:"drink"},{i:2,x:462,y:332,p:"drink"},{i:3,x:528,y:332,p:"drink"},
             {i:4,x:300,y:385},{i:5,x:375,y:392},{i:6,x:455,y:388},{i:7,x:545,y:398},{i:8,x:405,y:455},{i:9,x:510,y:465}],
     m:{people:10,dwell:9,wet:0.6,motion:0.35}, flag:[0,1,2,3,4,5,6,7,8,9], alarmKey:"people",
     title:"Overcrowding at C-1A", rule:"10 students near the cooler, limit is 6 (for 30 s)",
     action:"Sent to dashboard · suggest cooler C-1B (free)",
     banner:"OVERCROWDING · 10 students at cooler C-1A (limit 6)",
     logic:["CCTV frame","Detector finds 10 people","Count 10 > 6 for 30 s","Alarm + send students to C-1B"]},
    {name:"RO water misuse",sev:"med",
     people:[{i:0,x:465,y:332,p:"wash"},{i:1,x:370,y:410},{i:2,x:540,y:440}],
     m:{people:3,dwell:34,wet:1.8,motion:0.22}, flag:[0], alarmKey:"dwell",
     title:"RO water misuse (washing)", rule:"Tap 3 busy for 34 s with hands at the face · about 2.8 L wasted",
     action:"Sent to dashboard · RO usage marked",
     banner:"RO WATER MISUSE · tap 3 busy 34 s (normal drink ≈ 8 s)",
     logic:["CCTV frame","Person + hand position","Time at tap 34 s > 25 s","Alarm + log wasted water"]},
    {name:"Floor spillage",sev:"high",
     people:[{i:0,x:338,y:332,p:"drink"},{i:1,x:640,y:450}],
     m:{people:2,dwell:6,wet:14,motion:0.15}, flag:[], alarmKey:"wet", puddle:true,
     title:"Floor spillage · slip risk", rule:"14% of the floor zone is wet, limit is 8%",
     action:"Sent to dashboard · housekeeping informed",
     banner:"FLOOR SPILLAGE · 14% of floor wet near C-1A · slip risk",
     logic:["CCTV frame","Compare floor with clean frame","Wet area 14% > 8%","Alarm + clean-up request"]},
    {name:"Tussle",sev:"crit",
     people:[{i:1,x:340,y:332,p:"drink"},{i:3,x:432,y:425,p:"shakeA"},{i:4,x:482,y:430,p:"shakeB"}],
     m:{people:3,dwell:5,wet:0.5,motion:0.86}, flag:[3,4], alarmKey:"motion",
     title:"Tussle between students", rule:"2 students < 0.5 m apart, rough-motion score 0.86 > 0.70 for 3 s",
     action:"Duty teacher notified · snapshot saved (faces blurred)",
     banner:"TUSSLE DETECTED · 2 students at cooler C-1A · teacher alerted",
     logic:["CCTV frame","Detector tracks 2 close people","Motion 0.86 > 0.70 for 3 s","Critical alarm to duty teacher"]}
  ];

  /* ===== Build scene details ===== */
  const tiles=$("ppTiles");
  for(let x=-600;x<=1560;x+=110){const l=document.createElementNS(NS,"line");l.setAttribute("x1",480);l.setAttribute("y1",120);l.setAttribute("x2",x);l.setAttribute("y2",540);tiles.appendChild(l);}
  [322,350,385,428,480].forEach(y=>{const l=document.createElementNS(NS,"line");l.setAttribute("x1",0);l.setAttribute("x2",960);l.setAttribute("y1",y);l.setAttribute("y2",y);tiles.appendChild(l);});
  const taps=$("ppTaps");
  [340,400,460,520].forEach((x,k)=>{taps.insertAdjacentHTML("beforeend",
    `<rect x="${x-9}" y="208" width="18" height="12" rx="2" fill="#7c8794"/><rect x="${x-3}" y="219" width="6" height="16" fill="#6b7480"/>
     <rect x="${x-14}" y="203" width="28" height="5" rx="2" fill="#1f6fd1"/><text x="${x}" y="250" text-anchor="middle" font-size="10" fill="#3d4957" font-family="Arial">${k+1}</text>`);});
  if(PHOTO_URL){$("ppArt").style.display="none";const im=$("ppPhoto");im.setAttribute("href",PHOTO_URL);im.style.display="";}

  /* ===== People ===== */
  const sc=y=>0.55+(y-300)/240*0.75;
  const ppl=$("ppPeople"), persons=[];
  for(let i=0;i<10;i++){
    const shirt=["#ffffff","#eaf2ff","#f7f7f7","#e6eefb"][i%4], skin=["#c68a5b","#b07246","#d39b6b","#a5683f"][i%4], hair="#1c1816";
    const girl=i%3===1;
    const legs=girl?`<path d="M-24,-82 L24,-82 L30,-42 L-30,-42Z" fill="#1d2f5c"/><rect x="-15" y="-42" width="10" height="40" fill="${skin}"/><rect x="5" y="-42" width="10" height="40" fill="${skin}"/>`
                   :`<rect x="-18" y="-82" width="15" height="82" rx="3" fill="#24345f"/><rect x="3" y="-82" width="15" height="82" rx="3" fill="#24345f"/>`;
    const g=document.createElementNS(NS,"g");g.setAttribute("class","pp-person");g.style.opacity=0;
    g.innerHTML=`<ellipse cx="0" cy="2" rx="30" ry="7" fill="#000" opacity=".2"/><g class="pp-body">${legs}
      <rect x="-20" y="-5" width="17" height="7" rx="3" fill="#111"/><rect x="3" y="-5" width="17" height="7" rx="3" fill="#111"/>
      <g class="armsDown"><rect x="-35" y="-148" width="12" height="64" rx="6" fill="${shirt}" stroke="#c9d2de"/><g class="armR"><rect x="23" y="-148" width="12" height="64" rx="6" fill="${shirt}" stroke="#c9d2de"/></g>
        <g class="armUpR"><rect x="23" y="-196" width="12" height="52" rx="6" fill="${shirt}" stroke="#c9d2de"/><circle cx="29" cy="-198" r="6" fill="${skin}"/></g></g>
      <g class="armsUp"><rect x="-35" y="-200" width="12" height="56" rx="6" fill="${shirt}" stroke="#c9d2de"/><rect x="23" y="-200" width="12" height="56" rx="6" fill="${shirt}" stroke="#c9d2de"/>
        <circle cx="-29" cy="-202" r="6" fill="${skin}"/><circle cx="29" cy="-202" r="6" fill="${skin}"/></g>
      <rect x="-25" y="-153" width="50" height="76" rx="10" fill="${shirt}" stroke="#c9d2de"/>
      <rect x="-25" y="-90" width="50" height="7" fill="#24345f"/>
      <g class="pp-head"><rect x="-7" y="-160" width="14" height="10" fill="${skin}"/><circle cx="0" cy="-174" r="19" fill="${hair}"/>
        <ellipse cx="-19" cy="-172" rx="3.5" ry="6" fill="${skin}"/><ellipse cx="19" cy="-172" rx="3.5" ry="6" fill="${skin}"/>
        ${girl?`<path d="M-12,-160 Q0,-140 12,-160" stroke="${hair}" stroke-width="9" fill="none"/>`:""}</g></g>`;
    ppl.appendChild(g);persons.push({g,x:OFF.x,y:OFF.y});
    place(persons[i],OFF.x,OFF.y,0);
  }
  function place(p,x,y,op){p.x=x;p.y=y;p.g.style.transform=`translate(${x}px,${y}px) scale(${sc(y)})`;p.g.style.opacity=op;}

  /* ===== UI helpers ===== */
  const steps=$("ppSteps");
  SCN.forEach((s,k)=>{const b=document.createElement("span");b.className="step";b.textContent=(k+1)+". "+s.name;b.onclick=()=>go(k);steps.appendChild(b);});
  let nextT=0, cur=-1, playing=true, timers=[], sound=true, alarms=0, clockBase=new Date(); clockBase.setHours(10,42,5,0);
  const cur_m={people:0,dwell:0,wet:0,motion:0}, LIM={people:6,dwell:25,wet:8,motion:0.7}, MAX={people:12,dwell:40,wet:20,motion:1};
  const later=(ms,f)=>timers.push(setTimeout(f,ms));
  const fmt=(k,v)=>k==="motion"?v.toFixed(2):k==="wet"?v.toFixed(1):Math.round(v);
  function setMetric(k,v){cur_m[k]=v;$("v"+k[0].toUpperCase()+k.slice(1)).textContent=fmt(k,v);
    const m=$("m"+k[0].toUpperCase()+k.slice(1));m.querySelector(".bar span").style.width=Math.min(100,v/MAX[k]*100)+"%";m.classList.toggle("alert",v>LIM[k]);}
  function tweenMetrics(to,ms){const from={...cur_m},t0=performance.now();
    (function f(t){const a=Math.min(1,(t-t0)/ms);for(const k in to)setMetric(k,from[k]+(to[k]-from[k])*a);if(a<1&&!stale)requestAnimationFrame(f);})(t0);}
  let stale=false;
  function status(sev,text){const c=SEV[sev][0],el=$("ppStatus");el.style.color=c;el.style.background=c+"18";$("ppStatusText").textContent=text;}
  function clock(){const d=new Date(clockBase.getTime()+(performance.now()|0));
    $("ppClock").textContent=d.toLocaleDateString("en-GB")+"  "+d.toTimeString().slice(0,8);}
  setInterval(clock,500);clock();
  function simTime(){return new Date(clockBase.getTime()+(performance.now()|0)).toTimeString().slice(0,8);}
  function beep(sev){if(!sound)return;try{const A=beep.ctx||(beep.ctx=new (window.AudioContext||window.webkitAudioContext)());if(A.state!=="running")return;
    const n=sev==="crit"?3:2;for(let k=0;k<n;k++){const o=A.createOscillator(),g=A.createGain();o.frequency.value=sev==="crit"?1040:880;o.type="square";
    g.gain.value=.05;o.connect(g);g.connect(A.destination);o.start(A.currentTime+k*.25);o.stop(A.currentTime+k*.25+.15);}}catch(e){}}

  function drawBoxes(s,alarm){
    const bx=$("ppBoxes");bx.innerHTML="";const col=alarm?SEV[s.sev][0]:"#36d1ff";
    s.people.forEach(p=>{const k=sc(p.y),w=78*k,h=(p.p==="wash"||p.p==="drink"?222:200)*k,flag=alarm&&s.flag.includes(p.i),c=flag?col:"#36d1ff";
      const conf=(0.86+((p.i*37)%12)/100).toFixed(2);
      bx.insertAdjacentHTML("beforeend",`<g class="box"><rect x="${p.x-w/2}" y="${p.y-h}" width="${w}" height="${h+6}" fill="none" stroke="${c}" stroke-width="${flag?3:2}"/>
        <rect x="${p.x-w/2}" y="${p.y-h-17}" width="${w>=80?w:40}" height="17" fill="${c}"/><text x="${p.x-w/2+4}" y="${p.y-h-4}" fill="#001">${w>=80?"person ":""}${conf}</text></g>`);});
    if(s.name==="RO water misuse"){const p=s.people[0],k=sc(p.y);
      bx.insertAdjacentHTML("beforeend",`<g class="box"><rect x="${p.x+40*k}" y="${p.y-150*k}" width="98" height="24" rx="4" fill="${alarm?SEV.med[0]:"#0b2a55"}"/><text id="ppDwellTag" x="${p.x+40*k+8}" y="${p.y-150*k+16}" fill="#fff">at tap ${Math.round(cur_m.dwell)} s</text></g>`);}
    if(s.puddle&&alarm){bx.insertAdjacentHTML("beforeend",`<g class="box"><rect x="305" y="338" width="280" height="68" fill="none" stroke="${SEV.high[0]}" stroke-width="3" stroke-dasharray="8 4"/>
      <rect x="305" y="406" width="150" height="17" fill="${SEV.high[0]}"/><text x="310" y="419" fill="#fff">wet floor 14%</text></g>`);}
    if(s.name==="Tussle"&&alarm){bx.insertAdjacentHTML("beforeend",`<g class="box"><rect x="392" y="${425-215*sc(428)}" width="132" height="${215*sc(428)+12}" fill="none" stroke="${SEV.crit[0]}" stroke-width="4"/>
      <rect x="528" y="290" width="112" height="20" fill="${SEV.crit[0]}"/><text x="535" y="305" fill="#fff">TUSSLE · 0.86</text></g>`);}
  }

  function logAlarm(s){
    const L=$("ppLog");if(L.querySelector(".empty"))L.innerHTML="";
    const [c,lab]=SEV[s.sev],li=document.createElement("li");li.style.borderLeftColor=c;
    li.innerHTML=`<div class="t"><span>${s.title}</span><span class="chip" style="background:${c}">${lab}</span></div>
      <div class="r">${simTime()} · CAM-01 · ${s.rule}</div><div class="a" style="color:#64748b">Sending…</div>`;
    L.prepend(li);while(L.children.length>8)L.lastChild.remove();
    if(s.sev!=="ok"){alarms++;$("ppCount").textContent=alarms;}
    later(900,()=>{const a=li.querySelector(".a");a.style.color=c==="#15803d"?"#15803d":"#1e3a8a";a.textContent="✓ "+s.action;});
  }

  function go(k){
    timers.forEach(clearTimeout);timers=[];stale=true;requestAnimationFrame(()=>stale=false);
    cur=(k+SCN.length)%SCN.length;const s=SCN[cur];
    [...steps.children].forEach((b,j)=>b.classList.toggle("act",j===cur));
    $("ppLogic").innerHTML=["Input","AI model","Rule check","Action"].map((h,j)=>`<div class="lg" id="lg${j}"><small>${h}</small><b>${s.logic[j]}</b></div>`).join("");
    $("ppBanner").classList.remove("show");$("ppBoxes").innerHTML="";
    status("ok","Analysing: "+s.name.toLowerCase()+"…");$("ppStatus").style.color="#1d4ed8";$("ppStatus").style.background="#e8effc";
    $("zFloor").setAttribute("opacity",s.puddle?1:0);
    // puddle
    const pd=$("ppPuddle");
    if(s.puddle){let t0=performance.now();(function g(t){const a=Math.min(1,(t-t0)/2600);pd.setAttribute("rx",135*a);pd.setAttribute("ry",30*a);if(a<1&&cur===SCN.indexOf(s))requestAnimationFrame(g);})(t0);}
    else{pd.setAttribute("rx",0);pd.setAttribute("ry",0);}
    // people
    const used=new Set(s.people.map(p=>p.i));
    persons.forEach((p,i)=>{if(!used.has(i)){p.g.setAttribute("class","pp-person");place(p,OFF.x,p.y>0?OFF.y:OFF.y,0);}});
    s.people.forEach(q=>{const p=persons[q.i];p.g.setAttribute("class","pp-person "+(q.p||""));place(p,q.x,q.y,1);});
    [...persons].sort((a,b)=>a.y-b.y).forEach(p=>ppl.appendChild(p.g));
    // timeline
    const lit=j=>{const e=$("lg"+j);if(e)e.classList.add("lit");};
    lit(0);
    later(1400,()=>{lit(1);drawBoxes(s,false);tweenMetrics(s.m,s.name==="RO water misuse"?2600:1800);});
    if(s.name==="RO water misuse"){const iv=setInterval(()=>{const t=$("ppDwellTag");if(t)t.textContent="at tap "+Math.round(cur_m.dwell)+" s";},100);timers.push(iv);later(6000,()=>clearInterval(iv));}
    later(3400,()=>{lit(2);
      later(500,()=>{lit(3);
        if(s.sev==="ok"){status("ok","All clear · cooler C-1A normal");logAlarm(s);return;}
        drawBoxes(s,true);const [c]=SEV[s.sev];
        const b=$("ppBanner");b.style.background=c;$("ppBannerText").textContent=s.banner;b.classList.add("show");
        status(s.sev,"ALARM · "+s.title);logAlarm(s);beep(s.sev);});});
    clearTimeout(nextT);if(playing)nextT=setTimeout(()=>go(cur+1),STEP_MS);
  }

  $("ppPlay").onclick=function(){playing=!playing;this.textContent=playing?"❚❚ Pause":"▶ Play";this.classList.toggle("primary",playing);clearTimeout(nextT);if(playing)nextT=setTimeout(()=>go(cur+1),3000);};
  $("ppNext").onclick=()=>go(cur+1);
  $("ppPrev").onclick=()=>go(cur-1);
  $("ppZoneBtn").onclick=function(){const on=this.classList.toggle("on");["zTap","zQueue"].forEach(z=>$(z).style.opacity=on?1:0);};
  $("ppSound").onclick=function(){sound=!sound;this.textContent=sound?"🔊 Sound on":"🔇 Sound off";this.classList.toggle("on",sound);unlock();if(sound)beep("med");};

  /* Sound is on by default, but browsers only allow audio after the first click or key press on the page.
     Until then a small prompt is shown over the CCTV view. */
  function unlock(){
    try{const A=beep.ctx||(beep.ctx=new (window.AudioContext||window.webkitAudioContext)());
      if(A.state!=="running")A.resume();
      A.onstatechange=showPrompt;}catch(e){}
    showPrompt();
  }
  function showPrompt(){const p=$("ppAudioTip");if(!p)return;
    const ok=beep.ctx&&beep.ctx.state==="running";p.classList.toggle("show",sound&&!ok);}
  ["pointerdown","keydown","touchstart"].forEach(ev=>document.addEventListener(ev,unlock,{passive:true}));
  try{beep.ctx=new (window.AudioContext||window.webkitAudioContext)();beep.ctx.onstatechange=showPrompt;}catch(e){}
  showPrompt();
  go(0);
})();
