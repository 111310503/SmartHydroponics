const types = {'/index.html':'text/html','/style.css':'text/css','/app.js':'text/javascript',
  '/growth.js':'text/javascript',
  '/album.json':'application/json',
  '/app.webmanifest':'application/manifest+json',
  '/calendar.js':'text/javascript','/lunar.js':'text/javascript','/lamp.js':'text/javascript',
  '/plant.js':'text/javascript','/forest.json':'application/json','/icon.svg':'image/svg+xml'};
const error = (message, status = 400) => Response.json({error:message},{status});
const columns = {
  environment: ['measured_at','temperature','humidity','light_raw'],
  water: ['measured_at','ec','water_temperature','ph','note','tower']
};

async function authorize(request, expected) {
  const header = request.headers.get('Authorization') || '';
  if (!expected || !header.startsWith('Bearer ')) return false;
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(header.slice(7)));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,'0')).join('') === expected;
}

function number(value,min,max) {
  return Number.isFinite(value) && value >= min && value <= max;
}

async function save(request, env, kind) {
  const water = kind === 'water';
  if (!await authorize(request, water ? env.OPERATOR_CODE_HASH : env.DEVICE_TOKEN_HASH)) {
    return error('寫入代碼不正確',401);
  }
  const data = await request.json().catch(() => null);
  if (!data || typeof data !== 'object') return error('請提供 JSON 物件');
  let values;
  if (water) {
    const rows=data.readings??[data];
    if(!Array.isArray(rows)||rows.length<1||rows.length>2)return error('請選擇 A 塔或 B 塔');
    const seen=new Set(), statements=[];
    for(const row of rows){
      const tower=row?.tower;
      if(!['A','B'].includes(tower)||seen.has(tower))return error('請確認塔別，每塔限一筆');
      seen.add(tower);
      const measured=row.measured_at??data.measured_at, time=Date.parse(measured);
      const note=row.note??'';
      const scale=row.ec_unit==='uS/cm'?1:row.ec_unit==='mS/cm'?1000:0;
      if(!Number.isFinite(time)||!/(Z|[+-]\d\d:\d\d)$/.test(measured)||time>Date.now()+300000)
        return error('請確認量測時間與時區');
      if(!scale||!number(row.ec,0,1000000/scale)||!number(row.water_temperature,-20,100)
          ||!number(row.ph,0,14)||typeof note!=='string'||note.length>200)
        return error(tower+' 塔請確認 EC、水溫、pH 和備註長度');
      statements.push(env.DB.prepare('INSERT INTO water(measured_at,ec,water_temperature,ph,note,tower) VALUES(?,?,?,?,?,?)')
        .bind(new Date(time).toISOString(),row.ec*scale,row.water_temperature,row.ph,note.trim(),tower));
    }
    const ids=(await env.DB.batch(statements)).map(result=>result.meta.last_row_id);
    return Response.json({id:ids[0],ids},{status:201});
  } else {
    if (!number(data.temperature,-50,100) || !number(data.humidity,0,100)
        || !Number.isInteger(data.light_raw) || !number(data.light_raw,0,4095))
      return error('感測器數值超出範圍');
    values = [new Date().toISOString(),data.temperature,data.humidity,data.light_raw];
  }
  const sql = 'INSERT INTO '+kind+' ('+columns[kind].join(',')+') VALUES ('+values.map(()=>'?').join(',')+')';
  const result = await env.DB.prepare(sql).bind(...values).run();
  return Response.json({id:result.meta.last_row_id},{status:201});
}

