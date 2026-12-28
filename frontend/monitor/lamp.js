(() => {
  const get=id=>document.getElementById(id);
  const editor=get('planDialog'), start=get('planStart'), stop=get('planStop');
  let plans=[],group,loaded=false,writing=false;
  const planFor=g=>plans.find(p=>p.tower===g);
  const automatic=i=>real&&planFor(i<4?'A':'B')?.enabled;
  function duration(a,b){
    const minute=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
    const n=(minute(b)-minute(a)+1440)%1440;
    return !a||!b||!n?'請設定不同時間':(b<a?'跨日 · ':'')+Math.floor(n/60)+' 小時 '+(n%60)+' 分';
  }
  function displayPlans(data){
    plans=data;loaded=true;
    for(const g of ['A','B']){
      const p=planFor(g);
      get('plan'+g).textContent=g+' 組 · '+(p?.enabled?p.start+' – '+(p.stop<p.start?'次日 ':'')+p.stop:'手動')+'　設定';
    }
    render();
  }
  async function fetchPlans(){
    try{displayPlans((await getData('/api/light-plan')).plans);}
    catch{for(const g of ['A','B'])get('plan'+g).textContent=g+' 組 · 點此重試';}
  }
  for(const g of ['A','B'])get('plan'+g).onclick=async()=>{
    if(!loaded)await fetchPlans();
    if(!loaded||editor.open)return;
    group=g;
    const p=planFor(g);
    get('planTitle').textContent=g+' 組 · 實體補光排程';
    get('planEnabled').value=String(p?.enabled||0);
    start.value=p?.start||'06:00';stop.value=p?.stop||'18:00';
    get('planError').textContent='';
    start.oninput();
    editor.showModal();
  };
  start.oninput=stop.oninput=()=>get('planHours').textContent=duration(start.value,stop.value);
  get('planCancel').onclick=()=>editor.close();
  editor.onclose=()=>get('planCode').value='';
  editor.oncancel=e=>{if(writing)e.preventDefault();};
  get('planForm').onsubmit=async e=>{
    e.preventDefault();
    if(writing||start.value===stop.value)return;
    writing=get('planSave').disabled=get('planCancel').disabled=true;
    try{
      const saved=await getData('/api/light-plan',{method:'POST',headers:{'Content-Type':'application/json',
        Authorization:'Bearer '+get('planCode').value.trim()},
        body:JSON.stringify({tower:group,enabled:get('planEnabled').value==='1',start:start.value,stop:stop.value})});
      revision++;displayPlans(saved.plans);editor.close();poll();
    }catch(err){get('planError').textContent=err.message;}
    finally{writing=get('planSave').disabled=get('planCancel').disabled=false;}
  };
  const dialog=get('lampDialog'), svg=get('dualFrame');
  const names=Array.from({length:8},(_,i)=>(i<4?'A':'B')+(i%4+1)+' '+['左前','右前','左後','右後'][i%4]);
  const tower=x=>`<g transform="translate(${x},0)">
    <path d="M-48 166L-35 202Q0 217 35 202L48 166" fill="url(#tank)" stroke="#a6cfdb"/>
    <ellipse cy="166" rx="49" ry="12" fill="#e1ebef"/>
    <ellipse cy="165" rx="36" ry="8" fill="#a0b1bb"/>
    <rect x="-28" y="57" width="56" height="111" rx="6" fill="url(#pipe)"/>
    <ellipse cy="57" rx="28" ry="8" fill="#f6fafc" stroke="#bccbd2"/>
    ${[82,110,138,163].map((y,i)=>`<g transform="translate(0,${y})">
      <path d="M-28 0Q0 9 28 0" fill="none" stroke="#91a6b1"/>
      ${(i%2?[0]:[-25,25]).map(a=>`<g transform="translate(${a},-10) rotate(${a})">
        <path d="M-10 -5L-8 5Q0 12 8 5L10 -5" fill="url(#pipe)"/>
        <ellipse cy="-5" rx="9" ry="5" fill="#183940" stroke="#ecf3f5" stroke-width="2"/></g>`).join('')}</g>`).join('')}
    </g>`;
  const rod=i=>{
    const x=[24,174,60,210,210,360,246,396][i],y=i%4<2?65:23;
    return `<g class="rod" id="rod${i}" role="button" tabindex="0" transform="translate(${x},${y})">
      <rect x="-15" y="-16" width="30" height="166" fill="transparent"/>
      <path d="M0 14V145" stroke="#927ba9" stroke-width="6" stroke-linecap="round"/>
      <rect x="-14" y="-13" width="28" height="21" rx="6" fill="#403754"/>
      <text y="2" text-anchor="middle" fill="white" font-size="14" font-weight="bold">${names[i].slice(0,2)}</text></g>`;
  };
  svg.innerHTML=`<defs>
    <linearGradient id="pipe"><stop stop-color="#98aeb9"/><stop offset=".35" stop-color="white"/><stop offset="1" stop-color="#b4c2cb"/></linearGradient>
    <linearGradient id="tank"><stop stop-color="#265d75"/><stop offset=".5" stop-color="#71b2c4"/><stop offset="1" stop-color="#2c5169"/></linearGradient>
</defs>
    <g fill="none" stroke="#81989d" stroke-width="5" stroke-linejoin="round">
      <path d="M12 52L52 12H406V178L366 220H12ZM52 12V178H406M52 178L12 220M406 12L366 52H12M366 52V220"/>
    </g>
    ${[2,3,6,7].map(rod).join('')}${tower(116)}${tower(302)}
    <path d="M12 52H366V220H12Z" fill="none" stroke="#cfdbdd" stroke-width="4"/>
    <path d="M12 52H366V220H12Z" fill="none" stroke="#61747c" stroke-width="2" stroke-dasharray="3 7"/>
    ${[0,1,4,5].map(rod).join('')}
    <g fill="#c4ebe0" text-anchor="middle" font-size="14"><text x="110" y="240">A 組 · 左塔</text><text x="301" y="240">B 組 · 右塔</text></g>`;
  // Offset the two central rails so both strips have independent hit targets.
  get('rod3').setAttribute('transform','translate(193,23)');
  get('rod4').setAttribute('transform','translate(226,65)');
  let real=false, preview=0, device=null, revision=0, sending=false, action;
  const buttons=names.map((name,i)=>{
    const btn=document.createElement('button'),g=get('rod'+i);
    btn.append(name,document.createElement('span'));
    get('strips').append(btn);
    btn.onclick=g.onclick=()=>toggle(i);
    g.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle(i);}};
    return btn;
  });
  const locked=()=>real&&(!device?.online||device.pending!=null||sending);
  function render(){
    const mask=real?device?.mask:preview;
    get('demoLamp').setAttribute('aria-pressed',!real);
    get('realLamp').setAttribute('aria-pressed',real);
    get('stripCount').textContent=mask==null?'狀態未知':(real?'輸出 ':'模擬 ')+(mask.toString(2).split('1').length-1)+' / 8';
    buttons.forEach((b,i)=>{
      const on=!!(mask&(1<<i)),g=get('rod'+i);
      const wait=real&&device?.pending!=null&&((device.pending^mask)&(1<<i));
      const state=wait?'待回報':mask==null?'未知':on?'已開':'已關';
      b.lastChild.textContent=(automatic(i)?'自動 · ':'')+state;b.disabled=!!(locked()||automatic(i));
      for(const el of [b,g]){
        if(mask==null)el.removeAttribute('aria-pressed');else el.setAttribute('aria-pressed',on);
      }
      g.setAttribute('aria-disabled',b.disabled);
      g.setAttribute('aria-label',names[i]+' '+state);
      const bar=g.querySelector('path');
      bar.setAttribute('stroke',wait?'#ffcf72':on?'#ff98ff':'#85739d');
      bar.style.filter=on?'drop-shadow(0 0 6px #ec65ff)':'none';
      g.querySelector('rect').setAttribute('fill',on?'#963abb':'#403754');
    });
    get('lampStatus').textContent=!real?'點燈條或下方按鈕單獨試燈。前後以面對雙塔為準。':
      !device?'正在取得狀態…':device.error?'連線失敗，正在重試。':!device.online?'UNO 燈控離線，請確認 Pi 與驅動模組。':
      device.pending!=null?'等待 UNO 回報，黃色代表切換中。':'已連線 · 顯示 UNO 輸出，未偵測實際亮度。';
  }
  async function poll(){
    if(!real||sending||document.hidden)return;
    const id=++revision;
    try{const next=await getData('/api/strips');if(id===revision){device=next;displayPlans(next.plans);}}
    catch{if(id===revision)device={error:true};}
    if(id===revision)render();
  }
  function toggle(i){
    if(locked()||automatic(i))return;
    if(!real){preview^=1<<i;render();return;}
    action={before:device.mask,mask:device.mask^(1<<i)};
    get('lampTitle').textContent=((action.mask&(1<<i))?'開啟 ':'關閉 ')+names[i]+' 燈條';
    get('lampError').textContent='';
    dialog.showModal();
  }
  get('lampForm').onsubmit=async e=>{
    e.preventDefault();
    if(sending)return;
    sending=true;revision++;
    get('sendLamp').disabled=get('cancelLamp').disabled=true;
    try{
      device=await getData('/api/strips',{method:'POST',headers:{'Content-Type':'application/json',
        Authorization:'Bearer '+get('lampCode').value.trim()},body:JSON.stringify(action)});
      dialog.close();
    }catch(err){get('lampError').textContent=err.message+' 請關閉後再確認狀態。';}
    finally{sending=false;get('sendLamp').disabled=get('cancelLamp').disabled=false;render();poll();}
  };
  get('cancelLamp').onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(sending)e.preventDefault();};
  dialog.onclose=()=>get('lampForm').reset();
  function mode(value){real=value;revision++;device=null;render();poll();}
  get('demoLamp').onclick=()=>mode(false);
  get('realLamp').onclick=()=>mode(true);
  document.addEventListener('visibilitychange',poll);
  setInterval(poll,3500);
  fetchPlans();
  render();
})();

