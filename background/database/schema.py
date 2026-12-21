# 欄位定義：型態、範圍、是否必填
SENSOR_FIELDS = {
    "air_temp": {"type": "REAL", "min": -10, "max": 60,  "required": True},
    "humidity": {"type": "REAL", "min": 0,   "max": 100, "required": True},
}