# 養成蔗｜UNO R3 與 Raspberry Pi 4

### 1. 斷電後接線

| 元件 | UNO R3 |
|---|---|
| DHT11 模組 VCC、GND、DATA | 5V、GND、D2，按模組標示核對 |
| 裸四腳 DHT11 | 正面格柵朝自己、腳朝下，由左至右為 5V、D2、空腳、GND，D2 與 5V 間加 10 kΩ 上拉電阻 |
| 裸光敏電阻 | 5V → 光敏電阻 → A0 → 10 kΩ 電阻 → GND |
| 已帶分壓的光敏模組 | AO 接 A0，GND 接 GND，VCC 依模組額定供電 |

光敏元件兩種接法擇一。UNO 與 Pi 之間只接 USB 資料線，不要把 UNO 的 5V 訊號接上 Pi GPIO。補光燈、繼電器與水泵均不接。程式沒有燈控指令。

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
