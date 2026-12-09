import unittest

from validators import validate_sensor_data, validate_limit


class TestValidators(unittest.TestCase):

    # 只給必填欄位
    def test_valid_sensor_data(self):
        data = {"water_temp": 27.5, "humidity": 78.2}

        self.assertEqual(
            validate_sensor_data(data),
            {"water_temp": 27.5, "humidity": 78.2}
        )

    # 所有欄位都給
    def test_valid_full_data(self):
        data = {
            "water_temp": 24.5, "air_temp": 27.1, "humidity": 65,
            "ec": 1.8, "ph": 6.2, "level": 1, "light": 820, "light_on": 1
        }

        result = validate_sensor_data(data)

        self.assertEqual(result, data)
        self.assertIsInstance(result["humidity"], float)
        self.assertIsInstance(result["level"], int)

    # 選填欄位傳 None 視為沒給
    def test_optional_field_none(self):
        data = {"water_temp": 27.5, "humidity": 78.2, "ph": None}

        self.assertNotIn("ph", validate_sensor_data(data))

    # 不是 JSON 物件
    def test_not_a_dict(self):
        with self.assertRaisesRegex(ValueError, "請提供有效的 JSON 物件"):
            validate_sensor_data(None)

    # 濕度超出範圍
    def test_invalid_humidity(self):
        data = {"water_temp": 27.5, "humidity": 150}

        with self.assertRaisesRegex(ValueError, "humidity 必須介於 0 到 100"):
            validate_sensor_data(data)

    # 水溫超出範圍
    def test_invalid_water_temp(self):
        data = {"water_temp": 101, "humidity": 70}

        with self.assertRaisesRegex(ValueError, "water_temp 必須介於 -10 到 100"):
            validate_sensor_data(data)

    # pH 超出範圍
    def test_invalid_ph(self):
        data = {"water_temp": 27.5, "humidity": 70, "ph": 99}

        with self.assertRaisesRegex(ValueError, "ph 必須介於 0 到 14"):
            validate_sensor_data(data)

    # 缺少必填欄位
    def test_missing_field(self):
        data = {"water_temp": 27.5}

        with self.assertRaisesRegex(ValueError, "缺少 humidity 欄位"):
            validate_sensor_data(data)

    # 必填欄位為 None 也算缺少
    def test_required_field_none(self):
        data = {"water_temp": 27.5, "humidity": None}

        with self.assertRaisesRegex(ValueError, "缺少 humidity 欄位"):
            validate_sensor_data(data)

    # 型別錯誤:字串
    def test_invalid_data_type(self):
        data = {"water_temp": "27.5", "humidity": 78.2}

        with self.assertRaisesRegex(ValueError, "water_temp 必須為數字"):
            validate_sensor_data(data)

    # 型別錯誤:布林不能當數字
    def test_boolean_rejected(self):
        data = {"water_temp": True, "humidity": 78.2}

        with self.assertRaisesRegex(ValueError, "water_temp 必須為數字"):
            validate_sensor_data(data)

    # 整數欄位收到小數
    def test_integer_field_rejects_float(self):
        data = {"water_temp": 27.5, "humidity": 70, "level": 0.5}

        with self.assertRaisesRegex(ValueError, "level 必須為整數"):
            validate_sensor_data(data)

    # 未定義欄位
    def test_unknown_field(self):
        data = {"water_temp": 27.5, "humidity": 70, "foo": 1}

        with self.assertRaisesRegex(ValueError, "未定義的欄位"):
            validate_sensor_data(data)

    # 查詢筆數
    def test_valid_limit(self):
        self.assertEqual(validate_limit("10"), 10)

    def test_negative_limit(self):
        with self.assertRaisesRegex(ValueError, "limit 必須介於 1 到 1000"):
            validate_limit("-1")

    def test_invalid_limit_type(self):
        with self.assertRaisesRegex(ValueError, "limit 必須為整數"):
            validate_limit("abc")

    def test_limit_too_large(self):
        with self.assertRaisesRegex(ValueError, "limit 必須介於 1 到 1000"):
            validate_limit("1001")


if __name__ == "__main__":
    unittest.main()
        