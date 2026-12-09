
import unittest

from validators import validate_sensor_data, validate_limit


class TestValidators(unittest.TestCase):

    # 測試正常感測器資料
    def test_valid_sensor_data(self):

        data = {
            "temperature": 27.5,
            "humidity": 78.2
        }

        result = validate_sensor_data(data)

        self.assertEqual(result, (27.5, 78.2))


    # 測試不合法濕度
    def test_invalid_humidity(self):

        data = {
            "temperature": 27.5,
            "humidity": 150
        }

        with self.assertRaises(ValueError):
            validate_sensor_data(data)


    # 測試缺少必要欄位
    def test_missing_field(self):

        data = {
            "temperature": 27.5
        }

        with self.assertRaises(ValueError):
            validate_sensor_data(data)


    # 測試錯誤資料型別
    def test_invalid_data_type(self):

        data = {
            "temperature": "27.5",
            "humidity": 78.2
        }

        with self.assertRaises(ValueError):
            validate_sensor_data(data)


    # 測試合法查詢筆數
    def test_valid_limit(self):

        result = validate_limit("10")

        self.assertEqual(result, 10)


    # 測試負數查詢筆數
    def test_negative_limit(self):

        with self.assertRaises(ValueError):
            validate_limit("-1")


    # 測試非整數查詢筆數
    def test_invalid_limit_type(self):

        with self.assertRaises(ValueError):
            validate_limit("abc")


    # 測試超出最大查詢筆數
    def test_limit_too_large(self):

        with self.assertRaises(ValueError):
            validate_limit("1001")


if __name__ == "__main__":
    unittest.main()
