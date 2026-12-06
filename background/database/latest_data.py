
from .connection import get_connection


def get_latest_data():
    # 建立資料庫連線
    conn = get_connection()

    try:
        cursor = conn.cursor()

        # 查詢最新一筆資料
        cursor.execute("""
            SELECT id, temperature, humidity, created_at
            FROM sensor_data
            ORDER BY id DESC
            LIMIT 1
        """)

        row = cursor.fetchone()

        # 判斷是否有資料
        if row is None:
            return None

        # 將資料轉換成字典
        data = {
            "id": row[0],
            "temperature": row[1],
            "humidity": row[2],
            "created_at": row[3]
        }

        return data

    finally:
        conn.close()


# 單獨執行此檔案時進行測試
if __name__ == "__main__":
    result = get_latest_data()
    print(result)
