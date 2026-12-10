#!/bin/sh
set -eu
: "${APP_HOST:?Set the host name of the Mini App}"
: "${PROXY_NETWORK:?Set the Docker network of the Caddy proxy}"
: "${PROXY_CONTAINER:?Set the Caddy container name}"
: "${PROXY_SITES_DIR:?Set the host directory of the Caddy site fragments}"

cd /opt/diskcu-neighbors
gateway=$(docker network inspect "$PROXY_NETWORK" -f '{{(index .IPAM.Config 0).Gateway}}')
for service in web bot; do
  program=server
  if [ "$service" = bot ]; then program=bot; fi
  cat > "/etc/systemd/system/diskcu-neighbors-$service.service" <<EOF
[Unit]
Description=DiskCU neighbors $service
After=network-online.target docker.service

[Service]
DynamicUser=yes
StateDirectory=diskcu-neighbors
User=diskcu-neighbors
WorkingDirectory=/opt/diskcu-neighbors
EnvironmentFile=/etc/diskcu-neighbors.env
Environment=HOST=$gateway
Environment=PORT=18787
ExecStart=/usr/bin/python3 -B $program.py
Restart=always
RestartSec=4
NoNewPrivileges=yes
ProtectSystem=strict
PrivateTmp=yes

[Install]
WantedBy=multi-user.target
EOF
done
systemctl daemon-reload
systemctl enable --now diskcu-neighbors-web diskcu-neighbors-bot
site="$PROXY_SITES_DIR/50-diskcu-neighbors.caddy"
if ! test -f "$site"; then
  printf '%s {\n    reverse_proxy %s:18787\n}\n' "$APP_HOST" "$gateway" > "$site"
fi
docker exec "$PROXY_CONTAINER" caddy validate --config /etc/caddy/Caddyfile >/dev/null
docker exec "$PROXY_CONTAINER" caddy reload --config /etc/caddy/Caddyfile >/dev/null
curl -fsS --retry 4 --retry-connrefused "http://$gateway:18787/config"
systemctl is-active diskcu-neighbors-web diskcu-neighbors-bot
