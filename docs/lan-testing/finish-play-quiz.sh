#!/usr/bin/env bash
set -euo pipefail

HOST_IP="192.168.1.86"
DOMAIN="play.quiz"
FALLBACK="play.quiz.${HOST_IP}.nip.io"
VHOST="/etc/apache2/sites-available/play.quiz.conf"
DISPATCHER="/etc/NetworkManager/dispatcher.d/90-quizschool-dns"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP_DIR="/root/quizschool-lan-backup-${STAMP}"

if [[ ${EUID} -ne 0 ]]; then
  echo "This script must run as root." >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
cp -a "$VHOST" "$BACKUP_DIR/play.quiz.conf"
echo "Backup written to ${BACKUP_DIR}"

# Allow the zero-config fallback name through the same vhost.
if ! grep -q "ServerAlias .*${FALLBACK}" "$VHOST"; then
  sed -i "/ServerName ${DOMAIN}/a\\    ServerAlias ${FALLBACK}" "$VHOST"
  echo "Added ServerAlias ${FALLBACK}"
else
  echo "ServerAlias ${FALLBACK} already present"
fi

# Rebind systemd-resolved's LAN listener after Wi-Fi gets an address.
cat > "$DISPATCHER" <<'EOF'
#!/bin/sh
# Rebind systemd-resolved's LAN DNS listener after the Wi-Fi link gets an address.
if [ "$1" = "wlp1s0" ] && { [ "$2" = "up" ] || [ "$2" = "dhcp4-change" ]; }; then
    systemctl try-restart systemd-resolved
fi
EOF
chmod 755 "$DISPATCHER"
chown root:root "$DISPATCHER"
echo "Installed ${DISPATCHER}"

apache2ctl configtest
systemctl reload apache2
systemctl restart systemd-resolved

echo "--- DNS ---"
dig +short @"$HOST_IP" "$DOMAIN" A
echo "--- Apache ---"
curl -sS -o /dev/null -w "http://${DOMAIN}/ -> %{http_code}\n" "http://${DOMAIN}/"
curl -sS -o /dev/null -w "http://${FALLBACK}/ -> %{http_code}\n" "http://${FALLBACK}/" || true
curl -sS -o /dev/null -w "http://${HOST_IP}:3000/ -> %{http_code}\n" "http://${HOST_IP}:3000/"
echo "--- listeners ---"
ss -tlnup | grep -E "192\.168\.1\.86:53|:80 " || true
