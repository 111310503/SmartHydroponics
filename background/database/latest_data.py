
from .connection import get_connection
from .schema import SENSOR_FIELDS

COLUMNS = ["id", *SENSOR_FIELDS, "created_at"]
COLUMNS_SQL = ", ".join(COLUMNS)

def get_latest_data():
    # 建立資料庫連線
    conn = get_connection()

    try:
        cursor = conn.cursor()

        # 查詢最新一筆資料
        cursor.execute(f"SELECT {COLUMNS_SQL} FROM sensor_data ORDER BY id DESC LIMIT 1")
        row = cursor.fetchone()
        if row is None:
            return None
        return dict(zip(COLUMNS, row))

        

    finally:
        conn.close()


# 單獨執行此檔案時進行測試
if __name__ == "__main__":
    print(get_latest_data())
