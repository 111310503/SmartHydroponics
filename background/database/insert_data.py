
from .connection import get_connection


def insert_data(temperature: float, humidity: float) -> int:
    """新增一筆感測器資料，並回傳資料編號。"""

    # 建立資料庫連線
    conn = get_connection()

    try:
        cursor = conn.cursor()

        # 將感測器資料寫入資料庫
        cursor.execute("""
            INSERT INTO sensor_data (temperature, humidity)
            VALUES (?, ?)
        """, (temperature, humidity))

        # 提交交易
        conn.commit()

        # 回傳新增資料的編號
        return cursor.lastrowid

    except Exception:
        # 發生錯誤時取消尚未提交的交易
        conn.rollback()
        raise

    finally:
        # 關閉資料庫連線
        conn.close()


# 以模組方式執行時進行測試
if __name__ == "__main__":
    data_id = insert_data(26.8, 75.2)

    print("感測器資料新增成功！")
    print(f"資料編號：{data_id}")
