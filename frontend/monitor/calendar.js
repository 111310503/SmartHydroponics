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
      button.onclick = () => render(solar,true);
      days.append(button);
    }
    if (focusDay) days.querySelector('[aria-pressed=true]').focus({preventScroll:true});
    const lunar = date.getLunar();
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
  };
  byId('prevMonth').onclick = () => moveMonth(-1);
  byId('nextMonth').onclick = () => moveMonth(1);
  byId('goToday').onclick = () => render(today);
  byId('closeCalendar').onclick = () => dialog.close();
  refreshToday();
  setInterval(refreshToday,30000);
  document.addEventListener('visibilitychange',refreshToday);
})();
