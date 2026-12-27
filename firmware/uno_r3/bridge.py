"""Raspberry Pi USB bridge for sensors and optional active-high drivers."""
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


def sync_lights(usb, raw, token):
    mask = int(raw.strip().split(b',')[1])
    if not 0 <= mask <= 255:
        raise ValueError()
    req = Request(ENDPOINT.rsplit('/', 1)[0]+'/strips/report',
                  data=json.dumps(dict(mask=mask)).encode(), headers={
                      'Content-Type':'application/json','Authorization':'Bearer '+token})
    start = time.monotonic()
    with build_opener(DirectOnly).open(req,timeout=4) as response:
        target = json.load(response)['command']
    if type(target) is not int or not -1 <= target <= 255 or time.monotonic()-start>5:
        return
    usb.write(f"L,{mask if target==-1 else target:03d}\n".encode('ascii'))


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
                last_lights = -100
                while True:
                    raw = usb.readline(128)
                    if not raw:
                        print('45 秒未收到資料，重新連線')
                        break
                    if raw.startswith(b'LIGHTS,'):
                        if not args.test and os.getenv('UNO_LIGHTS')=='1' and time.monotonic()-last_lights>=1:
                            try:
                                sync_lights(usb,raw,token)
                            except (OSError,ValueError,KeyError,TypeError):
                                print('燈控同步失敗，等待重新連線')
                            last_lights=time.monotonic()
                        continue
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