function scheduledMask(mask,plans,now){
  const minute=Math.floor((now+28800)/60)%1440;
  const at=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
  for(const p of plans){
    if(!p.enabled)continue;
    const a=at(p.start),b=at(p.stop),bits=p.tower==='A'?15:240;
    const on=a<b?minute>=a&&minute<b:minute>=a||minute<b;
    mask=on?mask|bits:mask&~bits;
  }
  return mask;
}
async function plansFor(db){
  return (await db.prepare('SELECT tower,enabled,start,stop FROM light_plan ORDER BY tower').all()).results;
}
async function lightPlan(request,env){
  if(request.method==='POST'){
    if(!await authorize(request,env.OPERATOR_CODE_HASH))return error('回報代碼不正確',401);
    const {tower,enabled,start,stop}=await request.json().catch(()=>null)||{};
    const valid=t=>typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t);
    if(!['A','B'].includes(tower)||typeof enabled!=='boolean'||!valid(start)||!valid(stop)||start===stop)
      return error('請選擇不同的開燈與關燈時間');
    await env.DB.prepare('INSERT INTO light_plan(tower,enabled,start,stop) VALUES(?,?,?,?) ON CONFLICT(tower) DO UPDATE SET enabled=excluded.enabled,start=excluded.start,stop=excluded.stop')
      .bind(tower,Number(enabled),start,stop).run();
  }
  return Response.json({plans:await plansFor(env.DB)},{headers:{'Cache-Control':'no-store'}});
}
// Attribute the interval between consecutive heartbeats to the previous output.
// SQLite splits a straddling interval at Taipei midnight before summing.
const accrueHours=`WITH pulse AS (
  SELECT seen,reported,? AS t FROM strips WHERE id=1
), portions AS (
  SELECT seen AS stamp,reported,min(t,((seen+28800)/86400+1)*86400-28800)-seen AS secs
    FROM pulse WHERE t-seen BETWEEN 1 AND 15
  UNION ALL
  SELECT t,reported,t-(((seen+28800)/86400+1)*86400-28800)
    FROM pulse WHERE t-seen BETWEEN 1 AND 15
)
INSERT INTO light_hours(day,tracked,a,b)
SELECT date(stamp,'unixepoch','+8 hours'),secs,
       CASE WHEN reported&15 THEN secs ELSE 0 END,
       CASE WHEN reported&240 THEN secs ELSE 0 END
FROM portions WHERE secs>0
ON CONFLICT(day) DO UPDATE SET tracked=tracked+excluded.tracked,a=a+excluded.a,b=b+excluded.b`;
async function lightHours(db){
  const {results}=await db.prepare('SELECT day,tracked,a,b FROM light_hours ORDER BY day DESC LIMIT 3660').all();
  return Response.json({days:results,plans:await plansFor(db)},{headers:{'Cache-Control':'no-store'}});
}
async function strips(request,env,device) {
  const now=Math.floor(Date.now()/1000), db=env.DB;
  const valid=n=>Number.isInteger(n)&&n>=0&&n<=255;
  if(request.method==='POST'){
    if(!await authorize(request,device?env.DEVICE_TOKEN_HASH:env.OPERATOR_CODE_HASH))return error('代碼不正確',401);
    const body=await request.json().catch(()=>null);
    if(!valid(body?.mask))return error('燈條狀態無效');
    if(device){
      const report=db.prepare(`INSERT INTO strips(id,reported,seen) VALUES(1,?,?)
        ON CONFLICT(id) DO UPDATE SET reported=excluded.reported,seen=excluded.seen,
        expires=CASE WHEN target=excluded.reported THEN NULL ELSE expires END
        RETURNING target,expires`).bind(body.mask,now);
      const [,saved]=await db.batch([db.prepare(accrueHours).bind(now),report]);
      const row=saved.results[0];
      const desired=scheduledMask(row.expires>now?row.target:body.mask,await plansFor(db),now);
      return Response.json({command:desired===body.mask?-1:desired});
    }
    if(!valid(body.before))return error('缺少原始狀態');
    const plans=await plansFor(db);
    if(plans.some(p=>p.enabled&&((body.mask^body.before)&(p.tower==='A'?15:240))))return error('請先停用該組排程',409);
    const row=await db.prepare(`UPDATE strips SET target=?,expires=? WHERE id=1 AND seen>=?
      AND reported=? AND (expires IS NULL OR expires<=?) RETURNING reported`)
      .bind(body.mask,now+15,now-15,body.before,now).first();
    if(!row)return error('控制板離線、狀態已改變或仍在執行，請重新確認。',409);
    return Response.json({online:true,mask:row.reported,pending:body.mask,plans});
  }
  const row=await db.prepare('SELECT * FROM strips WHERE id=1').first();
  const online=!!row&&row.seen>=now-15;
  const plans=await plansFor(db);
  const desired=online?scheduledMask(row.expires>now?row.target:row.reported,plans,now):null;
  return Response.json({online,plans,mask:online?row.reported:null,pending:online&&desired!==row.reported?desired:null},
    {headers:{'Cache-Control':'no-store'}});
}

