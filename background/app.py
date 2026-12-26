
import sqlite3

from flask import Flask, jsonify, request
from flask_cors import CORS

from database.latest_data import get_latest_data
from database.select_data import get_sensor_data
from database.insert_data import insert_data

from validators import validate_sensor_data, validate_limit
from monitor import monitor, prepare_monitor
from database.init_db import init_db




app = Flask(__name__)
app.config['MONITOR_KEYS'] = prepare_monitor()
app.register_blueprint(monitor)

# 允許前端跨來源存取資料
CORS(app, resources={r"/api/data.*": {"origins": "*"}})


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
# 啟動 Flask 伺服器
# ========================================
if __name__ == '__main__':
    init_db()
    app.run(port=8080)
