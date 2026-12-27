"""Raspberry Pi USB bridge for the UNO R3. Only sends environment readings."""
import argparse
import getpass
import json
import os
from pathlib import Path
import time
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener

ENDPOINT = 'https://smart-hydroponics-111310503.finalmound3.chatgpt.site/api/environment'
TOKEN = Path.home() / '.config' / 'hydro-uno' / 'device_token'


class DirectOnly(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def parse(raw):
    marker, t, h, light = raw.decode('ascii').strip().split(',')
    t, h, light = float(t), float(h), int(light)
    if (marker != 'HYDRO1' or not -50 <= t <= 100 or
            not 0 <= h <= 100 or not 0 <= light <= 1023):
        raise ValueError('Invalid sensor reading')
    return dict(temperature=t, humidity=h, light_raw=light)


def upload(values, token):
    request = Request(ENDPOINT, data=json.dumps(values).encode(), headers={
        'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token})
    with build_opener(DirectOnly).open(request, timeout=10) as response:
        if response.status != 201:
            raise OSError('Unexpected status')
        return json.load(response)['id']


def select_port(ports):
    boards = [p.device for p in ports if p.vid in (0x2341, 0x2A03, 0x1A86, 0x10C4, 0x0403)]
    return boards[0] if len(boards) == 1 else None


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', default=os.getenv('UNO_PORT'))
    parser.add_argument('--setup', action='store_true')
    parser.add_argument('--test', action='store_true', help='USB only, no network')
    args = parser.parse_args()
    if args.setup:
        key = getpass.getpass('請輸入雲端 device_token（不顯示） ').strip()
        if not key or not key.isascii() or not key.isprintable() or ' ' in key:
            raise SystemExit('裝置代碼格式不符')
        TOKEN.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
        os.umask(0o077)
        TOKEN.write_text(key, encoding='ascii')
        TOKEN.chmod(0o600)
        return
    import serial
    from serial.tools.list_ports import comports
    token = '' if args.test else TOKEN.read_text(encoding='ascii').strip()
    while True:
        port = args.port or select_port(comports())
        if not port:
            print('請連接一塊 UNO，或用 --port 指定序列埠')
            time.sleep(10)
            continue
        try:
            with serial.Serial(port, 9600, timeout=45, exclusive=True) as usb:
                print('USB 已連線', port)
                usb.reset_input_buffer()
                while True:
                    raw = usb.readline(128)
                    if not raw:
                        print('45 秒未收到資料，重新連線')
                        break
                    if raw.strip() == b'DHT_ERROR':
                        print('DHT11 讀取失敗，請檢查接線')
                        continue
                    try:
                        values = parse(raw)
                    except ValueError:
                        print('略過無效資料，請確認韌體及鮑率')
                        continue
                    print(values)
                    if args.test:
                        return
                    try:
                        print('已回報，紀錄編號', upload(values, token))
                    except HTTPError as exc:
                        print('請確認雲端 device_token' if exc.code == 401 else 'HTTP 錯誤', exc.code)
                    except (OSError, ValueError, KeyError):
                        print('無法確認回報結果，等待下筆新量測')
        except OSError:
            print('USB 中斷或無法開啟，請檢查權限及序列埠占用')
        time.sleep(5)


if __name__ == '__main__':
    main()
