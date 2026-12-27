# SmartHydroponics

## 養成蔗監控

目前硬體採用 [Arduino UNO R3、DHT11、光敏電阻與 Raspberry Pi 4 USB 回報](firmware/uno_r3/README.md)。支援雙塔共用角鐵外框，兩組各四條直立補光燈。

### 水培塔補光燈

「生長曲線與補光時數」依臺灣日期查閱 7、14 或 30 天的覆蓋率、綠色比和偏黃比，可另存 CSV。影像分析使用該批次與指定張數的最新分組照片。補光統計從套用 0005_light_hours.sql 後的連續回報開始，依實體塔架統計，並非每株受光量。兩次回報相隔 1～15 秒時，以上一筆輸出狀態計時，跨午夜分開累加。每組同時開多條仍只計一次。缺漏區間不外推，也不從目前排程回填歷史資料。

雙塔排程需套用 cloud/drizzle/0004_light_plan.sql。每組有一個臺灣時間的每日時段，可跨午夜。開始時間包含在內，結束時間不包含在內。預設手動。啟用後整組四條依照時段開關，改回手動會保留目前輸出。每次 Pi 向 /api/strips/report 回報時，主機用當下時間計算應有輸出。無需保持網頁開啟。Pi、UNO 以及網路需持續運作，離線無法執行新指令。舊版 ESP32 單路介面不套用此排程。

「比較 A、B 組生長狀況」使用農民曆所選日期及批次。每組獨立提交，A、B 組各兩張，合計四張。一般育苗發芽辨識仍使用一張俯視照。各組採用最新一次提交，舊照片仍保留在公開儲存空間。比較照片和一般每日照片分開存放。跨日比較採同批前一個兩組均有對應張數的日期。拍攝請固定角度、距離與光源。輸出為植株畫面占比及葉色估算，無法直接推算產量或證明補光時數造成差異。

「虛擬試燈」可點選模型上的燈條或編號按鈕。實體控制使用 /api/strips 及 /api/strips/report，須套用 0003_strips.sql，並在 Pi 啟用 UNO_LIGHTS。15 秒未回報視為離線。下方舊版 ESP32 單路 API 與雙塔燈控分開。

ESP32 範例在 settings.h 使用 LAMP_PIN（預設 -1 停用）和 LAMP_ACTIVE_LEVEL（HIGH 或 LOW），請依實際控制模組設定。每 5 秒以 device_token 向 /api/lamp/report 回報布林值 on，回應 command 為 1 開、0 關、-1 維持。操作端 GET /api/lamp 讀取狀態，POST /api/lamp 指定布林值 on。指令有效期 30 秒。雲端部署須套用 0001_lamp.sql。

新版將空氣溫度、相對溼度及光敏電阻 ADC 交由控制板回報。使用 WSensor EZ9902 量完 EC、水溫及 pH 後，按「回報水質」登錄。EC 可選 µS/cm 或 mS/cm，統一儲存為 µS/cm。兩種來源各自顯示最新量測時間。歷史紀錄可下載 CSV，時間採 UTC。

### 在本機啟動

使用 Python 3.12，在專案根目錄執行以下指令。

```sh
python -m pip install -r requirements.txt
python background/app.py
```

開啟 [總覽](http://127.0.0.1:8080/) 或 [平板模式](http://127.0.0.1:8080/tablet)。原有的 [測試介面](http://127.0.0.1:8080/legacy/index.html) 和 [API](docs/API.md) 保留，使用 sensor_data 表。新版在相同 SQLite 資料庫新增 environment 和 water 表，避免將舊版 lux 當作 ADC。首次啟動會在 data/settings.json 建立本機專用的 operator_code 和 device_token。請勿上傳設定檔或量測資料。

### 新版 API

GET /api/dashboard 取得最新讀值與 24 小時趨勢。GET /api/history?kind=water 或 ?kind=environment 取得最近 100 筆，加上 &format=csv 可下載全部紀錄。讀取權限依部署環境設定。

寫入請用 Content-Type 為 application/json，Authorization 標頭為 Bearer 加空格與對應代碼。

- POST /api/environment 使用 device_token，送出 `{"temperature":25,"humidity":72,"light_raw":2048}`。伺服器記錄接收時間。
- POST /api/water 使用 operator_code，送出 `{"measured_at":"2026-01-01T08:00:00+08:00","ec":1.25,"ec_unit":"mS/cm","water_temperature":22,"ph":6.5,"note":""}`。

### ESP32 範例

在 Arduino IDE 安裝 ESP32 開發板套件、Adafruit DHT sensor library 和 Adafruit Unified Sensor。將 firmware/hydro_node/settings.example.h 複製為 settings.h，填入 Wi-Fi、DHT 型號、腳位、上傳網址和裝置代碼。範例預設傳統 ESP32、DHT22 GPIO4 和光敏電阻分壓 GPIO34，使用 12 位元 ADC。HTTPS 需設定對應的 PEM 根憑證 ROOT_CA。私人站點另需平台服務授權，僅裝置代碼無法通過私人站點登入。

### 雲端部署

cloud/worker.mjs 提供新版監控 API，使用獨立的 D1 資料庫和相同前端。原本的 Flask 測試 API 限本機版。部署時在 cloud/.openai/hosting.json 填入自己的 Sites project_id 並設定 d1 為 DB，執行 node build.mjs，將 dist 交給 Sites 部署，包含 drizzle 下的結構遷移。以機密環境變數 OPERATOR_CODE_HASH 和 DEVICE_TOKEN_HASH 分別設定兩組隨機代碼的 SHA-256 小寫十六進位摘要。雲端和本機代碼分開管理。
