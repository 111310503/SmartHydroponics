import csv
import io
import json
import secrets
import sqlite3
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path

from flask import Blueprint, Response, current_app, jsonify, request, send_from_directory
import lamp
import daily_photos
from database.connection import get_connection

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / 'frontend' / 'monitor'
monitor = Blueprint('monitor', __name__)
HEADERS = {
    'environment': ('溫度 °C', '相對溼度 %', '光線 ADC'),
    'water': ('EC µS/cm', '水溫 °C', 'pH', '備註', '塔別'),
}


def prepare_monitor():
    folder = ROOT / 'data'
    folder.mkdir(exist_ok=True)
    path = folder / 'settings.json'
    if not path.exists():
        with path.open('x') as file:
            json.dump(dict(operator_code=secrets.token_urlsafe(12),
                           device_token=secrets.token_urlsafe(24)), file, indent=2)
    with closing(get_connection()) as db:
        daily_photos.setup(db)
        for name in ('0000_monitor.sql', '0001_lamp.sql','0003_strips.sql','0004_light_plan.sql','0005_light_hours.sql'):
            db.executescript((ROOT / 'cloud/drizzle' / name).read_text(encoding='utf8'))
        daily_photos.setup_water(db)
    return json.loads(path.read_text())


@monitor.route('/api/nursery', methods=['GET','POST'])
def nursery():
    with closing(get_connection()) as db, db:
        if request.method == 'GET':
            return jsonify(daily_photos.nursery(db)), 200, {'Cache-Control':'no-store'}
        expected = 'Bearer ' + current_app.config['MONITOR_KEYS']['operator_code']
        if not secrets.compare_digest(request.headers.get('Authorization','').encode(),expected.encode()):
            return jsonify(error='回報代碼不正確'),401
        body = request.get_json(silent=True)
        if not isinstance(body,dict):
            return jsonify(error='資料格式錯誤'),400
        try:
            return jsonify(daily_photos.nursery(db,body))
        except ValueError as exc:
            return jsonify(error=str(exc)),400


@monitor.route('/api/photos', methods=['GET','POST'])
def daily_album():
    with closing(get_connection()) as db, db:
        if request.method != 'POST':
            return jsonify(daily_photos.listing(db)), 200, {'Cache-Control':'no-store'}
        expected = 'Bearer ' + current_app.config['MONITOR_KEYS']['operator_code']
        if not secrets.compare_digest(request.headers.get('Authorization','').encode(), expected.encode()):
            return jsonify(error='回報代碼不正確'), 401
        if not 0 < (request.content_length or 0) <= 6000000:
            return jsonify(error='照片過大或格式不符'), 413
        try:
            return jsonify(daily_photos.save(db,request.get_json(silent=True))), 201
        except ValueError as exc:
            return jsonify(error=str(exc)), 400


@monitor.get('/api/photos/<int:key>.jpg')
def daily_picture(key):
    with closing(get_connection()) as db:
        data = daily_photos.picture(db,key)
        if not data:
            return jsonify(error='找不到照片'), 404
        return Response(data, mimetype='image/jpeg', headers={'X-Content-Type-Options':'nosniff'})


@monitor.get('/api/lamp')
@monitor.get('/api/strips')
@monitor.get('/api/light-plan')
@monitor.get('/api/light-hours')
def lamp_status():
    with closing(get_connection()) as db:
        if request.path=='/api/light-hours':
            return jsonify(lamp.light_hours(db)),200,{'Cache-Control':'no-store'}
        if request.path=='/api/light-plan':
            return jsonify(lamp.light_plan(db)),200,{'Cache-Control':'no-store'}
        if request.path=='/api/strips':
            return jsonify(lamp.strips(db)),200,{'Cache-Control':'no-store'}
        return jsonify(lamp.status(db)), 200, {'Cache-Control': 'no-store'}


@monitor.post('/api/lamp')
@monitor.post('/api/lamp/report')
@monitor.post('/api/strips')
@monitor.post('/api/strips/report')
@monitor.post('/api/light-plan')
def lamp_update():
    device = request.path.endswith('/report')
    key = 'device_token' if device else 'operator_code'
    expected = 'Bearer ' + current_app.config['MONITOR_KEYS'][key]
    if not secrets.compare_digest(request.headers.get('Authorization', '').encode(), expected.encode()):
        return jsonify(error='寫入代碼不正確'), 401
    try:
        with closing(get_connection()) as db, db:
            if request.path=='/api/light-plan':
                return jsonify(lamp.light_plan(db,request.get_json(silent=True) or {}))
            if request.path.startswith('/api/strips'):
                return jsonify(lamp.strips(db, request.get_json(silent=True) or {}, device))
            return jsonify(lamp.update(db, request.get_json(silent=True), device))
    except ValueError as exc:
        return jsonify(error=str(exc)), 400


@monitor.route('/')
@monitor.route('/tablet')
@monitor.route('/mobile', strict_slashes=False)
def home():
    return send_from_directory(WEB, 'index.html')


