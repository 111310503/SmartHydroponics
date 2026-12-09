
from .connection import get_connection
from .schema import SENSOR_FIELDS


def init_db():
    """初始化資料庫及感測器資料表。"""

    # 建立資料庫連線
    conn = get_connection()

    try:
        # 建立游標
        conn.execute("""
            CREATE TABLE IF NOT EXISTS sensor_data (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
        """)

        existing = {row[1] for row in conn.execute("PRAGMA table_info(sensor_data)")}

        # 舊欄位 temperature 改名為 water_temp，保留原有資料
        if "temperature" in existing and "water_temp" not in existing:
            conn.execute("ALTER TABLE sensor_data RENAME COLUMN temperature TO water_temp")
            existing.discard("temperature")
            existing.add("water_temp")

        for name, spec in SENSOR_FIELDS.items():
            if name not in existing:
                conn.execute(f"ALTER TABLE sensor_data ADD COLUMN {name} {spec['type']}")
                print(f"已新增欄位：{name}")

        # 提交交易
        conn.commit()

        print("資料庫連接成功！")
        print("sensor_data 資料表建立完成！")

    finally:
        # 確保資料庫連線被關閉
        conn.close()


# 以模組方式執行時初始化資料庫
if __name__ == "__main__":
    init_db()
