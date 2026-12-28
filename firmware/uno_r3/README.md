# 養成蔗｜UNO R3 與 Raspberry Pi 4

### 1. 斷電後接線

| 元件 | UNO R3 |
|---|---|
| DHT11 模組 VCC、GND、DATA | 5V、GND、D2，按模組標示核對 |
| 裸四腳 DHT11 | 正面格柵朝自己、腳朝下，由左至右為 5V、D2、空腳、GND，D2 與 5V 間加 10 kΩ 上拉電阻 |
| 裸光敏電阻 | 5V → 光敏電阻 → A0 → 10 kΩ 電阻 → GND |
| 已帶分壓的光敏模組 | AO 接 A0，GND 接 GND，VCC 依模組額定供電 |

光敏元件兩種接法擇一。UNO 與 Pi 之間只接 USB 資料線，不要把 UNO 的 5V 訊號接上 Pi GPIO。首次測試請先保持燈具與水泵斷電。

### 2. 電腦燒錄

用 Arduino IDE 安裝 Adafruit 的 DHT sensor library 和 Adafruit Unified Sensor。開啟同名資料夾的 uno_r3.ino，選 Arduino Uno 及對應連接埠後上傳。序列監控視窗設 9600，應約每 30 秒收到一筆 HYDRO1 開頭的訊息。確認後關閉監控視窗，將 UNO 改接樹莓派 USB。

### 3. Raspberry Pi OS 測試

把 uno_r3 資料夾放到樹莓派家目錄，在終端機執行

```sh
cd ~/uno_r3
sudo apt update
sudo apt install python3-serial
python3 bridge.py --test
```

測試只讀一筆，不上傳。若有多個 USB 裝置，先用 `python3 -m serial.tools.list_ports -v` 查詢，再執行 `python3 bridge.py --test --port /dev/ttyACM0`，請依實際埠名修改。若權限不足，將登入帳號加入 dialout 群組後重新登入。

### 4. 啟用雲端回報

先確認想公開的位置不含私人資訊。啟用後，養成蔗公開網站會顯示環境讀值和時間。一般使用者在同一資料夾執行 `sh install.sh`。按提示輸入專題電腦 data/cloud.json 的 device_token，僅取值，不含引號。請勿輸入水質回報代碼，勿將整份檔案上傳或傳到聊天室。

安裝程式會將代碼存到 ~/.config/hydro-uno/device_token，建立並啟用 hydro-uno 服務。如需指定埠，在 /etc/default/hydro-uno 寫入一行 UNO_PORT=/dev/ttyACM0，再執行 `sudo systemctl restart hydro-uno`。

- 查看執行紀錄用 `sudo journalctl -u hydro-uno -f`，按 Ctrl+C 退出查看。
- 停止回報與開機啟動用 `sudo systemctl disable --now hydro-uno`。
- 看到「已回報」後，到手機版監控頁核對最新時間。光線為 0～1023 原始值，非 lux。裸光敏電阻依上表接法越亮數值越大，模組請實測方向。
- DHT11 失敗會跳過該筆。拔插 USB 後自動重連。斷網時不補傳舊資料，避免把舊讀值記成現在。EC、水溫和 pH 仍以 EZ9902 量測後手動回報。

### 5. 雙塔八路直立燈（選用）

兩座塔共用外框。站在正面，A 在左，B 在右。上方沒有燈。

| 編號 | 左前 1 | 右前 2 | 左後 3 | 右後 4 |
|---|---|---|---|---|
| A | D3 | D4 | D5 | D6 |
| B | D7 | D8 | D9 | D10 |

這些腳位只送出 5V 邏輯訊號。僅適用高電位開啟、低電位關閉、輸入有下拉且開機預設關閉的驅動板。若燈條為圖示的 12V 定電壓型，請由指導老師確認各條額定電流、八路 MOSFET 驅動板、獨立電源容量、保護與防水。每條要有獨立切換通道，不能把燈條直接接到 UNO、Pi 或 USB。低電位觸發的模組不可直接套用此程式。

重新燒錄本版 uno_r3.ino，在 Pi 更新 bridge.py 並重跑安裝步驟。確認硬體相容後，使用 `sudoedit /etc/default/hydro-uno` 加入一行 `UNO_LIGHTS=1`，保留原有的 UNO_PORT 設定。執行 `sudo systemctl restart hydro-uno`。先用驅動板指示燈逐路核對，確認對應後再接燈測試。

APP 切換到實體控制，點選編號，核對位置並輸入回報代碼。一次切換一條，等待回報再切下一條。狀態代表 UNO 設定的輸出，無法確認燈具實際亮度。指令有效 15 秒，UNO 開機或約 25 秒沒有收到有效控制訊息時關閉全部輸出。軟體保護不能取代硬體斷電裝置。停用時先關燈再將 UNO_LIGHTS 改成 0 並重啟服務。
