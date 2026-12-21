from datetime import datetime

from database.schema import SENSOR_FIELDS, ALERT_RANGES


def validate_sensor_data(data: object) -> dict:
    """驗證感測器資料，回傳通過驗證的欄位字典。"""

    # 驗證 JSON 格式
    if not isinstance(data, dict):
        raise ValueError("請提供有效的 JSON 物件")

    # 不允許未定義的欄位
    unknown = set(data) - set(SENSOR_FIELDS)
    if unknown:
        raise ValueError(f"未定義的欄位：{', '.join(sorted(unknown))}")

    result = {}

    for name, spec in SENSOR_FIELDS.items():
        value = data.get(name)  # 用 get，沒傳不會拋 KeyError

        # 缺值處理
        if value is None:
            if spec["required"]:
                raise ValueError(f"缺少 {name} 欄位")
            continue  # 選填欄位沒給就略過，資料庫存 NULL

        # 驗證資料型別（用 type 而不是 isinstance，才能擋掉 True / False）
        if spec["type"] == "INTEGER":
            if type(value) is not int:
                raise ValueError(f"{name} 必須為整數")
        elif type(value) not in (int, float):
            raise ValueError(f"{name} 必須為數字")

        # 驗證範圍
        if not spec["min"] <= value <= spec["max"]:
            raise ValueError(f"{name} 必須介於 {spec['min']} 到 {spec['max']}")

        result[name] = float(value) if spec["type"] == "REAL" else value

    return result


def validate_limit(raw_limit: str) -> int:
    """驗證歷史資料查詢筆數。"""

    try:
        limit = int(raw_limit)

    except ValueError:
        raise ValueError("limit 必須為整數") from None

    if not 1 <= limit <= 1000:
        raise ValueError("limit 必須介於 1 到 1000")

    return limit

def validate_date(raw: str | None) -> str:
    """驗證日期，格式 YYYY-MM-DD。"""

    if not raw:
        raise ValueError("缺少 date 參數")

    try:
        return datetime.strptime(raw, "%Y-%m-%d").strftime("%Y-%m-%d")
    except ValueError:
        raise ValueError("date 格式應為 YYYY-MM-DD") from None


def validate_month(raw: str | None) -> str:
    """驗證月份，格式 YYYY-MM。"""

    if not raw:
        raise ValueError("缺少 month 參數")

    try:
        return datetime.strptime(raw, "%Y-%m").strftime("%Y-%m")
    except ValueError:
        raise ValueError("month 格式應為 YYYY-MM") from None


def validate_metric(raw: str | None) -> str:
    """驗證異常查詢的指標，必須是 ALERT_RANGES 裡定義的欄位。"""

    if raw is None or raw not in ALERT_RANGES:
        raise ValueError(f"metric 必須是 {', '.join(ALERT_RANGES)} 其中之一")

    return raw
