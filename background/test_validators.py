import unittest

from validators import validate_sensor_data, validate_limit


class TestValidators(unittest.TestCase):

    # 正常資料
    def test_valid_sensor_data(self):
        data = {"air_temp": 27.5, "humidity": 78.2}

        self.assertEqual(
            validate_sensor_data(data),
            {"air_temp": 27.5, "humidity": 78.2}
        )

    # 整數會轉成浮點數
    def test_int_converted_to_float(self):
        result = validate_sensor_data({"air_temp": 27, "humidity": 70})

        self.assertIsInstance(result["air_temp"], float)
        self.assertIsInstance(result["humidity"], float)

    # 邊界值
    def test_boundary_values(self):
        for data in [
            {"air_temp": -10, "humidity": 0},
            {"air_temp": 60, "humidity": 100},
        ]:
            with self.subTest(data=data):
                self.assertEqual(
                    validate_sensor_data(data),
                    {k: float(v) for k, v in data.items()}
                )

    # 不是 JSON 物件
    def test_not_a_dict(self):
        with self.assertRaisesRegex(ValueError, "請提供有效的 JSON 物件"):
            validate_sensor_data(None)

    # 氣溫超出範圍
    def test_invalid_air_temp(self):
        for air_temp in [-11, 61]:
            with self.subTest(air_temp=air_temp):
                with self.assertRaisesRegex(
                    ValueError, "air_temp 必須介於 -10 到 60"
                ):
                    validate_sensor_data({"air_temp": air_temp, "humidity": 70})

    # 濕度超出範圍
    def test_invalid_humidity(self):
        for humidity in [-1, 150]:
            with self.subTest(humidity=humidity):
                with self.assertRaisesRegex(
                    ValueError, "humidity 必須介於 0 到 100"
                ):
                    validate_sensor_data({"air_temp": 27.5, "humidity": humidity})

    # 缺少必填欄位
    def test_missing_humidity(self):
        with self.assertRaisesRegex(ValueError, "缺少 humidity 欄位"):
            validate_sensor_data({"air_temp": 27.5})

    def test_missing_air_temp(self):
        with self.assertRaisesRegex(ValueError, "缺少 air_temp 欄位"):
            validate_sensor_data({"humidity": 70})

    # 必填欄位為 None 也算缺少
    def test_required_field_none(self):
        with self.assertRaisesRegex(ValueError, "缺少 humidity 欄位"):
            validate_sensor_data({"air_temp": 27.5, "humidity": None})

    # 型別錯誤：字串
    def test_invalid_data_type(self):
        with self.assertRaisesRegex(ValueError, "air_temp 必須為數字"):
            validate_sensor_data({"air_temp": "27.5", "humidity": 78.2})

    # 型別錯誤：布林不能當數字
    def test_boolean_rejected(self):
        with self.assertRaisesRegex(ValueError, "air_temp 必須為數字"):
            validate_sensor_data({"air_temp": True, "humidity": 78.2})

    # 未定義欄位（包含舊欄位）
    def test_unknown_field(self):
        for extra in ["foo", "water_temp", "ph"]:
            with self.subTest(extra=extra):
                with self.assertRaisesRegex(ValueError, "未定義的欄位"):
                    validate_sensor_data(
                        {"air_temp": 27.5, "humidity": 70, extra: 1}
                    )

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