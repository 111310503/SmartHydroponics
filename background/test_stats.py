"""單日、整月、異常查詢的測試：使用暫存的資料庫，不會動到正式資料。"""

import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app import app
from database import connection
from database.init_db import init_db
from database.stats_data import get_day_hourly, get_month_daily, get_anomalies
from validators import validate_date, validate_month, validate_metric


class TempDBTestCase(unittest.TestCase):
    """每個測試都用一個全新的暫存資料庫。"""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        db_path = Path(self.tmp.name) / "test.db"
        self.patcher = patch.object(connection, "DB_PATH", db_path)
        self.patcher.start()

        with patch("builtins.print"):
            init_db()

        self.client = app.test_client()

    def tearDown(self):
        self.patcher.stop()
        self.tmp.cleanup()

    def add(self, created_at_utc, air_temp, humidity):
        conn = connection.get_connection()
        conn.execute(
            "INSERT INTO sensor_data (created_at, air_temp, humidity) VALUES (?, ?, ?)",
            (created_at_utc, air_temp, humidity),
        )
        conn.commit()
        conn.close()


class TestDayHourly(TempDBTestCase):

    def test_taipei_timezone(self):
        # UTC 12/18 17:30 = 台北 12/19 01:30，要算在 19 號的 1 點
        self.add("2026-12-18 17:30:00", 25.0, 60.0)

        self.assertEqual(get_day_hourly("2026-12-18"), [])

        rows = get_day_hourly("2026-12-19")
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["hour"], 1)

    def test_avg_min_max(self):
        self.add("2026-12-19 02:00:00", 20.0, 50.0)   # 台北 10 點
        self.add("2026-12-19 02:30:00", 30.0, 70.0)   # 台北 10 點
        self.add("2026-12-19 03:00:00", 25.0, 60.0)   # 台北 11 點

        rows = get_day_hourly("2026-12-19")
        self.assertEqual([r["hour"] for r in rows], [10, 11])

        first = rows[0]
        self.assertEqual(first["count"], 2)
        self.assertEqual(first["air_temp_avg"], 25.0)
        self.assertEqual(first["air_temp_min"], 20.0)
        self.assertEqual(first["air_temp_max"], 30.0)
        self.assertEqual(first["humidity_avg"], 60.0)

    def test_api(self):
        self.add("2026-12-19 02:00:00", 20.0, 50.0)

        r = self.client.get("/api/data/day?date=2026-12-19")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json()[0]["hour"], 10)

    def test_api_empty_day(self):
        r = self.client.get("/api/data/day?date=2026-01-01")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json(), [])


class TestMonthDaily(TempDBTestCase):

    def test_group_by_taipei_day(self):
        self.add("2026-11-30 17:00:00", 22.0, 50.0)   # 台北 12/01 01:00
        self.add("2026-12-01 03:00:00", 24.0, 60.0)   # 台北 12/01 11:00
        self.add("2026-12-02 03:00:00", 26.0, 70.0)   # 台北 12/02 11:00
        self.add("2026-12-31 17:00:00", 99.0, 99.0)   # 台北 2027/01/01，不算 12 月

        rows = get_month_daily("2026-12")
        self.assertEqual([r["day"] for r in rows], ["2026-12-01", "2026-12-02"])
        self.assertEqual(rows[0]["count"], 2)
        self.assertEqual(rows[0]["air_temp_avg"], 23.0)

    def test_api(self):
        r = self.client.get("/api/data/month?month=2026-12")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json(), [])


class TestAnomalies(TempDBTestCase):

    def test_out_of_range(self):
        self.add("2026-12-10 00:00:00", 25.0, 60.0)   # 正常
        self.add("2026-12-10 01:00:00", 35.0, 60.0)   # 過高
        self.add("2026-12-10 02:00:00", 10.0, 95.0)   # 氣溫過低、濕度過高

        temp = get_anomalies("2026-12", "air_temp")
        self.assertEqual([a["reason"] for a in temp], ["過高", "過低"])
        self.assertEqual(temp[0]["time"], "2026-12-10 09:00:00")   # 台北時間

        hum = get_anomalies("2026-12", "humidity")
        self.assertEqual(len(hum), 1)
        self.assertEqual(hum[0]["value"], 95.0)

    def test_api(self):
        self.add("2026-12-10 01:00:00", 35.0, 60.0)

        r = self.client.get("/api/data/anomalies?month=2026-12&metric=air_temp")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(len(r.get_json()), 1)

    def test_api_bad_metric(self):
        r = self.client.get("/api/data/anomalies?month=2026-12&metric=id")
        self.assertEqual(r.status_code, 400)


class TestDatabaseError(unittest.TestCase):

    def setUp(self):
        self.client = app.test_client()

    def test_day_db_error(self):
        with patch("app.get_day_hourly", side_effect=sqlite3.OperationalError("x")):
            r = self.client.get("/api/data/day?date=2026-12-19")
            self.assertEqual(r.status_code, 500)

    def test_month_db_error(self):
        with patch("app.get_month_daily", side_effect=sqlite3.OperationalError("x")):
            r = self.client.get("/api/data/month?month=2026-12")
            self.assertEqual(r.status_code, 500)

    def test_bad_params(self):
        for url in [
            "/api/data/day",
            "/api/data/day?date=2026-13-01",
            "/api/data/day?date=abc",
            "/api/data/month?month=2026/12",
            "/api/data/anomalies?metric=air_temp",
        ]:
            with self.subTest(url=url):
                self.assertEqual(self.client.get(url).status_code, 400)


class TestValidators(unittest.TestCase):

    def test_date(self):
        self.assertEqual(validate_date("2026-12-19"), "2026-12-19")
        for bad in ["", None, "2026-02-30", "2026/12/19", "abc"]:
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                validate_date(bad)

    def test_month(self):
        self.assertEqual(validate_month("2026-12"), "2026-12")
        for bad in ["", None, "2026-13", "2026-12-01", "12-2026"]:
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                validate_month(bad)

    def test_metric(self):
        self.assertEqual(validate_metric("humidity"), "humidity")
        for bad in ["", None, "id", "created_at", "air_temp; DROP TABLE sensor_data"]:
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                validate_metric(bad)


if __name__ == "__main__":
    unittest.main()
