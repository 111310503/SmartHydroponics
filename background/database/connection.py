
import sqlite3
from pathlib import Path

# 設定資料庫路徑
DB_PATH = Path(__file__).resolve().parent / "smarthydroponics.db"


def get_connection():
    """建立並回傳 SQLite 資料庫連線。"""

    conn = sqlite3.connect(DB_PATH)

    return conn