async function lamp(request,env,device) {
  const db = env.DB;
  const now = Math.floor(Date.now()/1000);
  if (request.method === 'POST') {
    const key = device ? env.DEVICE_TOKEN_HASH : env.OPERATOR_CODE_HASH;
    if (!await authorize(request,key)) return error('寫入代碼不正確',401);
    const body = await request.json().catch(() => null);
    if (typeof body?.on !== 'boolean') return error('請指定開關狀態');
    const on = Number(body.on);
    if (device) {
      const row = await db.prepare(`INSERT INTO lamp(id,reported,seen) VALUES(1,?,?)
        ON CONFLICT(id) DO UPDATE SET reported=excluded.reported,seen=excluded.seen,
        expires=CASE WHEN target=excluded.reported THEN NULL ELSE expires END
        RETURNING target,expires`).bind(on,now).first();
      return Response.json({command:row.expires > now ? row.target : -1});
    }
    const row = await db.prepare(`UPDATE lamp SET target=?,expires=?
      WHERE id=1 AND seen>=? AND reported<>? AND (expires IS NULL OR expires<=?)
      RETURNING reported`).bind(on,now+30,now-30,on,now).first();
    if (!row) return error('控制板離線或狀態已變更，請重新確認。',409);
    return Response.json({online:true,on:Boolean(row.reported),pending:body.on});
  }
  const row = await db.prepare('SELECT * FROM lamp WHERE id=1').first();
  const online = Boolean(row && row.seen >= now-30);
  return Response.json({
    online,on:online ? Boolean(row.reported) : null,
    pending:online && row.expires > now ? Boolean(row.target) : null
  },{headers:{'Cache-Control':'no-store'}});
}

function latestWater(db,range=''){
  const fields=range?'tower,measured_at,ec,water_temperature,ph':'id,tower,measured_at,ec,water_temperature,ph,note';
  return db.prepare('SELECT '+fields+' FROM (SELECT *,ROW_NUMBER() OVER (PARTITION BY tower ORDER BY measured_at DESC,id DESC) AS position FROM water'+range+') WHERE position=1 ORDER BY measured_at DESC,id DESC');
}
async function dashboard(db) {
  const now = new Date();
  const [environment,water,trend] = await db.batch([
    db.prepare('SELECT * FROM environment ORDER BY measured_at DESC,id DESC LIMIT 1'),
    latestWater(db),
    db.prepare(`SELECT unixepoch(measured_at)/300*300 AS bucket,avg(temperature) AS temperature,
      avg(humidity) AS humidity,avg(light_raw) AS light_raw FROM environment
      WHERE measured_at >= ? GROUP BY bucket ORDER BY bucket`).bind(new Date(+now-86400000).toISOString())
  ]);
  return Response.json({server_time:now,environment:environment.results[0] ?? null,
    waters:water.results,water:water.results[0] ?? null,trend:trend.results},{headers:{'Cache-Control':'no-store'}});
}

function csvLine(row, kind) {
  return columns[kind].map(key => {
    let value = String(row[key]??'未分塔');
    if (key === 'note' && /^[=+@-]/.test(value.trimStart())) value = "'" + value;
    return '"' + value.replaceAll('"','""') + '"';
  }).join(',')+'\r\n';
}

