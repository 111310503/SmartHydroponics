#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ "$(id -u)" = 0 ]; then
  echo '請以一般帳號執行 sh install.sh'
  exit 1
fi
python3 -c 'import serial.tools.list_ports'
python3 bridge.py --setup
sudo install -m 644 bridge.py /usr/local/lib/hydro-uno.py
sudo tee /etc/systemd/system/hydro-uno.service >/dev/null <<EOF
[Unit]
Description=Hydro UNO USB sensor bridge
After=network.target

[Service]
User=$(id -un)
SupplementaryGroups=dialout
EnvironmentFile=-/etc/default/hydro-uno
ExecStart=/usr/bin/python3 -u /usr/local/lib/hydro-uno.py
Restart=on-failure
RestartSec=15
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=read-only
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable hydro-uno.service
sudo systemctl restart hydro-uno.service
echo '查看狀態請執行 sudo journalctl -u hydro-uno -f'
