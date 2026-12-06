
# SmartHydroponics API Documentation

## 1. 基本資訊

- 專案名稱：SmartHydroponics
- API 版本：v1.0.0
- 後端框架：Flask
- 資料庫：SQLite
- 資料格式：JSON
- 字元編碼：UTF-8
- Base URL：http://127.0.0.1:8080

## 2. API 總覽

| Method | Endpoint | 功能 |
|--------|----------|------|
| GET | /api/data | 取得最新感測器資料 |
| GET | /api/data/history | 取得歷史感測器資料 |
| POST | /api/data | 新增感測器資料 |

## 3. 感測器資料欄位

| 欄位 | 型別 | 說明 |
|------|------|------|
| id | Integer | 資料唯一編號 |
| temperature | Number | 溫度（°C） |
| humidity | Number | 相對濕度（%） |
| created_at | String | 資料建立時間（UTC） |

時間格式：YYYY-MM-DD HH:mm:ss

## 4. 取得最新感測器資料

### Endpoint

GET /api/data

### Request Parameters

無。

### Response：200 OK

```json
{
    "id": 6,
    "temperature": 26.5,
    "humidity": 75.8,
    "created_at": "2026-12-06 12:30:00"
}
```

### Response：404 Not Found

```json
{
    "message": "目前沒有感測器資料"
}
```

### Response：500 Internal Server Error

```json
{
    "message": "資料庫查詢失敗"
}
```

## 5. 取得歷史感測器資料

### Endpoint

GET /api/data/history

### Query Parameters

| 參數 | 型別 | 必填 | 預設值 | 範圍 |
|------|------|------|--------|------|
| limit | Integer | 否 | 100 | 1–1000 |

### Request Example

GET /api/data/history?limit=2

### Response：200 OK

```json
[
    {
        "id": 6,
        "temperature": 26.5,
        "humidity": 75.8,
        "created_at": "2026-12-06 12:30:00"
    },
    {
        "id": 5,
        "temperature": 27.5,
        "humidity": 78.2,
        "created_at": "2026-12-06 12:26:20"
    }
]
```

資料依照 id 由大至小排列。

若資料庫沒有資料，回傳空陣列：

```json
[]
```

### Response：400 Bad Request

```json
{
    "message": "limit 必須為整數"
}
```

或：

```json
{
    "message": "limit 必須介於 1 到 1000"
}
```

### Response：500 Internal Server Error

```json
{
    "message": "資料庫查詢失敗"
}
```

## 6. 新增感測器資料

### Endpoint

POST /api/data

### Request Headers

Content-Type: application/json

### Request Body

| 欄位 | 型別 | 必填 | 合法範圍 |
|------|------|------|----------|
| temperature | Number | 是 | -10 至 100 |
| humidity | Number | 是 | 0 至 100 |

### Request Example

```json
{
    "temperature": 27.5,
    "humidity": 78.2
}
```

### Response：201 Created

```json
{
    "message": "感測器資料新增成功",
    "id": 7
}
```

### Response：400 Bad Request

可能的錯誤訊息：

- 請提供有效的 JSON 物件
- 缺少 temperature 或 humidity 欄位
- 溫度與濕度必須為數字
- 溫度必須介於 -10 到 100
- 濕度必須介於 0 到 100

錯誤回應範例：

```json
{
    "message": "濕度必須介於 0 到 100"
}
```

### Response：500 Internal Server Error

```json
{
    "message": "資料庫寫入失敗"
}
```

## 7. HTTP 狀態碼

| Status Code | 說明 |
|-------------|------|
| 200 | 查詢成功 |
| 201 | 資料新增成功 |
| 400 | 請求資料或參數錯誤 |
| 404 | 找不到最新感測器資料 |
| 500 | 後端資料庫異常 |

## 8. 前端開發注意事項

1. 所有上述 API 回應皆使用 JSON。
2. temperature 與 humidity 為數字型別。
3. 歷史資料依照 id 由大至小排列。
4. 繪製時間趨勢圖時，建議將資料反轉。
5. created_at 使用 UTC 時間。
6. 前端顯示時間時應轉換為台灣時間。
7. 必須處理 HTTP 錯誤及網路連線失敗。
8. Base URL 應集中設定，避免重複寫死。
9. 回應中的資料編號及數值僅為示例。

## 9. 測試方式

啟動後端：

```powershell
python background/app.py
```

執行自動化測試：

```powershell
python -m unittest discover -s background -p "test_*.py" -v
```

目前測試項目：

- Validators：8 項
- GET 最新資料：3 項
- GET 歷史資料：5 項
- POST 新增資料：7 項

共 23 項自動化測試。

## 10. 開發環境限制

- 目前 Flask 僅供本機開發測試。
- 尚未實作 API 身分驗證。
- 尚未實作正式環境 HTTPS。
- CORS 目前允許跨來源存取。
- Mock 測試不等同真實資料庫整合測試。
- 感測器量測範圍仍需依實際硬體確認。
