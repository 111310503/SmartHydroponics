(() => {
  const get = id => document.getElementById(id);
  const canvas = get('plantImage');
  const ctx = canvas.getContext('2d', {willReadFrequently:true});
  const percent = n => (n * 100).toFixed(1) + '%';
  let model;
  let current;
  let generation = 0;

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

  function reset() {
    generation++;
    current = null;
    canvas.width = 0;
    get('preview').hidden = get('report').hidden = get('mask').hidden = true;
    get('clearPhoto').hidden = true;
    get('drop').hidden = false;
    get('feedback').textContent = get('comparison').textContent = '';
    get('photo').value = get('previous').value = '';
    get('mask').textContent = '查看辨識範圍';
    get('mask').setAttribute('aria-pressed','false');
  }

  function compare(before) {
    const change = (current.cover-before.cover)*100;
    const delta = Math.abs(change).toFixed(1);
    const label = change > 0 ? '增加' : '減少';
    const trend = delta === '0.0' ? '兩張照片覆蓋率接近' : '本次'+label+delta+' 個百分點';
    get('comparison').textContent = '前次覆蓋率 '+percent(before.cover)+'，'+trend+
      '。請確認拍攝角度和距離一致，再判讀生長變化。';
  }

  async function inspect(file, baseline = false) {
    if (!file) return;
    if (!baseline) reset();
    const id = ++generation;
    const message = get(baseline ? 'comparison' : 'feedback');
    message.textContent = '正在分析照片…';
    try {
      const image = await readPhoto(file);
      if (id !== generation) return;
      if (!baseline) {
        canvas.width = image.width;
        canvas.height = image.height;
        ctx.putImageData(image,0,0);
        get('preview').hidden = get('clearPhoto').hidden = false;
        get('drop').hidden = true;
      }
      const forest = await loadForest();
      if (id !== generation) return;
      const result = analyze(image,forest);
      message.textContent = '';
      if (baseline) return compare(result);
      current = result;
      for (const key of ['cover','green','yellow']) get(key).textContent = percent(result[key]);
      get('summary').textContent = result.yellow > 0.15
        ? '可見較多偏黃區域。請先查看辨識範圍，確認是否為葉片，再對照近期水質與光線紀錄。'
        : result.green > 0.65 ? '辨識區域以綠色為主。可加入前次照片，比較葉片展開的範圍。'
        : '葉色分布較混雜。請檢查背景是否被算入，並在相同光線下複拍。';
      get('report').hidden = get('mask').hidden = false;
    } catch (err) {
      if (id === generation) message.textContent = err.name === 'Error' ? err.message : '無法讀取照片或模型，請重新選圖並確認網路。';
    }
  }

  get('photo').onchange = e => {
    const file = e.target.files[0];
    e.target.value = '';
    inspect(file);
  };
  get('previous').onchange = e => {
    const file = e.target.files[0];
    e.target.value = '';
    inspect(file,true);
  };
  get('replace').onclick = () => get('photo').click();
  get('clearPhoto').onclick = reset;
  get('mask').onclick = () => {
    const show = get('mask').getAttribute('aria-pressed') !== 'true';
    ctx.putImageData(show ? current.overlay : current.image,0,0);
    get('mask').textContent = show ? '顯示原圖' : '查看辨識範圍';
    get('mask').setAttribute('aria-pressed',show);
  };
  get('drop').ondragover = event => event.preventDefault();
  get('drop').ondrop = event => {
    event.preventDefault();
    inspect(event.dataTransfer.files[0]);
  };
})();
