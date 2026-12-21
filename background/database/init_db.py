from .connection import get_connection
from .schema import SENSOR_FIELDS


def init_db():
    """建立資料表，並自動補上缺少的欄位。"""

    conn = get_connection()

    try:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS sensor_data (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
        """)

        existing = {row[1] for row in conn.execute("PRAGMA table_info(sensor_data)")}

        for name, spec in SENSOR_FIELDS.items():
            if name not in existing:
                conn.execute(f"ALTER TABLE sensor_data ADD COLUMN {name} {spec['type']}")
                print(f"已新增欄位：{name}")

        conn.commit()
        print("sensor_data 資料表就緒！")

    finally:
        conn.close()


if __name__ == "__main__":
    init_db()
