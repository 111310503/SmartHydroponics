import base64
import time
from datetime import date, datetime, timedelta, timezone


def readings(db, day):
    try:
        start = datetime.strptime(day, '%Y-%m-%d') - timedelta(hours=8)
        end = start + timedelta(days=1)
    except (ValueError, OverflowError):
        return None
    bounds = tuple(v.isoformat(timespec='milliseconds')+'+00:00' for v in (start, end))
    period = ' WHERE measured_at >= ? AND measured_at < ?'
    air = db.execute('SELECT count(*) AS n, avg(temperature) AS mean, max(temperature) AS peak FROM environment'+period, bounds).fetchone()
    waters = latest_water(db, period, bounds)
    return dict(day=day, air=dict(air), waters=waters, water=waters[0] if waters else None)


def setup_water(db):
    if not any(row[1] == 'tower' for row in db.execute('PRAGMA table_info(water)')):
        db.execute("ALTER TABLE water ADD COLUMN tower TEXT CHECK(tower IN ('A','B'))")
    db.execute("CREATE INDEX IF NOT EXISTS water_by_tower ON water(tower,measured_at DESC,id DESC)")


def latest_water(db, period='', bounds=()):
    fields = 'tower,measured_at,ec,water_temperature,ph' if period else '*'
    return [dict(row) for row in db.execute(
        'SELECT '+fields+' FROM (SELECT *,ROW_NUMBER() OVER (PARTITION BY tower ORDER BY measured_at DESC,id DESC) AS position FROM water'
        + period + ') WHERE position=1 ORDER BY measured_at DESC,id DESC', bounds)]


def water_entries(data, parse):
    rows = data.get('readings', [data])
    if not isinstance(rows, list) or len(rows) not in (1, 2):
        raise ValueError('請選擇 A 塔或 B 塔')
    values = []
    seen = set()
    for row in rows:
        if not isinstance(row, dict) or row.get('tower') not in ('A', 'B') or row['tower'] in seen:
            raise ValueError('每塔限一筆，請確認塔別')
        seen.add(row['tower'])
        values.append(parse({'measured_at': data.get('measured_at'), **row}) + (row['tower'],))
    return values


def water_filter(kind, tower):
    if kind != 'water' or not tower:
        return ''
    return {'A': " WHERE tower='A'", 'B': " WHERE tower='B'", 'unknown': ' WHERE tower IS NULL'}.get(tower, ' WHERE 0')



def setup(db):
    db.execute('CREATE TABLE IF NOT EXISTS nursery(day TEXT PRIMARY KEY,sown INTEGER NOT NULL,sprouts INTEGER,stage TEXT NOT NULL)')
    db.execute('CREATE TABLE IF NOT EXISTS daily_photos (id INTEGER PRIMARY KEY, day TEXT NOT NULL, jpeg BLOB NOT NULL)')


def describe(day, key):
    if day.startswith(('A','B')):
        return dict(describe(day[16:],key),tower=day[0],views=int(day[1]),taken=int(day[2:15]))
    if day.startswith('seed-'):
        return {'date':day[5:], 'batch':3, 'src':f'/api/photos/{key}.jpg'}
    return {'date': day, 'src': f'/api/photos/{key}.jpg'}


def nursery(db, body=None):
    if body is None:
        return [dict(zip(('day','sown','sprouts','stage'),row)) for row in db.execute('SELECT day,sown,sprouts,stage FROM nursery ORDER BY day')]
    day, sown, sprouts, stage = (body.get(k) for k in ('day','sown','sprouts','stage'))
    today = datetime.now(timezone(timedelta(hours=8))).date().isoformat()
    if (not isinstance(day,str) or not '2026-12-27' <= day <= today or date.fromisoformat(day).isoformat()!=day
            or type(sown) is not int or not 1 <= sown <= 9999
            or (sprouts is not None and (type(sprouts) is not int or not 0 <= sprouts <= sown))
            or stage not in ('播種','出芽','子葉','真葉','移植')):
        raise ValueError('請確認日期、播種粒數和累計發芽數')
    db.execute('INSERT INTO nursery VALUES(?,?,?,?) ON CONFLICT(day) DO UPDATE SET sown=excluded.sown,sprouts=excluded.sprouts,stage=excluded.stage',
               (day,sown,sprouts,stage))
    return dict(day=day,sown=sown,sprouts=sprouts,stage=stage)


def listing(db):
    return [describe(day, key) for key, day in db.execute('SELECT id, day FROM daily_photos ORDER BY id')]


def picture(db, key):
    row = db.execute('SELECT jpeg FROM daily_photos WHERE id=?', (key,)).fetchone()
    return row[0] if row else None


def save(db, body):
    if not isinstance(body, dict):
        raise ValueError('資料格式錯誤')
    day, photos = body.get('date'), body.get('photos')
    if not isinstance(day, str) or not '1901-01-01' <= day <= '2100-12-31' or date.fromisoformat(day).isoformat() != day:
        raise ValueError('請確認日期')
    if not isinstance(photos, list) or not 1 <= len(photos) <= 4:
        raise ValueError('請選擇 1～4 張照片')
    if body.get('batch') == 3:
        if day < '2026-12-27':
            raise ValueError('早於第三批播種日')
        day = 'seed-'+day
    if 'tower' in body:
        views=body.get('views')
        if body['tower'] not in ('A','B') or type(views) is not int or views!=2 or len(photos)!=2:
            raise ValueError('請確認組別與照片數量')
        day=f"{body['tower']}{views}{int(time.time()*1000)}-{day}"
    images = []
    for item in photos:
        if not isinstance(item, str) or len(item) > 1400000:
            raise ValueError('照片過大或格式不符')
        data = base64.b64decode(item, validate=True)
        if len(data) < 100 or not data.startswith(b'\xff\xd8\xff') or not data.endswith(b'\xff\xd9'):
            raise ValueError('照片格式錯誤')
        images.append(data)
    return [describe(day, db.execute('INSERT INTO daily_photos(day,jpeg) VALUES (?,?)',
                                     (day, image)).lastrowid) for image in images]
