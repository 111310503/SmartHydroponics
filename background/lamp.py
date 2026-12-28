import time
import re


def light_plan(db, body=None):
    if body is not None:
        if not isinstance(body, dict):
            raise ValueError('資料格式錯誤')
        tower, enabled, start, stop = (body.get(k) for k in ('tower','enabled','start','stop'))
        if (tower not in ('A','B') or type(enabled) is not bool or start==stop or
            not all(isinstance(t,str) and re.fullmatch(r'([01]\d|2[0-3]):[0-5]\d',t) for t in (start,stop))):
            raise ValueError('請確認組別和排程時間')
        db.execute('INSERT OR REPLACE INTO light_plan(tower,enabled,start,stop) VALUES(?,?,?,?)',(tower,int(enabled),start,stop))
    return dict(plans=[dict(zip(('tower','enabled','start','stop'),r)) for r in db.execute('SELECT tower,enabled,start,stop FROM light_plan ORDER BY tower')])


def scheduled(mask, plans, now):
    t=time.strftime('%H:%M',time.gmtime(now+28800))
    for p in plans:
        if p['enabled']:
            bits=15 if p['tower']=='A' else 240
            a,b=p['start'],p['stop']
            on=a<=t<b if a<b else (t>=a or t<b)
            mask=mask|bits if on else mask&~bits
    return mask


ACCRUE_HOURS = """WITH pulse AS (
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
ON CONFLICT(day) DO UPDATE SET tracked=tracked+excluded.tracked,a=a+excluded.a,b=b+excluded.b"""


def light_hours(db):
    rows=db.execute('SELECT day,tracked,a,b FROM light_hours ORDER BY day DESC LIMIT 3660')
    return dict(days=[dict(zip(('day','tracked','a','b'),r)) for r in rows],**light_plan(db))


def strips(db, data=None, device=False):
    now = int(time.time())
    if data is None:
        plans=light_plan(db)['plans']
        row = db.execute('SELECT reported,seen,target,expires FROM strips WHERE id=1').fetchone()
        if not row or row[1] < now-15:
            return dict(online=False, mask=None, pending=None,plans=plans)
        goal=scheduled(row[2] if (row[3] or 0)>now else row[0],plans,now)
        return dict(online=True, mask=row[0], pending=goal if goal!=row[0] else None,plans=plans)
    mask = data.get('mask') if isinstance(data, dict) else None
    if type(mask) is not int or not 0 <= mask <= 255:
        raise ValueError('燈條狀態無效')
    if device:
        db.execute(ACCRUE_HOURS,(now,))
        db.execute("""INSERT INTO strips(id,reported,seen) VALUES(1,?,?)
          ON CONFLICT(id) DO UPDATE SET reported=excluded.reported,seen=excluded.seen,
          expires=CASE WHEN target=excluded.reported THEN NULL ELSE expires END""",(mask,now))
        pending = strips(db)['pending']
        return {'command':-1 if pending is None else pending}
    before = data.get('before')
    if type(before) is not int or not 0 <= before <= 255:
        raise ValueError('缺少原始狀態')
    if any(p['enabled'] and (mask^before)&(15 if p['tower']=='A' else 240) for p in light_plan(db)['plans']):
        raise ValueError('請先停用該組排程')
    if not db.execute("""UPDATE strips SET target=?,expires=? WHERE id=1 AND seen>=?
      AND reported=? AND (expires IS NULL OR expires<=?)""",(mask,now+15,now-15,before,now)).rowcount:
        raise ValueError('控制板離線或狀態已變更')
    return strips(db)


def status(db):
    row = db.execute('SELECT reported,seen,target,expires FROM lamp WHERE id=1').fetchone()
    now = int(time.time())
    if not row or row[1] < now - 30:
        return {'online': False, 'on': None, 'pending': None}
    pending = bool(row[2]) if row[3] and row[3] > now else None
    return {'online': True, 'on': bool(row[0]), 'pending': pending}


def update(db, data, device):
    if not isinstance(data, dict) or type(data.get('on')) is not bool:
        raise ValueError('請指定開關狀態')
    now = int(time.time())
    on = int(data['on'])
    if device:
        db.execute("""
            INSERT INTO lamp(id,reported,seen) VALUES(1,?,?)
            ON CONFLICT(id) DO UPDATE SET reported=excluded.reported,seen=excluded.seen,
            expires=CASE WHEN target=excluded.reported THEN NULL ELSE expires END
        """, (on, now))
        pending = status(db)['pending']
        return {'command': -1 if pending is None else int(pending)}
    result = db.execute("""
        UPDATE lamp SET target=?,expires=?
        WHERE id=1 AND seen>=? AND reported<>? AND (expires IS NULL OR expires<=?)
    """, (on, now+30, now-30, on, now))
    if not result.rowcount:
        raise ValueError('控制板離線或狀態已變更，請重新確認。')
    return status(db)
