# 欄位定義：型態、範圍、是否必填
SENSOR_FIELDS = {
    "water_temp": {"type": "REAL",    "min": -10, "max": 100,    "required": True},
    "air_temp":   {"type": "REAL",    "min": -10, "max": 100,    "required": False},
    "humidity":   {"type": "REAL",    "min": 0,   "max": 100,    "required": True},
    "ec":         {"type": "REAL",    "min": 0,   "max": 20,     "required": False},
    "ph":         {"type": "REAL",    "min": 0,   "max": 14,     "required": False},
    "level":      {"type": "INTEGER", "min": 0,   "max": 1,      "required": False},
    "light":      {"type": "REAL",    "min": 0,   "max": 100000, "required": False},
    "light_on":   {"type": "INTEGER", "min": 0,   "max": 1,      "required": False},
}