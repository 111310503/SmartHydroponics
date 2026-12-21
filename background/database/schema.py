# 欄位定義：型態、範圍、是否必填
SENSOR_FIELDS = {
    "air_temp": {"type": "REAL", "min": -10, "max": 60,  "required": True},
    "humidity": {"type": "REAL", "min": 0,   "max": 100, "required": True},
}

# 異常判斷標準（養殖上不理想的範圍）：超出這個範圍的資料仍會寫入，但會被列為異常
# 和 SENSOR_FIELDS 的 min / max 不同：那是感測器可能出現的數值，超出就拒絕寫入
# 數值請依你的魚種與植物調整
ALERT_RANGES = {
    "air_temp": (18, 32),
    "humidity": (40, 90),
}
