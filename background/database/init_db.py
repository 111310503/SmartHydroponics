
from .connection import get_connection


def init_db():
    """初始化資料庫及感測器資料表。"""

    # 建立資料庫連線
    conn = get_connection()

    try:
        # 建立游標
        cursor = conn.cursor()

        # 建立感測器資料表
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS sensor_data (
                id INTEGER PRIMARY KEY,
                temperature REAL,
                humidity REAL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
        """)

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
