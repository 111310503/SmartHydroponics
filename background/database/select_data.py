from .connection import get_connection
from .schema import SENSOR_FIELDS

# 欄位清單只在這裡定義一次：SELECT 與字典共用
COLUMNS = ["id", *SENSOR_FIELDS, "created_at"]
COLUMNS_SQL = ", ".join(COLUMNS)


def get_sensor_data(limit: int = 100) -> list[dict]:
    """查詢最近指定筆數的感測器資料。"""

    conn = get_connection()

    try:
        cursor = conn.cursor()

        cursor.execute(
            f"SELECT {COLUMNS_SQL} FROM sensor_data ORDER BY id DESC LIMIT ?",
            (limit,),
        )

        return [dict(zip(COLUMNS, row)) for row in cursor.fetchall()]

    finally:
        conn.close()


if __name__ == "__main__":
    result = get_sensor_data(10)

    for item in result:
        print(item)

    print(f"顯示筆數：{len(result)}")