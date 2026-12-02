#!/usr/bin/env bash
set -euo pipefail

HOST_IP="${HOST_IP:-$(ip -4 -o addr show dev wlp1s0 scope global 2>/dev/null | awk '{print $4}' | cut -d/ -f1 | head -n1)}"
if [[ -z "${HOST_IP}" ]]; then
  echo "Could not detect the Wi-Fi IPv4 address. Set HOST_IP explicitly." >&2
  exit 1
fi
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

# Keep play.quiz and the LAN DNS listener pointed at the current Wi-Fi address.
# The host's DHCP lease can change between reconnects; without this, phones keep
# an old IP and show the app's error boundary.
cat > "$DISPATCHER" <<'EOF'
#!/bin/sh
# Keep play.quiz pointed at the current Wi-Fi IPv4 address after DHCP changes.
if [ "$1" = "wlp1s0" ] && { [ "$2" = "up" ] || [ "$2" = "dhcp4-change" ]; }; then
    ip=$(ip -4 -o addr show dev wlp1s0 scope global 2>/dev/null | awk '{print $4}' | cut -d/ -f1 | head -n1)
    [ -n "$ip" ] || exit 0

    hosts=/etc/hosts
    resolved=/etc/systemd/resolved.conf

    if grep -qE '^[0-9.]+[[:space:]]+play\.quiz([[:space:]]|$)' "$hosts"; then
        sed -i -E "s/^[0-9.]+([[:space:]]+play\.quiz([[:space:]]|$))/$ip\1/" "$hosts"
    else
        printf '%s play.quiz\n' "$ip" >> "$hosts"
    fi

    if grep -qE '^DNSStubListenerExtra=' "$resolved"; then
        sed -i -E "s/^DNSStubListenerExtra=.*/DNSStubListenerExtra=$ip/" "$resolved"
    else
        printf '\nDNSStubListenerExtra=%s\n' "$ip" >> "$resolved"
    fi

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
