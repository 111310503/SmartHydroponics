
import unittest
import sqlite3
from unittest.mock import patch
from app import app


class TestAPI(unittest.TestCase):

    def setUp(self):
        self.client = app.test_client()

    
    # TC001：模擬正常資料查詢
    def test_normal_data(self):

        mock_data = {
            "id": 1,
            "pH": 6.5,
            "temperature": 25.5,
            "humidity": 72.3,
            "height": 10.0,
            "created_at": "2026-12-04 12:00:00"
        }

        with patch(
            'app.get_latest_data',
            return_value=mock_data
        ):
            response = self.client.get('/api/data')

            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.get_json(), mock_data)


    # TC002：模擬沒有資料
    def test_no_data(self):
        with patch('app.get_latest_data', return_value=None):

            response = self.client.get('/api/data')

            self.assertEqual(response.status_code, 404)
            self.assertEqual(
                response.get_json()["message"],
                "目前沒有感測器資料"
            )

    # TC003：模擬資料庫異常
    def test_database_error(self):
        with patch(
            'app.get_latest_data',
            side_effect=sqlite3.OperationalError("模擬資料庫異常")
        ):

            response = self.client.get('/api/data')

            self.assertEqual(response.status_code, 500)
            self.assertEqual(
                response.get_json()["message"],
                "資料庫查詢失敗"
            )

    # TC004：正常查詢歷史資料
    def test_history_normal_data(self):

        mock_data = [
            {
                "id": 2,
                "pH": 7.0,
                "temperature": 27.5,
                "humidity": 78.2,
                "height": 10.0,
                "created_at": "2026-12-06 12:00:00"
            },
            {
                "id": 1,
                "pH": 6.5,
                "temperature": 25.5,
                "humidity": 72.3,
                "height": 10.0,
                "created_at": "2026-12-06 11:00:00"
            }
        ]

        with patch(
            'app.get_sensor_data',
            return_value=mock_data
        ) as mock_get:

            response = self.client.get(
                '/api/data/history?limit=2'
            )

            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.get_json(), mock_data)

            mock_get.assert_called_once_with(2)


    # TC005：歷史資料為空
    def test_history_empty(self):

        with patch(
            'app.get_sensor_data',
            return_value=[]
        ) as mock_get:

            response = self.client.get(
                '/api/data/history?limit=10'
            )

            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.get_json(), [])

            mock_get.assert_called_once_with(10)


    # TC006：預設查詢筆數
    def test_history_default_limit(self):

        with patch(
            'app.get_sensor_data',
            return_value=[]
        ) as mock_get:

            response = self.client.get(
                '/api/data/history'
            )

            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.get_json(), [])

            mock_get.assert_called_once_with(100)


    # TC007：不合法的查詢筆數
    def test_history_invalid_limit(self):

        test_cases = [
            ("-1", "limit 必須介於 1 到 1000"),
            ("0", "limit 必須介於 1 到 1000"),
            ("1001", "limit 必須介於 1 到 1000"),
            ("abc", "limit 必須為整數")
        ]

        for limit, message in test_cases:

            with self.subTest(limit=limit):

                with patch(
                    'app.get_sensor_data'
                ) as mock_get:

                    response = self.client.get(
                        f'/api/data/history?limit={limit}'
                    )

                    self.assertEqual(
                        response.status_code, 400
                    )

                    self.assertEqual(
                        response.get_json()["message"],
                        message
                    )

                    mock_get.assert_not_called()


    # TC008：歷史資料庫查詢異常
    def test_history_database_error(self):

        with patch(
            'app.get_sensor_data',
            side_effect=sqlite3.OperationalError(
                "模擬歷史資料庫異常"
            )
        ) as mock_get:

            response = self.client.get(
                '/api/data/history?limit=10'
            )

            self.assertEqual(response.status_code, 500)

            self.assertEqual(
                response.get_json()["message"],
                "資料庫查詢失敗"
            )

            mock_get.assert_called_once_with(10)

        # TC009：正常新增感測器資料
    def test_post_normal_data(self):

        payload = {"water_temp": 27.5, "humidity": 78.2}

        with patch('app.insert_data', return_value=100) as mock_insert:

            response = self.client.post('/api/data', json=payload)

            self.assertEqual(response.status_code, 201)
            self.assertEqual(
                response.get_json(),
                {"message": "感測器資料新增成功", "id": 100}
            )
            mock_insert.assert_called_once_with(payload)


    # TC009-2：多欄位資料
    def test_post_full_data(self):

        payload = {
            "water_temp": 24.5, "air_temp": 27.1, "humidity": 65.0,
            "ec": 1.8, "ph": 6.2, "level": 1, "light": 820.0, "light_on": 1
        }

        with patch('app.insert_data', return_value=101) as mock_insert:

            response = self.client.post('/api/data', json=payload)

            self.assertEqual(response.status_code, 201)
            mock_insert.assert_called_once_with(payload)


    # TC010：JSON 格式錯誤
    def test_post_invalid_json(self):

        with patch('app.insert_data') as mock_insert:

            response = self.client.post(
                '/api/data',
                data='invalid json',
                content_type='application/json'
            )

            self.assertEqual(response.status_code, 400)
            self.assertEqual(
                response.get_json()["message"],
                "請提供有效的 JSON 物件"
            )
            mock_insert.assert_not_called()


    # TC011：缺少必要欄位
    def test_post_missing_field(self):

        with patch('app.insert_data') as mock_insert:

            response = self.client.post(
                '/api/data', json={"water_temp": 27.5}
            )

            self.assertEqual(response.status_code, 400)
            self.assertEqual(
                response.get_json()["message"],
                "缺少 humidity 欄位"
            )
            mock_insert.assert_not_called()


    # TC012：資料型別錯誤
    def test_post_invalid_type(self):

        test_cases = [
            ({"water_temp": "27.5", "humidity": 78.2}, "water_temp 必須為數字"),
            ({"water_temp": True, "humidity": 78.2}, "water_temp 必須為數字"),
            ({"water_temp": 27.5, "humidity": None}, "缺少 humidity 欄位"),
            ({"water_temp": 27.5, "humidity": 70, "level": 0.5}, "level 必須為整數"),
        ]

        for payload, message in test_cases:

            with self.subTest(payload=payload):

                with patch('app.insert_data') as mock_insert:

                    response = self.client.post('/api/data', json=payload)

                    self.assertEqual(response.status_code, 400)
                    self.assertEqual(response.get_json()["message"], message)
                    mock_insert.assert_not_called()


    # TC013：水溫超出範圍
    def test_post_invalid_water_temp(self):

        for water_temp in [-11, 101]:

            with self.subTest(water_temp=water_temp):

                with patch('app.insert_data') as mock_insert:

                    response = self.client.post(
                        '/api/data',
                        json={"water_temp": water_temp, "humidity": 78.2}
                    )

                    self.assertEqual(response.status_code, 400)
                    self.assertEqual(
                        response.get_json()["message"],
                        "water_temp 必須介於 -10 到 100"
                    )
                    mock_insert.assert_not_called()


    # TC014：濕度超出範圍
    def test_post_invalid_humidity(self):

        for humidity in [-1, 150]:

            with self.subTest(humidity=humidity):

                with patch('app.insert_data') as mock_insert:

                    response = self.client.post(
                        '/api/data',
                        json={"water_temp": 27.5, "humidity": humidity}
                    )

                    self.assertEqual(response.status_code, 400)
                    self.assertEqual(
                        response.get_json()["message"],
                        "humidity 必須介於 0 到 100"
                    )
                    mock_insert.assert_not_called()


    # TC014-2：pH 超出範圍
    def test_post_invalid_ph(self):

        with patch('app.insert_data') as mock_insert:

            response = self.client.post(
                '/api/data',
                json={"water_temp": 27.5, "humidity": 70, "ph": 99}
            )

            self.assertEqual(response.status_code, 400)
            self.assertEqual(
                response.get_json()["message"],
                "ph 必須介於 0 到 14"
            )
            mock_insert.assert_not_called()


    # TC014-3：未定義欄位
    def test_post_unknown_field(self):

        with patch('app.insert_data') as mock_insert:

            response = self.client.post(
                '/api/data',
                json={"water_temp": 27.5, "humidity": 70, "foo": 1}
            )

            self.assertEqual(response.status_code, 400)
            self.assertIn("未定義的欄位", response.get_json()["message"])
            mock_insert.assert_not_called()


    # TC015：資料庫寫入異常
    def test_post_database_error(self):

        payload = {"water_temp": 27.5, "humidity": 78.2}

        with patch(
            'app.insert_data',
            side_effect=sqlite3.OperationalError("模擬資料庫寫入異常")
        ) as mock_insert:

            response = self.client.post('/api/data', json=payload)

            self.assertEqual(response.status_code, 500)
            self.assertEqual(
                response.get_json()["message"],
                "資料庫寫入失敗"
            )
            mock_insert.assert_called_once_with(payload)


if __name__ == '__main__':
    unittest.main()


    