async function history(db, params) {
  if (params.has('day')) {
    const day = params.get('day');
    const midnight = Date.parse(day+'T00:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(midnight) ||
        new Date(midnight).toISOString().slice(0,10)!==day) return error('日期無效');
    const bounds = [-8,16].map(hours=>new Date(midnight+hours*3600000).toISOString());
    const range = ' WHERE measured_at >= ? AND measured_at < ?';
    const [air,water] = await db.batch([
      db.prepare('SELECT count(*) AS n,avg(temperature) AS mean,max(temperature) AS peak FROM environment'+range).bind(...bounds),
      latestWater(db,range).bind(...bounds)
    ]);
    return Response.json({day,air:air.results[0],waters:water.results,water:water.results[0]||null},{headers:{'Cache-Control':'no-store'}});
  }
  const kind = params.get('kind') || 'environment';
  if (!Object.hasOwn(columns,kind)) return error('未知紀錄類型');
  const tower=params.get('tower');
  if(tower&&!['A','B','unknown'].includes(tower))return error('塔別無效');
  const filter=kind!=='water'||!tower?'':tower==='unknown'?' WHERE tower IS NULL':tower==='A'?" WHERE tower='A'":" WHERE tower='B'";
  const sql = 'SELECT id,'+columns[kind].join(',')+' FROM '+kind+filter+' ORDER BY measured_at DESC,id DESC';
  if (params.get('format') !== 'csv') {
    const rows = await db.prepare(sql+' LIMIT 100').all();
    return Response.json({records:rows.results},{headers:{'Cache-Control':'no-store'}});
  }
  const encoder = new TextEncoder();
  const header = kind === 'water' ? 'EC µS/cm,水溫 °C,pH,備註,塔別' : '溫度 °C,相對溼度 %,光線 ADC';
  let last;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode('\uFEFF量測時間 UTC,'+header+'\r\n'));
    },
    async pull(controller) {
      const query = last ? db.prepare('SELECT * FROM '+kind+filter+(filter?' AND ':' WHERE ')+
        '(measured_at,id)<(?,?) ORDER BY measured_at DESC,id DESC LIMIT 1000')
        .bind(last.measured_at,last.id) : db.prepare(sql+' LIMIT 1000');
      const {results} = await query.all();
      controller.enqueue(encoder.encode(results.map(row => csvLine(row,kind)).join('')));
      last = results.at(-1);
      if (results.length < 1000) controller.close();
    }
  });
  return new Response(stream,{headers:{'Content-Type':'text/csv; charset=utf-8',
    'Content-Disposition':'attachment; filename="'+kind+'.csv"'}});
}