@monitor.route('/legacy/<path:name>')
def legacy(name):
    return send_from_directory(ROOT / 'frontend', name)


@monitor.route('/<name>')
def asset(name):
    return send_from_directory(WEB, name)


def timestamp(value):
    return value.astimezone(timezone.utc).isoformat(timespec='milliseconds')


def reading(data, key, low, high):
    number = data.get(key)
    if type(number) not in (int, float) or not low <= number <= high:
        raise ValueError(f'{key} 須為 {low} 到 {high} 的數值')
    return number


def parse_water(data):
    measured = datetime.fromisoformat(str(data.get('measured_at')))
    if measured.tzinfo is None or measured > datetime.now(timezone.utc) + timedelta(minutes=5):
        raise ValueError('請確認量測時間與時區')
    scale = {'uS/cm': 1, 'mS/cm': 1000}.get(str(data.get('ec_unit')))
    note = data.get('note', '')
    if not scale or not isinstance(note, str) or len(note) > 200:
        raise ValueError('請確認 EC 單位與備註長度')
    return (timestamp(measured), reading(data, 'ec', 0, 1000000 / scale) * scale,
            reading(data, 'water_temperature', -20, 100), reading(data, 'ph', 0, 14), note.strip())


@monitor.post('/api/environment')
@monitor.post('/api/water')
def save():
    water = request.path == '/api/water'
    key = 'operator_code' if water else 'device_token'
    expected = 'Bearer ' + current_app.config['MONITOR_KEYS'][key]
    if not secrets.compare_digest(request.headers.get('Authorization', '').encode(), expected.encode()):
        return jsonify(error='寫入代碼不正確'), 401
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify(error='請提供 JSON 物件'), 400
    try:
        if water:
            entries = daily_photos.water_entries(data, parse_water)
            with closing(get_connection()) as db, db:
                ids = [db.execute('INSERT INTO water(measured_at,ec,water_temperature,ph,note,tower) VALUES(?,?,?,?,?,?)', v).lastrowid for v in entries]
            return jsonify(id=ids[0], ids=ids), 201
        else:
            light = reading(data, 'light_raw', 0, 4095)
            if type(light) is not int:
                raise ValueError('ADC 須為整數')
            values = (timestamp(datetime.now(timezone.utc)), reading(data, 'temperature', -50, 100),
                      reading(data, 'humidity', 0, 100), light)
            sql = 'INSERT INTO environment(measured_at,temperature,humidity,light_raw) VALUES(?,?,?,?)'
    except (ValueError, OverflowError) as exc:
        return jsonify(error=str(exc)), 400
    with closing(get_connection()) as db, db:
        return jsonify(id=db.execute(sql, values).lastrowid), 201


@monitor.get('/api/dashboard')
def dashboard():
    now = datetime.now(timezone.utc)
    result = {'server_time': timestamp(now)}
    with closing(get_connection()) as db:
        db.row_factory = sqlite3.Row
        result['waters'] = daily_photos.latest_water(db)
        for table in HEADERS:
            row = db.execute(f'SELECT * FROM {table} ORDER BY measured_at DESC,id DESC LIMIT 1').fetchone()
            result[table] = dict(row) if row else None
        rows = db.execute("""
            SELECT unixepoch(measured_at)/300*300 AS bucket, avg(temperature) AS temperature,
                   avg(humidity) AS humidity, avg(light_raw) AS light_raw
            FROM environment WHERE measured_at >= ? GROUP BY bucket ORDER BY bucket
        """, (timestamp(now-timedelta(days=1)),))
        result['trend'] = [dict(row) for row in rows]
    return jsonify(result)


@monitor.get('/api/history')
def history():
    kind = request.args.get('kind', 'environment')
    if kind not in HEADERS:
        return jsonify(error='未知紀錄類型'), 400
    export = request.args.get('format') == 'csv'
    with closing(get_connection()) as db:
        db.row_factory = sqlite3.Row
        if 'day' in request.args:
            result = daily_photos.readings(db, request.args['day'])
            return jsonify(result) if result else (jsonify(error='日期無效'), 400)
        where = daily_photos.water_filter(kind, request.args.get('tower'))
        sql = f'SELECT * FROM {kind}{where} ORDER BY measured_at DESC,id DESC'
        rows = db.execute(sql if export else sql + ' LIMIT 100').fetchall()
    if not export:
        return jsonify(records=[dict(row) for row in rows])
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(('量測時間 UTC', *HEADERS[kind]))
    for row in rows:
        values = list(row)[1:]
        if kind == 'water':
            values[-1] = values[-1] or '未分塔'
        if kind == 'water' and values[-2].lstrip().startswith(('=', '+', '-', '@')):
            values[-2] = "'" + values[-2]
        writer.writerow(values)
    return Response(output.getvalue().encode('utf-8-sig'), mimetype='text/csv',
                    headers={'Content-Disposition': f'attachment; filename="{kind}.csv"'})
