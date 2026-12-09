
from .connection import get_connection
from .schema import SENSOR_FIELDS


def insert_data(data: dict) -> int:
    """新增一筆感測器資料，沒提供的欄位存成 NULL，回傳資料編號。"""

    if not data:
        raise ValueError("沒有提供任何感測資料")

    unknown = set(data) - set(SENSOR_FIELDS)
    if unknown:
        raise ValueError(f"未定義的欄位：{unknown}")

    columns = list(data)
    placeholders = ", ".join("?" for _ in columns)
    sql = f"INSERT INTO sensor_data ({', '.join(columns)}) VALUES ({placeholders})"

    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute(sql, [data[c] for c in columns])

        # 提交交易
        conn.commit()

        # 回傳新增資料的編號
        return cursor.lastrowid # type: ignore

    except Exception:
        # 發生錯誤時取消尚未提交的交易
        conn.rollback()
        raise

    finally:
        # 關閉資料庫連線
        conn.close()


# 以模組方式執行時進行測試
if __name__ == "__main__":
    data_id = insert_data({
        "water_temp": 24.5,
        "air_temp": 27.1,
        "humidity": 65.0,
        "ec": 1.8,
        "ph": 6.2,
        "level": 1,
        "light": 820,
        "light_on": 1,
    })
    print("感測器資料新增成功！")
    print(f"資料編號：{data_id}")