// Store one day's submission atomically. The key records JPEG lengths so
// readers can request a single frame without downloading the whole batch.
const batchName = /^(?:seed-)?(?:[AB][124]\d{13}-)?(\d{4}-\d{2}-\d{2})_([a-f0-9-]{36})_([1-9]\d{0,6}(?:-[1-9]\d{0,6}){0,3})$/;
function photoRows(name) {
  const match = batchName.exec(name);
  if (!match) return [];
  const pair=/^(?:seed-)?([AB])([124])(\d{13})-/.exec(name);
  return match[3].split('-').map((_,i) => ({date:match[1],src:'/api/photos/'+name+'/'+i+'.jpg',
    ...(pair?{tower:pair[1],views:Number(pair[2]),taken:Number(pair[3])}:{}),
    ...(name.startsWith('seed-')?{batch:3}:{})}));
}
async function dailyPhotos(request,env,path) {
  const prefix = 'calendar/';
  const bucket = env.BUCKET;
  if (request.method === 'POST' && path === '/api/photos') {
    if (!await authorize(request,env.OPERATOR_CODE_HASH)) return error('回報代碼不正確',401);
    if (!bucket) return error('照片儲存空間尚未啟用',503);
    if (!request.headers.get('Content-Type')?.startsWith('application/json') ||
        Number(request.headers.get('Content-Length')) > 6000000) return error('照片過大或格式不符',413);
    const {date,photos,batch,tower,views} = await request.json().catch(()=>null) || {};
    if(tower!==undefined&&(!['A','B'].includes(tower)||views!==2||photos?.length!==2))
      return error('A、B 組比較每組需兩張照片');
    if (batch===3 && date<'2026-12-27') return error('早於第三批播種日');
    if (typeof date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(date) || date < '1901-01-01' ||
        date > '2100-12-31' || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date ||
        !Array.isArray(photos) || photos.length < 1 || photos.length > 4) return error('請確認日期及照片數量');
    const parts = [];
    for (const encoded of photos) {
      if (typeof encoded !== 'string' || encoded.length > 1400000) return error('單張照片過大');
      let raw;
      try { raw = atob(encoded); } catch { return error('無法解碼照片'); }
      if (raw.length < 100 || !raw.startsWith('\xff\xd8\xff') || !raw.endsWith('\xff\xd9')) return error('照片格式錯誤');
      parts.push(Uint8Array.from(raw,c=>c.charCodeAt(0)));
    }
    const name = (batch===3?'seed-':'')+(tower?tower+views+String(Date.now())+'-':'')+date+'_'+crypto.randomUUID()+'_'+parts.map(p=>p.length).join('-');
    await bucket.put(prefix+name,await new Blob(parts).arrayBuffer());
    return Response.json(photoRows(name),{status:201});
  }
  if (!['GET','HEAD'].includes(request.method)) return error('不支援的操作',405);
  if (!bucket) return error('照片儲存空間尚未啟用',503);
  if (path === '/api/photos') {
    const rows = [];
    let cursor;
    do {
      const page = await bucket.list({prefix,cursor});
      for (const item of page.objects) rows.push(...photoRows(item.key.slice(prefix.length)));
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    return Response.json(rows,{headers:{'Cache-Control':'no-store'}});
  }
  const file = /^\/api\/photos\/([^/]+)\/([0-3])\.jpg$/.exec(path);
  const sizes = file && batchName.exec(file[1])?.[3].split('-').map(Number);
  if (!sizes?.[file[2]]) return error('找不到照片',404);
  const offset = sizes.slice(0,Number(file[2])).reduce((a,b)=>a+b,0);
  const object = await bucket.get(prefix+file[1],{range:{offset,length:sizes[file[2]]}});
  if (!object) return error('找不到照片',404);
  return new Response(object.body,{headers:{'Content-Type':'image/jpeg','X-Content-Type-Options':'nosniff',
    'Cache-Control':'public,max-age=86400','Content-Security-Policy':"default-src 'none'; sandbox"}});
}
async function nursery(request,env) {
  if (request.method==='GET') {
    const rows=await env.DB.prepare('SELECT day,sown,sprouts,stage FROM nursery ORDER BY day').all();
    return Response.json(rows.results,{headers:{'Cache-Control':'no-store'}});
  }
  if (request.method!=='POST') return error('不支援的操作',405);
  if (!await authorize(request,env.OPERATOR_CODE_HASH)) return error('回報代碼不正確',401);
  const {day,sown,sprouts,stage}=await request.json().catch(()=>null)||{};
  const today=new Date(Date.now()+28800000).toISOString().slice(0,10);
  if (typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day)||day<'2026-12-27'||day>today||
      !Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day||
      !Number.isInteger(sown)||sown<1||sown>9999||
      (sprouts!==null&&(!Number.isInteger(sprouts)||sprouts<0||sprouts>sown))||
      !['播種','出芽','子葉','真葉','移植'].includes(stage)) return error('請確認日期、播種粒數和累計發芽數');
  await env.DB.prepare('INSERT INTO nursery(day,sown,sprouts,stage) VALUES(?,?,?,?) ON CONFLICT(day) DO UPDATE SET sown=excluded.sown,sprouts=excluded.sprouts,stage=excluded.stage')
    .bind(day,sown,sprouts,stage).run();
  return Response.json({day,sown,sprouts,stage});
}
const memoHeaders={'Cache-Control':'private, no-store','Vary':'Authorization'};
async function memos(request,env,url){
  const reply=(data,status=200)=>Response.json(data,{status,headers:memoHeaders});
  const fail=(message,status=400)=>reply({error:message},status);
  const board=url.pathname==='/api/board';
  const table=board?'board_posts':'team_memos';
  const token=request.headers.get('X-Board-Key')||'';
  const owner=board&&/^[0-9a-f-]{36}$/.test(token)?
    Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),v=>v.toString(16).padStart(2,'0')).join(''):'';
  if(!board&&!await authorize(request,env.OPERATOR_CODE_HASH))return fail('回報代碼不正確',401);
  const db=env.DB;
  const validDay=d=>typeof d==='string'&&/^20\d\d-\d\d-\d\d$/.test(d)&&
    Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
  const validId=id=>typeof id==='string'&&/^[0-9a-f-]{36}$/.test(id);
  if(request.method==='GET'){
    const id=url.searchParams.get('photo');
    if(id){
      if(!validId(id))return fail('照片識別碼錯誤');
      const row=await db.prepare('SELECT photo,revision FROM '+table+' WHERE id=? AND deleted=0').bind(id).first();
      if(board&&url.searchParams.has('v')&&String(row?.revision)!==url.searchParams.get('v'))return fail('照片版本已變更',404);
      const obj=row?.photo&&await env.BUCKET.get('memo/'+row.photo);
      if(!obj)return fail('找不到照片',404);
      return new Response(obj.body,{headers:{...memoHeaders,'Content-Type':'image/jpeg','X-Content-Type-Options':'nosniff'}});
    }
    const day=url.searchParams.get('day');
    if(!validDay(day))return fail('請確認日期');
    const {results}=await db.prepare('SELECT id,day,author,body,revision,updated,photo IS NOT NULL AS image'+(board?',owner=? AS mine':'')+' FROM '+table+' WHERE day=? AND deleted=0 ORDER BY updated DESC').bind(...(board?[owner,day]:[day])).all();
    const dates=await db.prepare('SELECT DISTINCT day FROM '+table+' WHERE deleted=0 ORDER BY day DESC').all();
    return reply({rows:results,days:dates.results.map(r=>r.day)});
  }
  if(request.method!=='POST')return fail('不支援的操作',405);
  if(Number(request.headers.get('Content-Length'))>2000000)return fail('照片過大',413);
  const data=await request.json().catch(()=>null);
  if(!data||!validDay(data.day)||!validId(data.id)||!Number.isSafeInteger(data.revision)||data.revision<0)return fail('備忘錄資料格式錯誤');
  const {day,id,revision,photo}=data, remove=data.remove===true;
  if(board&&(!owner||!request.headers.get('Content-Type')?.startsWith('application/json')))return fail('請使用留言板發文',403);
  const old=await db.prepare('SELECT day,revision,photo,deleted'+(board?',owner':'')+' FROM '+table+' WHERE id=?').bind(id).first();
  if(board&&old&&old.owner!==owner)return fail('僅原發文瀏覽器可以修改或刪除',403);
  if(board&&!old){
    const today=new Date(Date.now()+28800000).toISOString().slice(0,10);
    if(day>today||day<'2026-12-27')return fail('請選擇有效的留言日期');
    const quota=await db.prepare('SELECT COUNT(*) AS n FROM board_posts WHERE updated>=?').bind(new Date(Date.now()-60000).toISOString()).first();
    if(quota.n>=30)return fail('留言過於頻繁，請稍後再試',429);
  }
  const conflict=()=>fail('這則備忘錄已變更，請先複製內容再重新整理。',409);
  if(old?(old.deleted||day!==old.day||revision!==old.revision):revision!==0||remove)return conflict();
  const author=remove?'':typeof data.author==='string'?data.author.trim():'';
  const body=remove?'':typeof data.body==='string'?data.body.trim():'';
  if(!remove&&(!author||author.length>40||!body||body.length>1000))return fail('請填寫姓名和備忘內容（最多 1000 字）');
  let key=remove||photo===null?null:old?.photo||null;
  if(!remove&&photo!==undefined&&photo!==null){
    if(typeof photo!=='string'||photo.length>1800000)return fail('請使用較小的照片');
    let raw;
    try{raw=atob(photo);}catch{return fail('照片格式錯誤');}
    if(!raw.startsWith('\xff\xd8\xff')||!raw.endsWith('\xff\xd9'))return fail('照片格式錯誤');
    key=crypto.randomUUID();
    await env.BUCKET.put('memo/'+key,Uint8Array.from(raw,c=>c.charCodeAt(0)));
  }
  const now=new Date().toISOString();
  const result=old?await db.prepare('UPDATE '+table+' SET author=?,body=?,photo=?,updated=?,deleted=?,revision=revision+1 WHERE id=? AND revision=? AND deleted=0')
    .bind(author,body,key,now,+remove,id,revision).run():
    board?await db.prepare('INSERT OR IGNORE INTO board_posts(id,day,author,body,photo,updated,owner) VALUES(?,?,?,?,?,?,?)')
    .bind(id,day,author,body,key,now,owner).run():
    await db.prepare('INSERT OR IGNORE INTO team_memos(id,day,author,body,photo,updated) VALUES(?,?,?,?,?,?)')
    .bind(id,day,author,body,key,now).run();
  const changed=result.meta.changes===1;
  const obsolete=changed?old?.photo:key;
  if(obsolete&&key!==old?.photo)await env.BUCKET.delete('memo/'+obsolete).catch(()=>{});
  return changed?reply({id,revision:revision+1}):conflict();
}
export default {
  async fetch(request,env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if(path==='/api/memos'||path==='/api/board')return memos(request,env,url).catch(()=>error('留言服務暫時無法使用',503));
    if(path==='/api/light-hours'&&request.method==='GET')return lightHours(env.DB);
    if (path==='/api/light-plan'&&['GET','POST'].includes(request.method))return lightPlan(request,env);
    if (path==='/api/strips'&&['GET','POST'].includes(request.method))return strips(request,env,false);
    if (path==='/api/strips/report'&&request.method==='POST')return strips(request,env,true);
    if (path === '/api/nursery') return nursery(request,env);
    if (path === '/api/photos' || path.startsWith('/api/photos/'))
      return dailyPhotos(request,env,path).catch(()=>error('照片服務暫時無法使用',503));
    if (path === '/api/lamp' && ['GET','POST'].includes(request.method)) return lamp(request,env,false);
    if (path === '/api/lamp/report' && request.method === 'POST') return lamp(request,env,true);
    if (request.method === 'POST' && ['/api/water','/api/environment'].includes(path))
      return save(request,env,path.slice(5));
    if (request.method !== 'GET' && request.method !== 'HEAD') return error('不支援的操作',405);
    if (path === '/api/dashboard') return dashboard(env.DB);
    if (path === '/api/history') return history(env.DB,url.searchParams);
    const file = ['/', '/tablet','/tablet/','/mobile','/mobile/'].includes(path) ? '/index.html' : path;
    if (file.startsWith('/icon-') && file.endsWith('.png') && Object.hasOwn(assets,file)) {
      return new Response(Uint8Array.from(atob(assets[file]), c => c.charCodeAt(0)),
        {headers:{'Content-Type':'image/png','Cache-Control':'public,max-age=3600'}});
    }
    if (file === '/lettuce.jpg' || file === '/tower.jpg' || (file.startsWith('/garden-') && Object.hasOwn(assets,file))) {
      const bytes = Uint8Array.from(atob(assets[file]), c => c.charCodeAt(0));
      return new Response(bytes,{headers:{'Content-Type':'image/jpeg','Cache-Control':'public,max-age=3600'}});
    }
    if (!Object.hasOwn(types,file)) return error('找不到頁面',404);
    return new Response(assets[file],{headers:{'Content-Type':types[file]+'; charset=utf-8',
      'Content-Security-Policy':"default-src 'self'; img-src 'self' blob:; frame-ancestors 'none'",'Cache-Control':'no-cache'}});
  }
};
