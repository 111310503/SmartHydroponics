(() => {
  const get = id => document.getElementById(id);
  const directions = ['左前','右前','左後','右後'];
  const percent = n => (n * 100).toFixed(1) + '%';
  let model;

  async function loadForest() {
    if (!model) {
      const response = await fetch('/forest.json');
      if (!response.ok) throw new Error('模型載入失敗，請確認網路後重試。');
      model = await response.json();
    }
    return model;
  }

  function probability(features, forest) {
    let sum = 0;
    for (const [left, right, feature, threshold, score] of forest) {
      let node = 0;
      while (left[node] !== -1) {
        node = features[feature[node]] <= threshold[node] ? left[node] : right[node];
      }
      sum += score[node];
    }
    return sum / forest.length;
  }

  function analyze(image, forest, daily = false) {
    const pixels = image.data;
    const overlay = new ImageData(new Uint8ClampedArray(pixels), image.width, image.height);
    const total = pixels.length / 4;
    let plant = 0, green = 0, yellow = 0, clipped = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i], g = pixels[i+1], b = pixels[i+2];
      if (Math.max(r,g,b) < 28 || Math.min(r,g,b) > 246) clipped++;
      const features = [r,g,b,g-r,g-b,r-b,(2*g-r-b)/(r+g+b+1)];
      // The tower, floor and dark planting cups can be false positives.
      if (daily && (g < 45 || g-b < 12 || g < r*0.90 || g < b*1.15)) continue;
      if (pixels[i+3] < 128 || probability(features,forest) <= 0.55) {
        for (let channel = i; channel < i+3; channel++) overlay.data[channel] *= 0.2;
        continue;
      }
      plant++;
      if (g > r*1.04 && g > b*1.08) green++;
      else if (r >= g*0.96 && g > b*1.35 && g > 65) yellow++;
    }
    if (clipped > total*0.85) throw new Error('曝光不足或過亮，請在均勻光線下重新拍照。');
    if (daily && (plant < total*0.01 || green < plant*0.15)) throw new Error('可辨識的綠葉不足，請靠近葉片並使用自然光補拍。');
    if (!daily && plant < total*0.03) throw new Error('可辨識的植株區域太少，請拉近距離並讓葉片入鏡。');
    if (plant > total*0.985) throw new Error('畫面幾乎全是植株色，請拉遠距離並保留素色背景。');
    return {image,overlay,cover:plant/total,green:green/plant,yellow:yellow/plant};
  }

  async function readPhoto(file, limit = 540) {
    if (!['image/jpeg','image/webp','image/png'].includes(file.type) || file.size > 15*1024*1024) {
      throw new Error('請選擇 15 MB 以內的 JPG、PNG 或 WebP 照片。');
    }
    const url = URL.createObjectURL(file);
    try {
      const photo = new Image();
      photo.src = url;
      await photo.decode();
      const scale = Math.min(1,limit/Math.max(photo.naturalWidth,photo.naturalHeight));
      const frame = document.createElement('canvas');
      frame.width = Math.round(photo.naturalWidth*scale);
      frame.height = Math.round(photo.naturalHeight*scale);
      if (Math.min(frame.width,frame.height) < 64) throw new Error('照片過小，請換一張較清晰的照片。');
      const surface = frame.getContext('2d');
      surface.drawImage(photo,0,0,frame.width,frame.height);
      return surface.getImageData(0,0,frame.width,frame.height);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // Store only measurements and fingerprints, never the photos or reporting code.
  let reportVersion = 0;
  async function measure(src, forest) {
    const cacheKey = 'daily-plant-v1:'+src;
    try {
      const hit = JSON.parse(sessionStorage.getItem(cacheKey));
      if (hit) return hit;
    } catch {}
    const response = await fetch(src);
    if (!response.ok) throw new Error();
    const frame = await readPhoto(await response.blob(),320);
    // Web Crypto is unavailable on plain HTTP on a local Wi-Fi network.
    let fingerprint = 0;
    for (const byte of frame.data) fingerprint = (Math.imul(fingerprint,31)+byte) >>> 0;
    fingerprint = frame.width+'-'+frame.height+'-'+fingerprint;
    let result;
    try {
      const {cover,green,yellow} = analyze(frame,forest,true);
      result = {fingerprint,cover,green,yellow};
    } catch (e) {
      result = {fingerprint,error:e.message};
    }
    try { sessionStorage.setItem(cacheKey,JSON.stringify(result)); } catch {}
    return result;
  }

  async function dailyMetrics(urls,version,required) {
    const forest = await loadForest();
    const seen = new Set(), valid = [], issues = new Map();
    for (const [i,url] of urls.entries()) {
      if (version !== reportVersion) return;
      let row;
      try { row = await measure(url,forest); }
      catch { row = {error:'讀取失敗，請重新開啟農民曆。'}; }
      let reason = row.error;
      if (row.fingerprint && seen.has(row.fingerprint)) reason = '照片重複，請換個角度拍攝。';
      if (row.fingerprint) seen.add(row.fingerprint);
      if (reason) {
        if (!issues.has(reason)) issues.set(reason,[]);
        issues.get(reason).push(i+1);
      } else valid.push(row);
    }
    const mean = field => valid.reduce((sum,row)=>sum+row[field],0)/valid.length;
    const stats = valid.length >= required ? {cover:mean('cover'),green:mean('green'),yellow:mean('yellow')} : null;
    return {stats,count:valid.length,issues};
  }

  window.measurePair=async (sets,views)=>{
    const forest=await loadForest(),seen=new Set(),results=[];
    for(const [i,urls] of sets.entries()){
      if(urls.length!==views)throw new Error('照片數量不足。');
      const avg={cover:0,green:0,yellow:0};
      for(const [j,src] of urls.entries()){
        const name=(i?'B':'A')+' 組 '+(views===2?'第 '+(j+1)+' 張':views===1?'俯視照':['左前','右前','左後','右後'][j]);
        let r;
        try{r=await measure(src,forest);}catch{throw new Error(name+'讀取失敗，請重新選取日期。');}
        if(r.error)throw new Error(name+' · '+r.error);
        if(seen.has(r.fingerprint))throw new Error(name+'與其他照片重複，請重新上傳該組。');
        seen.add(r.fingerprint);
        for(const key of Object.keys(avg))avg[key]+=r[key]/views;
      }
      results.push(avg);
    }
    return results;
  };

  window.dailyPlantReport = async (date,urls,prior,previousUrls,required=4) => {
    const version = ++reportVersion;
    const panel = get('dailyAI');
    panel.hidden = !urls.length;
    panel.replaceChildren();
    if (!urls.length) return;
    function line(message,tag='p') {
      const node = document.createElement(tag);
      node.textContent = message;
      panel.append(node);
      return node;
    }
    line((required===2?'雙照 AI 分析 · ':'每日 AI 分析 · ')+date,'strong');
    if (urls.length < required) {
      line('已有 '+urls.length+' 張公開照片，還差 '+(required-urls.length)+' 張。'+
        (required===2?'請補齊同日兩張照片。':'請拍齊'+directions.join('、')+'。'));
      return;
    }
    const status = line('正在分析 '+urls.length+' 張公開照片…');
    try {
      const result = await dailyMetrics(urls,version,required);
      if (version !== reportVersion) return;
      const {stats,count,issues} = result;
      status.textContent = stats ? '採用 '+count+' / '+urls.length+' 張公開照片，取各張平均值。'
        : '可用照片 '+count+' 張，還需 '+(required-count)+' 張才能分析。';
      for (const [reason,indices] of issues) line('第 '+indices.join('、')+' 張 · '+reason);
      if (!stats) return;
      const metrics = line('','div');
      for (const [label,value] of [['植株覆蓋率',stats.cover],['葉片綠色比',stats.green],['葉片偏黃比',stats.yellow]]) {
        const cell = document.createElement('span');
        const number = document.createElement('b');
        number.textContent = percent(value);
        cell.append(label,number);
        metrics.append(cell);
      }
      line(stats.yellow > .15 ? '偏黃區域較多，請先確認葉色和燈光，再對照水質紀錄。'
        : stats.green > .65 ? '辨識到的植株區域以綠色為主。' : '葉色較混雜，請確認背景是否也被辨識為植株。');
      line((required===2?'僅比較同批小白菜的歷史照片。':'請自行確認四個方位。')+
        '光線與拍攝距離會影響數值，覆蓋率變化不等於實際生長量。');
      if (!prior) return stats;
      const trend = line('正在比對 '+prior+' 的照片…');
      const before = await dailyMetrics(previousUrls,version,required);
      if (version !== reportVersion) return;
      if (!before.stats) {
        trend.textContent = prior+' 可用照片不足 '+required+' 張，暫無法比較。';
        return stats;
      }
      const change = ((stats.cover-before.stats.cover)*100).toFixed(1);
      trend.textContent = '比 '+prior+' 的平均覆蓋率'+(+change===0 ? '持平。' :
        (+change>0?'增加 ':'減少 ')+Math.abs(change).toFixed(1)+' 個百分點。');
      return stats;
    } catch {
      if (version === reportVersion) status.textContent = '分析暫時無法完成，請確認網路後重新選擇日期。';
    }
  };

  // Air temperatures are crop references. EC uses the meter's µS/cm unit.
  const crops = {
    1: {
      name:'小白菜', ec:[1500,2000], ph:[7],
      air:'冬用品種 15–20°C，夏用品種 20–25°C。未確認品種，兩組並列。',
      source:'https://kmweb.moa.gov.tw/files/document/283568/c9f95a0a5af052bffce5c89917335f67_v1.pdf#page=9',
      note:'水耕資料採 Pak Choi 類別。pH 為單一參考值，不據此判定異常。'
    },
    2: {
      name:'唐山萵苣', ec:[1200,1800], ph:[6,7],
      air:'生育期 18–21°C，達 24°C 以上時留意提早抽苔。',
      source:'https://m.moa.gov.tw/TaiferCrops/Detail/115',
      note:'採一般萵苣資料，尚無唐山萵苣專屬標準。'
    }
  };
  function compare(value,[lo,hi]) {
    return value<lo ? '低於參考範圍' : value>hi ? '高於參考範圍' : '在參考範圍內';
  }
  let dailyRequest;
  window.cropContextReport = async (day,batch,observation) => {
    dailyRequest?.abort();
    const panel=get('cropContext'), crop=crops[batch===3?1:batch];
    panel.replaceChildren();
    panel.hidden=!crop;
    if (!crop) return;
    const control=dailyRequest=new AbortController();
    function add(tag,text) {
      const node=document.createElement(tag);
      node.textContent=text;
      panel.append(node);
      return node;
    }
    add('strong',crop.name+' · 當日栽培對照');
    const finding=add('p','正在讀取當日量測…');
    const actual=add('p','');
    if (batch===3) {
      add('p','育苗期用一張俯視照估算可見綠芽，核對後依播種粒數計算發芽率。移植後再拍四個角度。');
      try {
        const response=await fetch('/api/history?day='+day,{signal:control.signal,cache:'no-store'});
        if(!response.ok) throw new Error();
        const {air}=await response.json();
        finding.textContent=air.n?'感測器環境氣溫 · 平均 '+air.mean.toFixed(1)+'°C，最高 '+air.peak.toFixed(1)+'°C。':'當天尚無氣溫紀錄。';
      } catch {finding.textContent='無法讀取當日氣溫。';}
      return;
    }
    add('h4','生育期氣溫');
    add('p',crop.air);
    add('h4','水耕營養液');
    add('p','EC '+crop.ec.join('–')+' µS/cm　pH '+crop.ph.map(n=>n.toFixed(1)).join('–'));
    add('p',crop.note);
    for (const [title,url] of [['農業部 · 氣溫',crop.source],['奧克拉荷馬州立大學 · 水耕','https://extension.okstate.edu/fact-sheets/electrical-conductivity-and-ph-guide-for-hydroponics']]) {
      const a=add('a',title);
      a.href=url; a.target='_blank'; a.rel='noopener noreferrer';
    }
    const timer=setTimeout(()=>control.abort(),10000);
    try {
      const response=await fetch('/api/history?day='+day,{signal:control.signal,cache:'no-store'});
      if (!response.ok) throw new Error();
      const data=await response.json();
      if (data.day!==day || !data.air) throw new Error();
      const {air,water}=data, lines=[], checks=[];
      if (air.n) {
        lines.push('氣溫 '+air.n+' 筆，平均 '+air.mean.toFixed(1)+'°C，最高 '+air.peak.toFixed(1)+'°C。');
        if (batch===2 && air.peak>=24) checks.push('曾達 24°C，請查看中心莖是否伸長，並確認高溫持續時間。');
        else if (batch===2) checks.push('平均氣溫'+compare(air.mean,[18,21])+'。');
        else if (air.mean<15 || air.mean>25) checks.push('平均氣溫落在冬、夏兩組適溫之外，請確認品種與溫度紀錄。');
        else checks.push('平均氣溫符合'+(air.mean===20?'冬、夏兩類':air.mean<20?'冬用':'夏用')+'品種的參考範圍。');
      } else lines.push('當天沒有氣溫紀錄。');
      const samples=data.waters||(water?[water]:[]);
      if(samples.length)for(const water of samples){
        const tag=water.tower?water.tower+' 塔 ':'未分塔 ';
        const time=new Date(water.measured_at).toLocaleTimeString('zh-TW',{timeZone:'Asia/Taipei',hourCycle:'h23',hour:'2-digit',minute:'2-digit'});
        lines.push(tag+'最後回報 '+time+'，EC '+water.ec+' µS/cm，水溫 '+water.water_temperature+' °C，pH '+water.ph+'。');
        checks.push(tag+'EC '+compare(water.ec,crop.ec)+'。');
        if (crop.ph.length===2) checks.push(tag+'pH '+compare(water.ph,crop.ph)+'。');
      } else lines.push('當天沒有水質回報。');
      actual.textContent=lines.join(' ');
      finding.textContent=checks.join('') || '缺少當日實測，僅列栽培參考。';
      const stats=await observation;
      if (stats?.yellow>.15) finding.textContent+=' 照片偏黃區域較多，請在相同光線下複拍，不能單憑葉色判定缺肥。';
    } catch {
      finding.textContent='無法讀取當日量測，請重新選取日期。下方為參考值。';
    } finally {clearTimeout(timer);}
  };

  // Use the existing leaf classifier before grouping green pixels into seedlings.
  function findSprouts(frame,forest,rows,cols) {
    const {width:w,height:h,data}=frame, n=w*h;
    const mask=new Uint8Array(n), queue=new Int32Array(n);
    let green=0, clipped=0;
    for(let i=0;i<n;i++){
      const r=data[4*i],g=data[4*i+1],b=data[4*i+2];
      if(Math.max(r,g,b)<25||Math.min(r,g,b)>250) clipped++;
      if(g>=48 && g-r>=5 && g-b>=15 && g>b*1.2 &&
        probability([r,g,b,g-r,g-b,r-b,(2*g-r-b)/(r+g+b+1)],forest)>.55){
        mask[i]=1; green++;
      }
    }
    const parts=[];
    for(let i=0;i<n;i++){
      if(!mask[i])continue;
      let head=0,end=1,x=0,y=0;
      queue[0]=i; mask[i]=0;
      while(head<end){
        const j=queue[head++],a=j%w,b=Math.floor(j/w);
        x+=a;y+=b;
        for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
          const k=j+dy*w+dx;
          if(a+dx>=0&&a+dx<w&&mask[k]){mask[k]=0;queue[end++]=k;}
        }
      }
      if(end>=Math.max(6,n*.000035))parts.push({x:x/end,y:y/end,size:end});
    }
    const grid=rows*cols>0;
    const cell=(x,y)=>Math.floor(y*rows/h)*cols+Math.floor(x*cols/w);
    const points=[];
    for(const p of parts.sort((a,b)=>b.size-a.size)){
      const other=points.find(q=>grid?cell(p.x,p.y)===cell(q.x,q.y):
        Math.hypot(p.x-q.x,p.y-q.y)<Math.min(w,h)*.036);
      if(!other)points.push(p);
      else {
        const ratio=p.size/(p.size+other.size);
        other.x+=(p.x-other.x)*ratio;other.y+=(p.y-other.y)*ratio;other.size+=p.size;
      }
    }
    return {points,warning:clipped/n>.85?'曝光不佳，請重拍或手動核對。':
      green/n>.36?'綠色面積過大，請檢查背景與葉片重疊。':
      !points.length?'尚未辨識到綠芽，請確認有無白色胚根。':''};
  }
  window.seedFrame=async blob=>({frame:await readPhoto(blob,720),forest:await loadForest()});
  window.findSprouts=findSprouts;

  function paint(slot, image) {
    slot.canvas.hidden = !image;
    slot.canvas.width = image?.width || 0;
    slot.canvas.height = image?.height || 0;
    if (image) slot.canvas.getContext('2d').putImageData(image,0,0);
  }

  function duplicate(first, second) {
    return first.width === second.width && first.height === second.height &&
      first.data.every((value, i) => value === second.data[i]);
  }

  function makeSet(id, title) {
    const grid = document.createElement('div');
    grid.className = 'angles';
    const message = document.createElement('p');
    message.setAttribute('role','status');
    const group = {title, message, slots:[], version:0, results:null};
    for (const name of directions) {
      const label = get('angleTemplate').content.firstElementChild.cloneNode(true);
      const input = label.querySelector('input');
      const slot = {name,label,canvas:label.querySelector('canvas'),image:null,version:0};
      group.slots.push(slot);
      label.querySelector('b').textContent = name;
      input.setAttribute('aria-label',title + name + '照片');
      input.onchange = () => {
        const file = input.files[0];
        input.value = '';
        if (file) select(group,slot,file);
      };
      label.ondragover = event => event.preventDefault();
      label.ondrop = event => {
        event.preventDefault();
        const files = event.dataTransfer.files;
        if (files.length === 1) select(group,slot,files[0]);
        else status(group,'每個角度請放入一張照片。');
      };
      grid.append(label);
    }
    get(id).append(grid,message);
    return group;
  }

  function status(group, error = '') {
    const count = group.slots.filter(slot => slot.image).length;
    group.message.className = error ? 'problem' : 'progress';
    group.message.textContent = group.title+' '+count+'/4 · '+(error ||
      (group.results ? '分析完成' : count === 4 ? '正在分析四個角度…' : '還需 '+(4-count)+' 張照片'));
    get('clearPhoto').hidden = !today.slots.some(slot => slot.image || slot.pending);
  }

  function invalidate(group) {
    group.version++;
    group.results = null;
    get('comparison').textContent = '';
    if (group === today) {
      get('report').hidden = true;
      get('mask').setAttribute('aria-pressed','false');
      get('mask').textContent = '查看辨識範圍';
      for (const slot of group.slots) paint(slot,slot.image);
    }
  }

  function empty(slot) {
    slot.version++;
    slot.pending = false;
    slot.image = null;
    slot.label.classList.remove('invalid');
    slot.label.querySelector('small').textContent = '＋ 加入照片';
    paint(slot,null);
  }

  function reset() {
    for (const group of [today,previous]) {
      invalidate(group);
      group.slots.forEach(empty);
      status(group);
    }
    get('past').open = false;
  }

  async function select(group,slot,file) {
    invalidate(group);
    empty(slot);
    const version = slot.version;
    slot.pending = true;
    slot.label.querySelector('small').textContent = '讀取中…';
    status(group);
    try {
      const image = await readPhoto(file);
      if (slot.version !== version) return;
      const match = group.slots.find(other => other.image && duplicate(image,other.image));
      if (match) throw new Error('與'+match.name+'照片重複，請換一張。');
      slot.image = image;
      slot.pending = false;
      slot.label.querySelector('small').textContent = '更換';
      paint(slot,image);
    } catch (err) {
      if (slot.version !== version) return;
      empty(slot);
      slot.label.classList.add('invalid');
      status(group,slot.name+'：'+(err.name === 'Error' ? err.message : '無法讀取照片，請重新選圖。'));
      return;
    }
    status(group);
    if (group.slots.every(item => item.image)) await inspect(group);
  }

  async function inspect(group) {
    const version = group.version;
    let forest;
    try {
      forest = await loadForest();
    } catch {
      if (version === group.version) status(group,'模型載入失敗，請確認網路並重新選取任一張照片。');
      return;
    }
    const results = [];
    for (const slot of group.slots) {
      await new Promise(resolve => setTimeout(resolve,0));
      if (version !== group.version) return;
      try {
        results.push(analyze(slot.image,forest));
      } catch (err) {
        empty(slot);
        slot.label.classList.add('invalid');
        status(group,slot.name+'：'+err.message);
        return;
      }
    }
    group.results = results;
    status(group);
    if (today.results) render();
  }

  function average(group,key) {
    return group.results.reduce((sum,item) => sum+item[key],0)/directions.length;
  }

  function render() {
    get('report').hidden = false;
    for (const key of ['cover','green','yellow']) get(key).textContent = percent(average(today,key));
    const yellow = directions.filter((_,i) => today.results[i].yellow > 0.15);
    get('summary').textContent = yellow.length
      ? yellow.join('、')+'有較多偏黃區域。請查看辨識範圍，確認是否為葉片，再對照水質與光線紀錄。'
      : average(today,'green') > 0.65 ? '辨識區域以綠色為主。' : '葉色較混雜，請檢查背景是否被算入。';
    if (!previous.results) return;
    const differences = directions.map((name,i) => {
      const delta = (today.results[i].cover-previous.results[i].cover)*100;
      return name+' '+(delta > 0 ? '+' : '')+delta.toFixed(1);
    });
    const mean = (average(today,'cover')-average(previous,'cover'))*100;
    get('comparison').textContent = '相較前次，平均覆蓋率變化 '+(mean > 0 ? '+' : '')+
      mean.toFixed(1)+' 個百分點。各面變化（百分點）為 '+differences.join('、')+'。';
  }

  const today = makeSet('today','本次');
  globalThis.growthPhotos = () => today.slots.flatMap((slot,i) => {
    if (!slot.image) return [];
    const canvas = document.createElement('canvas');
    canvas.width = slot.image.width;
    canvas.height = slot.image.height;
    canvas.getContext('2d').putImageData(slot.image,0,0);
    return [{label:directions[i],src:canvas.toDataURL('image/jpeg',0.9)}];
  });
  const previous = makeSet('previous','前次');
  get('clearPhoto').onclick = reset;
  get('mask').onclick = () => {
    if (!today.results) return;
    const show = get('mask').getAttribute('aria-pressed') !== 'true';
    today.slots.forEach((slot,i) => paint(slot,show ? today.results[i].overlay : slot.image));
    get('mask').textContent = show ? '顯示原圖' : '查看辨識範圍';
    get('mask').setAttribute('aria-pressed',show);
  };
  reset();
})();
