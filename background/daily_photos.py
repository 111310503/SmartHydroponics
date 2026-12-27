import base64
from datetime import date, datetime, timedelta


def readings(db, day):
    try:
        start = datetime.strptime(day, '%Y-%m-%d') - timedelta(hours=8)
        end = start + timedelta(days=1)
    except (ValueError, OverflowError):
        return None
    bounds = tuple(v.isoformat(timespec='milliseconds')+'+00:00' for v in (start, end))
    period = ' WHERE measured_at >= ? AND measured_at < ?'
    air = db.execute('SELECT count(*) AS n, avg(temperature) AS mean, max(temperature) AS peak FROM environment'+period, bounds).fetchone()
    water = db.execute('SELECT measured_at,ec,ph FROM water'+period+' ORDER BY measured_at DESC,id DESC LIMIT 1', bounds).fetchone()
    return dict(day=day, air=dict(air), water=dict(water) if water else None)


def setup(db):
    db.execute('CREATE TABLE IF NOT EXISTS daily_photos (id INTEGER PRIMARY KEY, day TEXT NOT NULL, jpeg BLOB NOT NULL)')


def describe(day, key):
    return {'date': day, 'src': f'/api/photos/{key}.jpg'}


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
