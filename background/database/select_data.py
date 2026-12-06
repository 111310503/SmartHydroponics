
from .connection import get_connection


def get_sensor_data(limit: int = 100) -> list[dict]:
    """查詢最近指定筆數的感測器資料。"""

    # 建立資料庫連線
    conn = get_connection()

    try:
        cursor = conn.cursor()

        # 查詢最近的感測器資料
        cursor.execute("""
            SELECT id, temperature, humidity, created_at
            FROM sensor_data
            ORDER BY id DESC
            LIMIT ?
        """, (limit,))

        rows = cursor.fetchall()

        # 建立空串列
        data = []

        # 將每筆資料轉換成字典
        for row in rows:
            data.append({
                "id": row[0],
                "temperature": row[1],
                "humidity": row[2],
                "created_at": row[3]
            })

        return data

    finally:
        conn.close()


# 以模組方式執行時進行測試
if __name__ == "__main__":
    result = get_sensor_data(10)

    for item in result:
        print(item)

    print(f"總資料筆數：{len(result)}")
