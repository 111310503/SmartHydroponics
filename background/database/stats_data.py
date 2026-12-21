"""依台北時間統計感測器資料：單日每小時、整月每天、異常資料。

資料庫的 created_at 是 UTC，所以分日、分時都要加 8 小時，
否則台北凌晨 0 點到 8 點的資料會被算到前一天。
"""

from .connection import get_connection
from .schema import SENSOR_FIELDS, ALERT_RANGES

TZ = "'+8 hours'"

# 每個欄位都算 平均、最低、最高，欄位名稱來自 schema，不是使用者輸入
_STAT_SQL = ", ".join(
    f"ROUND(AVG({f}), 2), MIN({f}), MAX({f})" for f in SENSOR_FIELDS
)
_STAT_KEYS = [f"{f}_{s}" for f in SENSOR_FIELDS for s in ("avg", "min", "max")]


def _grouped(group_sql: str, group_key: str, where_sql: str, value: str) -> list[dict]:
    conn = get_connection()
    try:
        rows = conn.execute(
            f"""
            SELECT {group_sql} AS g, COUNT(*), {_STAT_SQL}
            FROM sensor_data
            WHERE {where_sql} = ?
            GROUP BY g
            ORDER BY g
            """,
            (value,),
        ).fetchall()
    finally:
        conn.close()

    keys = [group_key, "count", *_STAT_KEYS]
    return [dict(zip(keys, row)) for row in rows]


def get_day_hourly(date_str: str) -> list[dict]:
    """某一天（台北時間，YYYY-MM-DD）每小時的統計，hour 為 0 到 23。"""
    return _grouped(
        f"CAST(strftime('%H', created_at, {TZ}) AS INTEGER)",
        "hour",
        f"date(created_at, {TZ})",
        date_str,
    )


def get_month_daily(month_str: str) -> list[dict]:
    """某個月（台北時間，YYYY-MM）每天的統計，day 為 YYYY-MM-DD。"""
    return _grouped(
        f"date(created_at, {TZ})",
        "day",
        f"strftime('%Y-%m', created_at, {TZ})",
        month_str,
    )


MAX_ANOMALIES = 500


def get_anomalies(month_str: str, metric: str) -> list[dict]:
    """某個月內，指定欄位超出 ALERT_RANGES 的資料（最多 MAX_ANOMALIES 筆）。

    metric 必須先經過 validate_metric 驗證，因為欄位名稱無法用 ? 帶入。
    """
    if metric not in ALERT_RANGES:
        raise ValueError(f"未定義的指標：{metric}")

    low, high = ALERT_RANGES[metric]

    conn = get_connection()
    try:
        rows = conn.execute(
            f"""
            SELECT id, datetime(created_at, {TZ}), {metric}
            FROM sensor_data
            WHERE strftime('%Y-%m', created_at, {TZ}) = ?
              AND ({metric} < ? OR {metric} > ?)
            ORDER BY id
            LIMIT ?
            """,
            (month_str, low, high, MAX_ANOMALIES),
        ).fetchall()
    finally:
        conn.close()

    return [
        {
            "id": r[0],
            "time": r[1],          # 已是台北時間
            "value": r[2],
            "reason": "過低" if r[2] < low else "過高",
        }
        for r in rows
    ]
