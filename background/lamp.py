import time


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
