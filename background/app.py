
import sqlite3

from flask import Flask, jsonify, request
from flask_cors import CORS

from database.latest_data import get_latest_data
from database.select_data import get_sensor_data
from database.insert_data import insert_data
from database.stats_data import get_day_hourly, get_month_daily, get_anomalies

from validators import validate_sensor_data, validate_limit
from validators import validate_date, validate_month, validate_metric




app = Flask(__name__)

# 允許前端跨來源存取資料
CORS(app)


# ========================================
# API 1：取得最新一筆感測器資料
# ========================================
@app.route('/api/data', methods=['GET'])
def get_data():

    try:
        data = get_latest_data()

        if data is None:
            return jsonify({
                "message": "目前沒有感測器資料"
            }), 404

        return jsonify(data), 200

    except sqlite3.Error:
        app.logger.exception("資料庫查詢失敗")

        return jsonify({
            "message": "資料庫查詢失敗"
        }), 500


# ========================================
# API 2：取得歷史感測器資料
# ========================================
@app.route('/api/data/history', methods=['GET'])
def get_history():

    # 驗證查詢參數
    try:
        raw_limit = request.args.get('limit', '100')
        limit = validate_limit(raw_limit)

    except ValueError as e:
        return jsonify({
            "message": str(e)
        }), 400

    # 查詢資料庫
    try:
        data = get_sensor_data(limit)

        return jsonify(data), 200

    except sqlite3.Error:
        app.logger.exception("歷史資料查詢失敗")

        return jsonify({
            "message": "資料庫查詢失敗"
        }), 500


# ========================================
# API 3：新增感測器資料
# ========================================
@app.route('/api/data', methods=['POST'])
def add_data():

    # 解析及驗證 JSON 資料
    try:
        data = request.get_json(silent=True)

        validated = validate_sensor_data(data)

    except ValueError as e:
        return jsonify({
            "message": str(e)
        }), 400

    # 寫入資料庫
    try:
        data_id = insert_data(validated)

        return jsonify({
            "message": "感測器資料新增成功",
            "id": data_id
        }), 201

    except sqlite3.Error:
        app.logger.exception("感測器資料新增失敗")

        return jsonify({
            "message": "資料庫寫入失敗"
        }), 500


# ========================================
# API 4：單日每小時統計（台北時間）
# GET /api/data/day?date=2026-12-19
# ========================================
@app.route('/api/data/day', methods=['GET'])
def get_day():

    try:
        date_str = validate_date(request.args.get('date'))

    except ValueError as e:
        return jsonify({
            "message": str(e)
        }), 400

    try:
        return jsonify(get_day_hourly(date_str)), 200

    except sqlite3.Error:
        app.logger.exception("單日統計查詢失敗")

        return jsonify({
            "message": "資料庫查詢失敗"
        }), 500


# ========================================
# API 5：整月每天統計（台北時間）
# GET /api/data/month?month=2026-12
# ========================================
@app.route('/api/data/month', methods=['GET'])
def get_month():

    try:
        month_str = validate_month(request.args.get('month'))

    except ValueError as e:
        return jsonify({
            "message": str(e)
        }), 400

    try:
        return jsonify(get_month_daily(month_str)), 200

    except sqlite3.Error:
        app.logger.exception("整月統計查詢失敗")

        return jsonify({
            "message": "資料庫查詢失敗"
        }), 500


# ========================================
# API 6：異常資料查詢
# GET /api/data/anomalies?month=2026-12&metric=air_temp
# ========================================
@app.route('/api/data/anomalies', methods=['GET'])
def get_anomaly_list():

    try:
        month_str = validate_month(request.args.get('month'))
        metric = validate_metric(request.args.get('metric'))

    except ValueError as e:
        return jsonify({
            "message": str(e)
        }), 400

    try:
        return jsonify(get_anomalies(month_str, metric)), 200

    except sqlite3.Error:
        app.logger.exception("異常資料查詢失敗")

        return jsonify({
            "message": "資料庫查詢失敗"
        }), 500


# ========================================
# 啟動 Flask 伺服器
# ========================================
if __name__ == '__main__':
    app.run(host="0.0.0.0", port=8080)
