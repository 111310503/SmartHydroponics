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

  function analyze(image, forest) {
    const pixels = image.data;
    const overlay = new ImageData(new Uint8ClampedArray(pixels), image.width, image.height);
    const total = pixels.length / 4;
    let plant = 0, green = 0, yellow = 0, clipped = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i], g = pixels[i+1], b = pixels[i+2];
      if (Math.max(r,g,b) < 28 || Math.min(r,g,b) > 246) clipped++;
      const features = [r,g,b,g-r,g-b,r-b,(2*g-r-b)/(r+g+b+1)];
      if (pixels[i+3] < 128 || probability(features,forest) <= 0.55) {
        for (let channel = i; channel < i+3; channel++) overlay.data[channel] *= 0.2;
        continue;
      }
      plant++;
      if (g > r*1.04 && g > b*1.08) green++;
      else if (r >= g*0.96 && g > b*1.35 && g > 65) yellow++;
    }
    if (clipped > total*0.85) throw new Error('曝光不足或過亮，請在均勻光線下重新拍照。');
    if (plant < total*0.03) throw new Error('可辨識的植株區域太少，請拉近距離並讓葉片入鏡。');
    if (plant > total*0.985) throw new Error('畫面幾乎全是植株色，請拉遠距離並保留素色背景。');
    return {image,overlay,cover:plant/total,green:green/plant,yellow:yellow/plant};
  }

  async function readPhoto(file) {
    if (!['image/jpeg','image/webp','image/png'].includes(file.type) || file.size > 15*1024*1024) {
      throw new Error('請選擇 15 MB 以內的 JPG、PNG 或 WebP 照片。');
    }
    const url = URL.createObjectURL(file);
    try {
      const photo = new Image();
      photo.src = url;
      await photo.decode();
      const scale = Math.min(1,540/Math.max(photo.naturalWidth,photo.naturalHeight));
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
