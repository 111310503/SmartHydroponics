
# 感測器數值範圍
MIN_TEMPERATURE = -10
MAX_TEMPERATURE = 100

MIN_HUMIDITY = 0
MAX_HUMIDITY = 100


def validate_sensor_data(data: dict) -> tuple[float, float]:
    """驗證感測器資料，回傳溫度與濕度。"""

    # 驗證 JSON 格式
    if not isinstance(data, dict):
        raise ValueError("請提供有效的 JSON 物件")

    # 驗證必要欄位
    if "temperature" not in data or "humidity" not in data:
        raise ValueError("缺少 temperature 或 humidity 欄位")

    temperature = data["temperature"]
    humidity = data["humidity"]

    # 驗證資料型別
    if (
        type(temperature) not in (int, float)
        or type(humidity) not in (int, float)
    ):
        raise ValueError("溫度與濕度必須為數字")

    # 驗證溫度範圍
    if not MIN_TEMPERATURE <= temperature <= MAX_TEMPERATURE:
        raise ValueError("溫度必須介於 -10 到 100")

    # 驗證濕度範圍
    if not MIN_HUMIDITY <= humidity <= MAX_HUMIDITY:
        raise ValueError("濕度必須介於 0 到 100")

    return float(temperature), float(humidity)


def validate_limit(raw_limit: str) -> int:
    """驗證歷史資料查詢筆數。"""

    try:
        limit = int(raw_limit)

    except ValueError:
        raise ValueError("limit 必須為整數") from None

    if not 1 <= limit <= 1000:
        raise ValueError("limit 必須介於 1 到 1000")

    return limit
