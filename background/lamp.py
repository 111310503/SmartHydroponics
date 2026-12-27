import time


def strips(db, data=None, device=False):
    now = int(time.time())
    if data is None:
        row = db.execute('SELECT reported,seen,target,expires FROM strips WHERE id=1').fetchone()
        if not row or row[1] < now-15:
            return dict(online=False, mask=None, pending=None)
        return dict(online=True, mask=row[0], pending=row[2] if (row[3] or 0)>now else None)
    mask = data.get('mask') if isinstance(data, dict) else None
    if type(mask) is not int or not 0 <= mask <= 255:
        raise ValueError('燈條狀態無效')
    if device:
        db.execute("""INSERT INTO strips(id,reported,seen) VALUES(1,?,?)
          ON CONFLICT(id) DO UPDATE SET reported=excluded.reported,seen=excluded.seen,
          expires=CASE WHEN target=excluded.reported THEN NULL ELSE expires END""",(mask,now))
        pending = strips(db)['pending']
        return {'command':-1 if pending is None else pending}
    before = data.get('before')
    if type(before) is not int or not 0 <= before <= 255:
        raise ValueError('缺少原始狀態')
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
