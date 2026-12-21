import sqlite3
import sys
from datetime import datetime, timezone

from .connection import get_connection

TEMP_COLUMN_ON_PI = "air_temp"   # Pi 上的溫度欄位名稱，若是 air_temp 就改這裡


def import_pi(pi_db_path: str) -> int:
    src = sqlite3.connect(pi_db_path)
    rows = src.execute(
        f"SELECT timestamp, {TEMP_COLUMN_ON_PI}, humidity FROM sensor_data ORDER BY timestamp"
    ).fetchall()
    src.close()

    conn = get_connection()
    added = 0
    try:
        for ts_ms, temp, hum in rows:
            # 毫秒整數 → UTC 文字，和 Flask 的 created_at 格式一樣
            created_at = datetime.fromtimestamp(ts_ms / 1000, tz=timezone.utc) \
                                 .strftime("%Y-%m-%d %H:%M:%S")
            # 同一個時間已經有資料就略過，重複執行不會匯入兩次
            cur = conn.execute(
                """INSERT INTO sensor_data (created_at, air_temp, humidity)
                   SELECT ?, ?, ?
                   WHERE NOT EXISTS (SELECT 1 FROM sensor_data WHERE created_at = ?)""",
                (created_at, temp, hum, created_at),
            )
            added += cur.rowcount
        conn.commit()
    finally:
        conn.close()
    return added


if __name__ == "__main__":
    n = import_pi(sys.argv[1] if len(sys.argv) > 1 else "pi_copy.db")
    print(f"匯入完成，新增 {n} 筆")