(() => {
  const byId = id => document.getElementById(id);
  const dialog = byId('calendar');
  const taipei = new Intl.DateTimeFormat('sv-SE', {
    timeZone:'Asia/Taipei', year:'numeric', month:'2-digit', day:'2-digit'
  });
  const weeks = '日一二三四五六';
  const characters = {};
  for (const pair of (
    '闰閏 腊臘 龙龍 马馬 鸡雞 猪豬 节節 阳陽 头頭 惊驚 蛰蟄 谷穀 满滿 种種 处處 ' +
    '开開 绘繪 齐齊 斋齋 庙廟 灶灶 谢謝 订訂 纳納 问問 归歸 宁寧 帐帳 进進 坟墳 启啟 钻鑽 寿壽 殓殮 ' +
    '门門 动動 竖豎 坏壞 补補 盖蓋 厕廁 仓倉 涂塗 桥橋 筑築 扫掃 饰飾 墙牆 挂掛 财財 买買 车車 产產 佣傭 ' +
    '货貨 机機 经經 络絡 酝醞 酿釀 铸鑄 渔漁 结結 网網 养養 习習 艺藝 学學 发髮 见見 贵貴 针針 ' +
    '猎獵 会會 亲親 医醫 词詞 讼訟 库庫 疗療 诸諸 馀餘 丧喪 断斷 蚁蟻 无無 东東'
  ).split(' ')) characters[pair[0]] = pair[1];

  function traditional(text) {
    return Array.from(text, char => characters[char] || char).join('');
  }

  function lunarDate(lunar) {
    return traditional(lunar.getMonthInChinese()+'月'+lunar.getDayInChinese());
  }

  function termText(lunar) {
    const next = lunar.getNextJieQi(true);
    const date = next.getSolar();
    const current = lunar.getJieQi() ? '今日節氣 ' + lunar.getJieQi() : lunar.getPrevJieQi(true).getName()+'期間';
    return traditional(current+' · '+date.getMonth()+'/'+date.getDay()+' '+next.getName());
  }

  function dateText(lunar) {
    return traditional(lunar.getYearInGanZhi()+'年 · '+lunarDate(lunar));
  }

  let today;
  let selected;
  const photos = new Map();
  const published = new Map();
  const uploads = new Map();
  const paired=new Map();
  // Pixel counts per 360×480 view. Rebuild with cloud/lettuce_archive.py.
  // Notion columns 1–2 are A (right), 3–4 B (left). Later dates follow the same camera sequence.
  const archive={
    '2026-12-09':[92, 15, 2, 0],
    '2026-12-11':[19, 11, 51, 0],
    '2026-12-12':[22, 0, 58, 0],
    '2026-12-13':[37, 0, 101, 0],
    '2026-12-14':[39, 0, 85, 0],
    '2026-12-15':[43, 0, 88, 0],
    '2026-12-16':[32, 0, 100, 0],
    '2026-12-18':[14, 0, 12, 2],
    '2026-12-21':[0, 0, 0, 0],
    '2026-12-22':[0, 0, 48, 0],
    '2026-12-23':[21, 0, 187, 21],
    '2026-12-24':[2, 0, 216, 17],
    '2026-12-25':[0, 0, 163, 13],
    '2026-12-26':[20, 0, 170, 28],
  };
  const sourceLabel=day=>day<='2026-12-12'?'依 Notion 欄位分組':'公開相簿 · 依相同拍攝角度推定分組';
  const shoot=n=>n==null?'訊號不足':(n*100).toFixed(3)+'%';
  function archiveResult(day,sets){
    const pixels=archive[day];
    if(!pixels||!sets.every((urls,i)=>urls.length===2&&urls.every((src,j)=>src==='/garden-'+day+'-'+(i*2+j+1)+'.jpg')))return null;
    return [0,2].map(i=>{
      const hits=pixels[i]+pixels[i+1];
      return hits<10?null:{cover:hits/(2*360*480)};
    });
  }
  function describe(day,results,prior){
    const [a,b]=results.map(r=>r?.cover);
    let summary=sourceLabel(day)+'\nA 組（右側） '+shoot(a)+'　 B 組（左側） '+shoot(b);
    if(a!=null&&b!=null)summary+='\n'+(a===b?'兩組可見占比相同。':(a>b?'A':'B')+' 組可見占比較高，相差 '+(100*Math.abs(a-b)).toFixed(3)+' 個百分點。');
    if(prior){
      const changes=results.map((r,i)=>{
        if(!r||!prior.ai[i])return '';
        const diff=(r.cover-prior.ai[i].cover)*100;
        return (i?'B':'A')+' 組 '+(diff>0?'+':'')+diff.toFixed(3);
      }).filter(Boolean);
      if(changes.length)summary+='\n較 '+prior.day.slice(5)+'，'+changes.join('、')+' 個百分點。';
    }
    return summary;
  }
  let comparisonVersion=0;
  const pairKey=(key,views,g)=>[batchOf(key),key,views,g].join('/');
  async function compareDay(key){
    const version=++comparisonVersion;
    const views=[2,1,4].find(n=>['A','B'].some(g=>paired.has(pairKey(key,n,g))))||2;
    const panel=byId('compareResult'), thumbs=byId('pairThumbs');
    const getPair=day=>['A','B'].map(g=>paired.get(pairKey(day,views,g))?.urls||[]);
    const sets=getPair(key);
    byId('pairGuide').textContent=key+' · A、B 各兩張，共四張。'+(views===2?'兩組請採相同角度及順序。':'目前顯示舊紀錄，每組 '+views+' 張。新比較需兩組各上傳兩張。');
    thumbs.replaceChildren();
    for(const [i,urls] of sets.entries()){
      const group=i?'B':'A';
      byId('upload'+group).disabled=key>taipei.format(new Date());
      byId('upload'+group).textContent=(urls.length?'重新上傳 ':'＋ ')+group+' 組';
      const col=document.createElement('div');
      for(const [j,src] of urls.entries()){
        const a=document.createElement('a'),img=new Image();
        a.href=src;a.target='_blank';a.rel='noopener';img.src=src;
        img.alt=group+' 組 '+(views===2?'第 '+(j+1)+' 張':views===1?'俯視':['左前','右前','左後','右後'][j]);a.append(img);col.append(a);
      }
      thumbs.append(col);
    }
    if(sets.some(s=>s.length!==views)){
      panel.textContent='等待 '+['A','B'].filter((_,i)=>sets[i].length!==views).join('、')+' 組照片。未標組別的照片不列入比較。';return;
    }
    const historic=archiveResult(key,sets);
    if(historic){
      const prev=Object.keys(archive).filter(d=>d<key).pop();
      const ai=prev&&archiveResult(prev,getPair(prev));
      byId('pairGuide').textContent=key+' · A 組右側 / B 組左側 · 各兩張';
      panel.textContent='AI 可見幼苗占比（低信心）\n'+describe(key,historic,ai?{day:prev,ai}:null)+'\n拍攝距離與光線會影響結果，無法推算株高或健康狀況。';
      return;
    }
    panel.textContent='正在比對兩組照片…';
    try{
      const result=await window.measurePair(sets,views);
      if(version!==comparisonVersion)return;
      const [a,b]=result;
      const prior=[...paired.keys()].map(k=>k.split('/')[1]).filter(day=>day<key&&batchOf(day)===batchOf(key)&&!archiveResult(day,getPair(day))&&getPair(day).every(s=>s.length===views)).sort().pop();
      panel.replaceChildren();
      const line=text=>{const p=document.createElement('p');p.textContent=text;panel.append(p);};
      const delta=x=>(x>0?'+':'')+(x*100).toFixed(1);
      const table=document.createElement('table');
      for(const [label,field] of [['影像指標',''],['植株覆蓋率','cover'],['葉片綠色比','green'],['葉片偏黃比','yellow']]){
        const tr=table.insertRow();tr.insertCell().textContent=label;
        result.forEach((r,i)=>tr.insertCell().textContent=field?(100*r[field]).toFixed(1)+'%':(i?'B 組':'A 組'));
      }
      line('AI 比較 · '+key);panel.append(table);
      const gap=a.cover-b.cover;
      line(Math.abs(gap)<.0005?'兩組覆蓋率相近。':(gap>0?'A':'B')+' 組覆蓋率較高，相差 '+(100*Math.abs(gap)).toFixed(1)+' 個百分點。');
      if(Math.max(a.yellow,b.yellow)>.15)line('偏黃區域較多，請核對葉色、補光色偏與背景。');
      if(!prior){line('累積兩天同批、同角度組合的照片後可比較變化。');return;}
      try{
        const old=await window.measurePair(getPair(prior),views);
        if(version!==comparisonVersion)return;
        line('相較 '+prior+'，覆蓋率變化為 A 組 '+delta(a.cover-old[0].cover)+'、B 組 '+delta(b.cover-old[1].cover)+' 個百分點。');
      }catch{if(version===comparisonVersion)line('前次照片無法可靠辨識，僅顯示當日比較。');}
    }catch(e){if(version===comparisonVersion)panel.textContent=e.message;}
  }
  const trend=byId('trendDialog'), endInput=byId('trendEnd');
  const fields={cover:'植株覆蓋率',green:'葉片綠色比',yellow:'葉片偏黃比'};
  const colors=['#08786b','#8b4ab9'];
  const percent=n=>n==null?'—':(n*100).toFixed(1)+'%';
  const hours=n=>n==null?'—':n===0?'0':n<36?'<0.01':(n/3600).toFixed(2);
  const dayOffset=(end,n)=>new Date(Date.parse(end)+86400000*n).toISOString().slice(0,10);
  let trendData=[],field='cover',focus=0,run=0,dimensions={},info='';
  let archiveMode=false;
  const display=n=>archiveMode&&n!=null?shoot(n):percent(n);
  function plot(id,light){
    const box=byId(id), w=Math.max(260,box.clientWidth||330),h=light?148:184;
    const bottom=h-27, count=trendData.length, step=(w-51)/count;
    const scale=light?24:archiveMode?Math.max(.04,Math.ceil(Math.max(...trendData.flatMap(r=>r.ai.map(a=>a?.cover||0)))*2500)*.04):100;
    const x=i=>39+(i+.5)*step, y=v=>bottom-(bottom-14)*v/scale;
    dimensions[id]={step,w};
    const ticks=light?[0,6,12,18,24]:[0,1,2,3,4].map(i=>+(scale*i/4).toFixed(2));
    let svg='<svg role="img" aria-label="'+(light?'每日補光小時':archiveMode?'可見幼苗占比':fields[field])+'" viewBox="0 0 '+w+' '+h+'" font-size="12" fill="#48655e">';
    for(const t of ticks)svg+='<path stroke="#d9e7e2" d="M39 '+y(t)+'H'+(w-10)+'"/><text x="34" y="'+(y(t)+4)+'" text-anchor="end">'+t+(light?'':'%')+'</text>';
    svg+='<rect x="'+(x(focus)-step/2)+'" y="8" width="'+step+'" height="'+(bottom-8)+'" fill="#185c4e" opacity=".07"/>';
    const labels=Math.min(count,Math.max(3,Math.floor((w-55)/61)));
    for(let j=0;j<labels;j++){
      const k=Math.round(j*(count-1)/(labels-1));
      svg+='<text x="'+Math.min(w-21,x(k))+'" y="'+(h-7)+'" text-anchor="middle">'+trendData[k].day.slice(5).replace('-','/')+'</text>';
    }
    let any=false;
    colors.forEach((color,g)=>{
      let last=null;
      trendData.forEach((row,i)=>{
        const val=light?row.light?.[g?'b':'a']:row.ai[g]?.[field];
        if(val==null){last=null;return;}
        any=true;
        const px=x(i),py=y(light?val/3600:val*100);
        if(light){
          const width=Math.min(17,step*.36);
          svg+='<rect rx="1" fill="'+color+'" x="'+(px+(g ? .5 : -width-.5))+'" y="'+Math.min(bottom-1,py)+'" width="'+width+'" height="'+Math.max(1,bottom-py)+'"/>';
        }else{
          if(last)svg+='<path stroke="'+color+'" stroke-width="2.5" fill="none" '+(g?'stroke-dasharray="5 3"':'')+' d="M'+last+' L'+px+' '+py+'"/>';
          last=px+' '+py;
          svg+=g?'<rect x="'+(px-3)+'" y="'+(py-3)+'" width="6" height="6" fill="'+color+'"/>':
            '<circle cx="'+px+'" cy="'+py+'" r="4" fill="'+color+'"/>';
        }
      });
    });
    box.innerHTML=svg+'</svg>'+(!any?'<span>'+(light?'這段期間尚無連續燈控回報':'尚無可用的分組分析')+'</span>':'');
  }
  function paintTrend(){
    if(!trendData.length)return;
    plot('growthPlot',false);plot('lightPlot',true);
    const row=trendData[focus],l=row.light;
    const gallery=byId('trendPhotos');
    gallery.replaceChildren();
    if(row.sets)row.sets.forEach((urls,i)=>{
      const col=document.createElement('div');
      const group=(i?'B':'A')+' 組'+(row.historic?(i?' · 左側':' · 右側'):'');
      const title=document.createElement('strong');title.textContent=group;col.append(title);
      for(const src of urls){
        const link=document.createElement('a'),img=document.createElement('img');
        link.href=src;link.target='_blank';link.rel='noopener';
        img.src=src;img.alt=row.day+' '+group;
        link.append(img);col.append(link);
      }
      gallery.append(col);
    });
    const prev=trendData.slice(0,focus).reverse().find(r=>r.historic);
    byId('trendFocus').textContent=row.historic?row.day+' · AI 可見幼苗占比\n'+describe(row.day,row.ai,prev)+
      (l?'\n補光 A '+hours(l.a)+' / B '+hours(l.b)+' 小時':'\n無補光回報'):row.day+' · '+(archiveMode?'可見幼苗占比':fields[field])+' / 補光小時\n'+
      ['A','B'].map((g,i)=>g+' 組　'+percent(row.ai[i]?.[field])+'　/　'+hours(l?.[i?'b':'a'])+' 小時').join('\n')+
      '\n'+(l?'可核對 '+hours(l.tracked)+' 小時'+(l.tracked<86400?'（非全天）':''):'沒有燈控回報')+(row.note?'\n'+row.note:'');
    const table=byId('trendRows');
    table.replaceChildren();
    for(let i=trendData.length-1;i>=0;i--){
      const r=trendData[i],tr=table.insertRow();
      if(i===focus)tr.className='active';
      for(const v of [r.day.slice(5),...r.ai.map(a=>display(a?.[field])),hours(r.light?.a),hours(r.light?.b),hours(r.light?.tracked)])tr.insertCell().textContent=v;
      tr.onclick=()=>{focus=i;paintTrend();byId('trendFocus').scrollIntoView({block:'center'});};
    }
  }
  function selectDate(i){
    focus=Math.max(0,Math.min(trendData.length-1,i));paintTrend();
  }
  for(const id of ['growthPlot','lightPlot']){
    byId(id).onclick=e=>{
      if(!dimensions[id])return;
      const rect=byId(id).getBoundingClientRect(),{step,w}=dimensions[id];
      selectDate(Math.floor(((e.clientX-rect.left)*w/rect.width-39)/step));
    };
  }
  for(const button of byId('trendTabs').querySelectorAll('button'))button.onclick=()=>{
    field=button.dataset.field;
    for(const b of byId('trendTabs').querySelectorAll('button'))b.setAttribute('aria-pressed',b===button);
    paintTrend();
  };
  const planLabel=p=>{
    if(!p?.enabled)return '手動';
    const minute=s=>Number(s.slice(0,2))*60+Number(s.slice(3));
    return ((minute(p.stop)-minute(p.start)+1440)%1440/60).toFixed(2)+' 小時';
  };
  async function drawTrend(){
    if(!endInput.reportValidity())return;
    const token=++run, end=endInput.value, batch=+byId('trendBatch').value,views=+byId('trendViews').value;
    const count=+byId('trendSpan').value;
    await albumReady;
    if(token!==run)return;
    trendData=Array.from({length:count},(_,i)=>({day:dayOffset(end,i-count+1),ai:[null,null]}));
    focus=count-1;
    byId('trendRange').textContent=trendData[0].day.slice(5)+' 至 '+end.slice(5);
    byId('trendInfo').textContent='讀取照片與燈控紀錄…';
    byId('trendCsv').disabled=true;
    byId('planNote').textContent='';
    paintTrend();
    const [photosResult,lights]=await Promise.allSettled([getData('/api/photos'),getData('/api/light-hours')]);
    if(token!==run)return;
    if(photosResult.status==='fulfilled')addUploads(photosResult.value);
    const lightMap=new Map((lights.value?.days||[]).map(r=>[r.day,r]));
    info=(photosResult.status==='rejected'?'相簿更新失敗。':'')+(lights.status==='rejected'?'燈控紀錄讀取失敗。':'');
    if(lights.value)byId('planNote').textContent='目前每日排程 · '+['A','B'].map(g=>g+' '+planLabel(lights.value.plans.find(p=>p.tower===g))).join('、')+'。圖中只採計控制板回報。';
    const jobs=[];
    for(const row of trendData){
      row.light=lightMap.get(row.day);
      const sets=['A','B'].map(g=>paired.get([batch,row.day,views,g].join('/'))?.urls||[]);
      if(sets.some(s=>s.length)){
        row.sets=sets;
        const result=batch===2&&archiveResult(row.day,sets);
        if(result){row.ai=result;row.historic=true;}
        jobs.push({row,sets});
      }
    }
    archiveMode=jobs.some(j=>j.row.historic);

    byId('trendTabs').hidden=archiveMode;
    byId('archiveNote').hidden=!archiveMode;
    if(archiveMode){
      field='cover';
      for(const b of byId('trendTabs').querySelectorAll('button'))b.setAttribute('aria-pressed',b.dataset.field===field);
      byId('archiveNote').textContent='可見幼苗占比 · A 右側 / B 左側。AI 估算兩張照片中網盆附近的幼苗像素占全圖比例，取平均。兩張合計不足 10 像素留白。光線與構圖影響大，僅供低信心參考。點圖查看照片。';
    }
    paintTrend();
    let pairedDays=0;
    for(const [index,{row,sets}] of jobs.reverse().entries()){
      byId('trendInfo').textContent='分析分組照片 '+(index+1)+' / '+jobs.length;
      const both=sets.every(s=>s.length===views);
      try{
        if(archiveMode){
          if(!row.historic)row.note='一般植株分析與幼苗指標不同，請至農民曆查閱。';
        }else if(both)row.ai=await window.measurePair(sets,views);
        else {
          const i=sets[0].length?0:1;
          try{row.ai[i]=(await window.measurePair([sets[i]],views))[0];}
          catch(e){throw new Error(i?e.message.replace(/^A 組/,'B 組'):e.message);}
          row.note='缺少 '+(i?'A':'B')+' 組照片';
        }
      }catch(err){row.note=err.message;}
      if(token!==run)return;
      if(row.ai.every(Boolean))pairedDays++;
      if(index===0)focus=trendData.indexOf(row);
      if(index%4===0)paintTrend();
    }
    byId('trendInfo').textContent=info+'共 '+pairedDays+' 天兩組可比較。'+(!jobs.length?'請在農民曆分別上傳 A、B 組照片。':'')+'「—」表示無可用資料。';
    byId('trendCsv').disabled=false;
    paintTrend();
  }
  function openTrend(batch,day){
    endInput.max=taipei.format(new Date());
    endInput.value=day>endInput.max?endInput.max:day;
    byId('trendBatch').value=String(batch||3);
    byId('trendViews').value=String([2,1,4].find(n=>['A','B'].some(g=>paired.has([batch,day,n,g].join('/'))))||2);
    if(batch===2)byId('trendSpan').value='30';
    trend.showModal();trend.scrollTop=0;return drawTrend();
  }
  byId('lettuceTrend').onclick=()=>openTrend(2,'2026-12-26');
  byId('localAnalysis').onclick=()=>{
    trend.close();
    if(dialog.open)dialog.close();
    byId('phoneHome').click();
    document.body.classList.add('analysisOnly');
    byId('singlePlant').open=true;
    byId('singlePlant').scrollIntoView({block:'start'});
  };
  byId('openTrend').onclick=()=>openTrend(3,taipei.format(new Date()));
  byId('compareTrend').onclick=()=>openTrend(batchOf(selected.toYmd()),selected.toYmd());
  byId('trendBatch').onchange=()=>{
    const batch=+byId('trendBatch').value;
    if(batch===2)byId('trendSpan').value='30';
    const latest=[...paired.keys()].map(k=>k.split('/')).filter(p=>+p[0]===batch).sort((a,b)=>b[1].localeCompare(a[1]))[0];
    endInput.value=latest?.[1]||[null,'2026-11-23','2026-12-26',taipei.format(new Date())][batch];
    byId('trendViews').value=latest?.[2]||'2';
    drawTrend();
  };
  for(const id of ['trendEnd','trendSpan','trendViews'])byId(id).onchange=drawTrend;
  byId('trendClose').onclick=()=>trend.close();
  trend.onclose=()=>{run++;};
  window.addEventListener('resize',()=>{if(trend.open)paintTrend();});
  byId('trendCsv').onclick=()=>{
    const csv=['日期,批次,每組張數,A覆蓋率%,A綠色比%,A偏黃比%,B覆蓋率%,B綠色比%,B偏黃比%,A補光小時,B補光小時,可核對小時,A補光秒,B補光秒,可核對秒'];
    if(archiveMode)csv[0]=csv[0].replaceAll('覆蓋率','可見幼苗占比');
    for(const r of trendData)csv.push([r.day,byId('trendBatch').value,byId('trendViews').value,
      ...r.ai.flatMap(a=>Object.keys(fields).map(f=>a?.[f]!=null?(a[f]*100).toFixed(archiveMode?3:2):'')),
      ...['a','b','tracked'].map(k=>r.light?(r.light[k]/3600).toFixed(4):''),r.light?.a,r.light?.b,r.light?.tracked].join(','));
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob(['\ufeff'+csv.join('\r\n')],{type:'text/csv;charset=utf-8'}));
    a.download='AB-'+endInput.value+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  };
  const seedPhotos = new Map(), seedRows = new Map();
  const sowDay = '2026-12-27';
  let nurseryMode = true, seedReady = false, editingDay, revision = 0;
  const seedPanel = byId('nursery');
  const latestSeed=key=>seedRows.get([...seedRows.keys()].filter(d=>d<=key).sort().pop());
  const overhead=key=>batchOf(key)===3 && latestSeed(key)?.stage!=='移植';
  function updateHome(){
    const key=taipei.format(new Date()),row=latestSeed(key);
    byId('seedAge').textContent='第 '+Math.round((Date.parse(key)-Date.parse(sowDay))/86400000)+' 天';
    byId('seedToday').textContent=row?.sprouts!=null ?
      '發芽 '+row.sprouts+' / '+row.sown+' 粒 · '+(100*row.sprouts/row.sown).toFixed(1)+'%' : '今日育苗';
    byId('seedLatest').textContent=row?row.day+' · '+row.stage+(row.day===key?' · 已回報':' · 最近紀錄'):'育苗海綿 · 目標 30 株';
    byId('quickShot').lastChild.textContent=row?.stage==='移植'?'新增照片':'拍俯視照';
  }
  function seedInfo(key) {
    const row = seedRows.get(key);
    const previous = [...seedRows.keys()].filter(d=>d<key).sort().pop();
    const old = seedRows.get(previous);
    const elapsed = Math.round((Date.parse(key)-Date.parse(sowDay))/86400000);
    byId('seedDay').textContent = '小白菜育苗 · 第 '+elapsed+' 天';
    const known = row?.sprouts != null;
    byId('seedProgress').hidden = !known;
    if (known) {
      byId('seedProgress').max=row.sown;
      byId('seedProgress').value=row.sprouts;
    }
    const future = key>taipei.format(new Date());
    byId('seedSummary').textContent = !seedReady ? '正在讀取育苗紀錄…' : future ? '尚未到這一天' :
      row ? row.stage+' · 已播 '+row.sown+' 粒'+(known?' · 發芽 '+row.sprouts+' 粒（'+(row.sprouts/row.sown*100).toFixed(1)+'%）':' · 尚未觀察發芽數') :
      '當天尚未回報'+(old?' · 上次紀錄 '+previous.slice(5)+' '+old.stage:'');
    byId('seedEdit').hidden = future || !seedReady;
    if (editingDay===key && byId('seedEdit').open) return;
    editingDay=key;
    byId('seedEdit').open=false;
    byId('seedEdit').querySelector('summary').textContent=row?'修改當日紀錄':'填寫育苗紀錄';
    byId('seedCode').value='';
    byId('sown').value=row?.sown??old?.sown??'';
    byId('sprouts').value=row?.sprouts??'';
    byId('seedStage').value=row?.stage||old?.stage||'播種';
    byId('seedMessage').textContent='';
  }
  async function loadSeeds() {
    const ticket=++revision;
    try {
      const response=await fetch('/api/nursery',{cache:'no-store'});
      if (!response.ok) throw new Error();
      const rows=await response.json();
      if (ticket!==revision) return;
      seedRows.clear();
      for (const row of rows) seedRows.set(row.day,row);
      seedReady=true;
      updateHome();
      if (dialog.open) render(selected);
    } catch {
      if(ticket===revision) byId('seedSummary').textContent='讀取失敗，請重新開啟農民曆。';
    }
  }
  byId('seedForm').onsubmit=async event=>{
    event.preventDefault();
    const day=editingDay, sown=Number(byId('sown').value);
    const sprouts=byId('sprouts').value===''?null:Number(byId('sprouts').value);
    const stage=byId('seedStage').value;
    const msg=byId('seedMessage');
    if (sprouts>sown) {msg.textContent='發芽粒數不能超過播種粒數。';return;}
    byId('seedSave').disabled=true;
    try {
      const response=await fetch('/api/nursery',{method:'POST',
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+byId('seedCode').value.trim()},
        body:JSON.stringify({day,sown,sprouts,stage})});
      const row=await response.json();
      if (!response.ok) {if(day===editingDay)msg.textContent=row.error;return;}
      revision++;
      seedRows.set(day,row);
      updateHome();
      if (day===editingDay) byId('seedEdit').open=false;
      render(selected);
      if(day===editingDay)msg.textContent='已儲存 '+day+' 的育苗紀錄';
    } catch {if(day===editingDay)msg.textContent='無法確認儲存結果，請重開農民曆核對。';}
    finally {byId('seedSave').disabled=false;}
  };
  dialog.addEventListener('close',()=>{byId('seedCode').value='';byId('seedEdit').open=false;});
  // Only the seven archived pairs have a two-photo protocol.
  const firstBatch = ['10','11','12','17','18','20','23'].map(day=>'2026-11-'+day);
  const batchOf = key => nurseryMode && key>=sowDay ? 3 : firstBatch.includes(key) ? 1 : key >= '2026-12-09' ? 2 : 0;
  function visibleDates(){
    const pairedDays=[...paired.keys()].map(k=>k.split('/')).filter(([b,d])=>+b===batchOf(d)).map(parts=>parts[1]);
    return [...photos.keys(),...pairedDays];
  }
  function openBatch(batch) {
    nurseryMode=batch===3;
    combinePhotos();
    if(nurseryMode){render(today,true);return;}
    const latest = visibleDates().filter(key=>batchOf(key)===batch).sort().pop();
    const key = latest || (batch===1 ? firstBatch.at(-1) : '2026-12-09');
    render(Solar.fromYmd(...key.split('-').map(Number)),true);
  }
  byId('batchOne').onclick = () => openBatch(1);
  byId('batchTwo').onclick = () => openBatch(2);
  byId('batchThree').onclick = () => openBatch(3);
  function addUploads(rows) {
    for (const {date,src,batch,tower,views,taken} of rows) {
      if (!src.startsWith('/api/photos/')) continue;
      if(tower){
        const id=[batch===3?3:firstBatch.includes(date)?1:date>='2026-12-09'?2:0,date,views,tower].join('/');
        if(!paired.has(id)||paired.get(id).taken<taken)paired.set(id,{taken,urls:[]});
        const group=paired.get(id);
        if(group.taken===taken&&!group.urls.includes(src))group.urls.push(src);
        continue;
      }
      const store=batch===3?seedPhotos:uploads;
      if (!store.has(date)) store.set(date,[]);
      if (!store.get(date).includes(src)) store.get(date).push(src);
    }
    combinePhotos();
  }
  async function refreshUploads() {
    try {
      const response = await fetch('/api/photos',{cache:'no-store'});
      if (!response.ok) throw new Error();
      addUploads(await response.json());
    } catch { byId('photoLegend').textContent = '無法更新每日照片，請重新開啟農民曆。'; }
  }
  function combinePhotos() {
    photos.clear();
    for (const source of [published,uploads,seedPhotos,window.growthByDate || new Map()]) {
      for (const [date,urls] of source) {
        if ((batchOf(date)===3)!==(source===seedPhotos)) continue;
        if (date >= '1901-01-01' && date <= '2100-12-31')
          photos.set(date,[...(photos.get(date) || []),...urls]);
      }
    }
    const latest = visibleDates().sort().pop();
    byId('lastPhoto').hidden = !latest;
    byId('lastPhoto').onclick = () => render(Solar.fromYmd(...latest.split('-').map(Number)),true);
    byId('photoLegend').textContent = latest ? '● 有生長照片 · 選日期查看，點照片放大' : '';
    if (dialog.open) render(selected);
  }
  window.addEventListener('growthchange',combinePhotos);
  byId('addDaily').onclick = () => openUpload('');
  for(const g of ['A','B'])byId('upload'+g).onclick=()=>openUpload(g);
  byId('openCompare').onclick=()=>{
    byId('calendarOpen').click();
    byId('compareBox').scrollIntoView({block:'center'});
  };
  function openUpload(g){
    const seed=batchOf(selected.toYmd())===3;
    const key=selected.toYmd(), top=overhead(key);
    const row=latestSeed(key);
    byId('dailyDialog').dataset.tower=g;
    byId('dailyDialog').dataset.views=g?'2':top?'1':'4';
    byId('dailyDialog').dataset.top=top&&!g?'1':'0';
    byId('dailyDate').readOnly=seed||!!g;
    byId('libraryFiles').multiple=!!g||!top;
    byId('dailyLimit').hidden=top;
    byId('seedTotal').value=byId('sown').value||row?.sown||'';
    byId('trayStage').value=row?.stage==='移植'?'播種':row?.stage||'播種';
    byId('dailySave').textContent=top?'公開照片並儲存育苗紀錄':'公開上傳照片';
    byId('dailyDialog').dataset.batch=seed?'3':'';
    byId('dailyDate').min=seed?sowDay:'1901-01-01';
    byId('dailyTitle').textContent=top?'俯視照 · 發芽辨識':'新增每日照片';
    byId('seedHint').hidden=!top;
    byId('towerHint').hidden=top;
    byId('pairHint').hidden=!g;
    if(g){
      byId('dailyTitle').textContent=g+' 組 · 比較照片';
      byId('pairHint').textContent='請選兩張不同照片。'+(top?'建議依序拍育苗盤左半、右半。':'建議依序拍正面、背面。')+'兩組請保持相同順序。';
      byId('dailySave').disabled=true;
      byId('dailyLimit').hidden=byId('seedHint').hidden=byId('towerHint').hidden=true;
      byId('dailySave').textContent='公開上傳 '+g+' 組比較照片';
    }
    byId('dailyDate').value = selected.toYmd();
    byId('dailyDialog').showModal();
  };
  window.addEventListener('dailysaved',({detail}) => {
    if(detail.record){
      revision++;
      seedReady=true;
      seedRows.set(detail.date,detail.record);
      byId('seedEdit').open=false;
      updateHome();
    }
    nurseryMode=detail.rows[0]?.batch===3;
    addUploads(detail.rows);
    render(Solar.fromYmd(...detail.date.split('-').map(Number)));
    byId('dailyResult').textContent = detail.partial?'照片已上傳，數量儲存失敗。請用「填寫育苗紀錄」補登，不必重傳照片。':detail.record?'已儲存俯視照與發芽紀錄':'已公開上傳 '+detail.rows.length+' 張照片';
    if(detail.partial){
      byId('seedEdit').open=true;
      byId('sown').value=detail.partial.sown;
      byId('sprouts').value=detail.partial.sprouts;
      byId('seedStage').value=detail.partial.stage;
    }
    byId(detail.rows[0]?.tower?'compareBox':'dayAlbum').scrollIntoView({block:'nearest'});
  });
  const viewer = byId('photoViewer');
  let position = 0;
  function showPhoto(index) {
    const key = selected.toYmd();
    const items = photos.get(key);
    position = (index + items.length) % items.length;
    const title = key+' · '+(position+1)+' / '+items.length;
    byId('photoTitle').textContent = title;
    byId('photoLarge').alt = '水培塔 '+title;
    byId('photoLarge').src = items[position];
    if (!viewer.open) viewer.showModal();
  }
  byId('photoClose').onclick = () => viewer.close();
  byId('photoBack').onclick = () => showPhoto(position-1);
  byId('photoNext').onclick = () => showPhoto(position+1);
  viewer.onkeydown = e => {
    if (e.key === 'ArrowLeft') showPhoto(position-1);
    if (e.key === 'ArrowRight') showPhoto(position+1);
  };
  function showDay(key) {
    const items = photos.get(key) || [];
    const strip = byId('dayPhotos');
    const publicDay = date => batchOf(date)===3 ? (seedPhotos.get(date)||[]) : [...(published.get(date)||[]),...(uploads.get(date)||[])];
    const batch = batchOf(key);
    compareDay(key);
    seedPanel.hidden=batch!==3;
    if (batch===3) seedInfo(key);
    else {editingDay=null;byId('seedCode').value='';}
    byId('batchThree').setAttribute('aria-pressed',String(batch===3));
    byId('addDaily').textContent=overhead(key)?'＋ 俯視照辨識發芽數':'＋ 新增每日照片';
    byId('addDaily').disabled=batch===3&&key>taipei.format(new Date());
    const required = batch === 1 ? 2 : 4;
    byId('batchOne').setAttribute('aria-pressed',String(batch===1));
    byId('batchTwo').setAttribute('aria-pressed',String(batch===2));
    const prior = [...photos.keys()].filter(date => date < key && batchOf(date) === batch &&
      publicDay(date).length >= required).sort().pop();
    const observation = window.dailyPlantReport(key, overhead(key)||(batch===2&&archive[key])?[]:publicDay(key), prior, publicDay(prior),required);
    window.cropContextReport(key,batch,observation);
    strip.classList.toggle('paired',batch===1||overhead(key));
    strip.replaceChildren();
    byId('dailyResult').textContent = '';
    const localCount = batch===3?0:window.growthByDate?.get(key)?.length || 0;
    const label = batch===3?'第三批小白菜':batch===1 ? '第一批小白菜' : batch===2 ? '第二批唐山萵苣' : '生長照片';
    byId('photoCount').textContent = items.length ? label+' · '+items.length+' 張'+(localCount ? '（本機 '+localCount+' 張）' : '') : '尚無一般每日照片';
    items.forEach((src,i) => {
      const button = document.createElement('button');
      const image = new Image();
      image.alt = key+' 水培塔照片 '+(i+1);
      image.src = src;
      if (src.startsWith('blob:')) button.className = 'localPhoto';
      button.append(image);
      button.onclick = () => showPhoto(i);
      strip.append(button);
    });
  }
  async function loadAlbum() {
    try {
      const response = await fetch('/album.json');
      if (!response.ok) throw new Error();
      const files = await response.json();
      for (const file of files.sort()) {
        const key = /^garden-(\d{4}-\d{2}-\d{2})-\d+\.jpg$/.exec(file)?.[1];
        if (!key) continue;
        if (!published.has(key)) published.set(key,[]);
        published.get(key).push('/'+file);
      }
      for(const day of Object.keys(archive)){
        for(const [i,g] of ['A','B'].entries()){
          const urls=[1,2].map(n=>'/garden-'+day+'-'+(i*2+n)+'.jpg');
          const id=[2,day,2,g].join('/');
          if(!paired.has(id)&&urls.every(url=>published.get(day)?.includes(url)))paired.set(id,{taken:0,urls});
        }
      }
      combinePhotos();
    } catch {
      combinePhotos();
      byId('photoLegend').textContent = '公開照片無法載入，目前只顯示本機照片。';
    }
  }
  function refreshToday() {
    const key = taipei.format(new Date());
    if (today?.toYmd() === key) return;
    const followToday = !selected || selected.toYmd() === today.toYmd();
    today = Solar.fromYmd(...key.split('-').map(Number));
    const lunar = today.getLunar();
    byId('solarMonth').textContent = today.getMonth()+' 月';
    byId('solarDay').textContent = today.getDay();
    byId('todayLunar').textContent = dateText(lunar);
    byId('todayTerm').textContent = termText(lunar);
    if (dialog.open) render(followToday ? today : selected);
  }

  function daysInMonth(year, month) {
    return new Date(Date.UTC(year,month,0)).getUTCDate();
  }

  function render(date, focusDay = false) {
    selected = date;
    const year = date.getYear();
    const month = date.getMonth();
    byId('monthTitle').textContent = year+' 年 '+month+' 月';
    byId('prevMonth').disabled = year === 1901 && month === 1;
    byId('nextMonth').disabled = year === 2100 && month === 12;
    const days = byId('monthDays');
    days.replaceChildren();
    const offset = Solar.fromYmd(year,month,1).getWeek();
    for (let i = 0; i < offset; i++) days.append(document.createElement('span'));
    const count = daysInMonth(year,month);
    for (let day = 1; day <= count; day++) {
      const solar = Solar.fromYmd(year,month,day);
      const lunar = solar.getLunar();
      const special = lunar.getJieQi() || lunar.getFestivals()[0];
      const caption = document.createElement('small');
      caption.textContent = traditional(special || (lunar.getDay() === 1
        ? lunar.getMonthInChinese()+'月' : lunar.getDayInChinese()));
      const button = document.createElement('button');
      button.append(String(day),caption);
      if (special) button.classList.add('occasion');
      if (today.toYmd() === solar.toYmd()) button.setAttribute('aria-current','date');
      button.setAttribute('aria-pressed', day === date.getDay());
      button.setAttribute('aria-label',solar.toYmd()+' 農曆'+lunarDate(lunar)+' '+traditional(special || ''));
      const items = photos.get(solar.toYmd());
      if(['A','B'].some(g=>[1,2,4].some(n=>paired.has(pairKey(solar.toYmd(),n,g))))){
        button.classList.add('hasPhotos');
        button.setAttribute('aria-label',button.getAttribute('aria-label')+'，有分組照片');
      }
      if (batchOf(solar.toYmd())===3 && seedRows.has(solar.toYmd())) {
        button.classList.add('seedRecorded');
        button.setAttribute('aria-label',button.getAttribute('aria-label')+'，有育苗紀錄');
      }
      if (items) {
        button.classList.add('hasPhotos');
        button.setAttribute('aria-label',button.getAttribute('aria-label')+'，'+items.length+' 張照片');
      }
      button.onclick = () => render(solar,true);
      days.append(button);
    }
    if (focusDay) days.querySelector('[aria-pressed=true]').focus({preventScroll:true});
    const lunar = date.getLunar();
    showDay(date.toYmd());
    byId('chosenDate').textContent = year+' 年 '+month+' 月 '+date.getDay()+' 日　星期'+weeks[date.getWeek()];
    byId('chosenLunar').textContent = dateText(lunar)+' '+traditional(lunar.getFestivals().join(' '));
    byId('chosenCycle').textContent = traditional('生肖'+lunar.getYearShengXiao()+' · '+
      lunar.getDayInGanZhi()+'日 · 沖'+lunar.getDayChongShengXiao()+'煞'+lunar.getDaySha());
    byId('chosenTerm').textContent = termText(lunar).replace('今日節氣','節氣');
    byId('favorable').textContent = traditional(lunar.getDayYi().join('、'));
    byId('avoid').textContent = traditional(lunar.getDayJi().join('、'));
  }

  function moveMonth(step) {
    const first = new Date(Date.UTC(selected.getYear(),selected.getMonth()-1+step,1));
    const year = first.getUTCFullYear();
    const month = first.getUTCMonth()+1;
    render(Solar.fromYmd(year,month,Math.min(selected.getDay(),daysInMonth(year,month))));
  }

  byId('calendarOpen').onclick = () => {
    refreshToday();
    render(today);
    dialog.showModal();
    loadSeeds();
    refreshUploads();
  };
  byId('prevMonth').onclick = () => moveMonth(-1);
  byId('nextMonth').onclick = () => moveMonth(1);
  byId('goToday').onclick = () => render(today);
  byId('closeCalendar').onclick = () => dialog.close();
  function quickSeed(){
    nurseryMode=true;
    combinePhotos();
    byId('calendarOpen').click();
    seedPanel.scrollIntoView({block:'center'});
  }
  byId('quickSeed').onclick=quickSeed;
  byId('quickShot').onclick=()=>{quickSeed();byId('addDaily').click();};
  refreshToday();
  updateHome();
  loadSeeds();
  const albumReady=loadAlbum();
  setInterval(refreshToday,30000);
  document.addEventListener('visibilitychange',refreshToday);
})();
