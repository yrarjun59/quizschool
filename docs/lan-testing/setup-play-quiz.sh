#!/usr/bin/env bash
set -euo pipefail

HOST_IP="${HOST_IP:-$(ip -4 -o addr show dev wlp1s0 scope global 2>/dev/null | awk '{print $4}' | cut -d/ -f1 | head -n1)}"
if [[ -z "${HOST_IP}" ]]; then
  echo "Could not detect the Wi-Fi IPv4 address. Set HOST_IP explicitly." >&2
  exit 1
fi
DOMAIN="play.quiz"
APACHE_SITE="/etc/apache2/sites-available/play.quiz.conf"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP_DIR="/root/quizschool-lan-backup-${STAMP}"

if [[ ${EUID} -ne 0 ]]; then
  echo "This script must run as root." >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
cp -a /etc/hosts "$BACKUP_DIR/hosts"
cp -a /etc/systemd/resolved.conf "$BACKUP_DIR/resolved.conf"
cp -a /etc/apache2/sites-available "$BACKUP_DIR/sites-available"
echo "Backups written to ${BACKUP_DIR}"

# 1. Hosts entry, so the host itself resolves play.quiz.
if ! grep -qE "^[^#]*[[:space:]]${DOMAIN}([[:space:]]|$)" /etc/hosts; then
  printf '\n# QuizSchool LAN\n%s %s\n' "$HOST_IP" "$DOMAIN" >> /etc/hosts
  echo "Added ${DOMAIN} to /etc/hosts"
else
  echo "${DOMAIN} already present in /etc/hosts"
fi

# 2. systemd-resolved listens on the Wi-Fi address too, for LAN clients.
if ! grep -qE "^[[:space:]]*DNSStubListenerExtra=${HOST_IP}([[:space:]]|$)" /etc/systemd/resolved.conf; then
  if grep -q '^\[Resolve\]' /etc/systemd/resolved.conf; then
    sed -i "/^\[Resolve\]/a DNSStubListenerExtra=${HOST_IP}" /etc/systemd/resolved.conf
  else
    printf '\n[Resolve]\nDNSStubListenerExtra=%s\n' "$HOST_IP" >> /etc/systemd/resolved.conf
  fi
  echo "Added DNSStubListenerExtra=${HOST_IP}"
else
  echo "DNSStubListenerExtra=${HOST_IP} already present"
fi

systemctl restart systemd-resolved
echo "systemd-resolved restarted"

# 3. Apache reverse proxy for http://play.quiz (port 80).
cat > "$APACHE_SITE" <<EOF
<VirtualHost *:80>
    ServerName ${DOMAIN}
    ProxyPreserveHost On
    ProxyRequests Off
    ProxyPass / http://127.0.0.1:3000/
    ProxyPassReverse / http://127.0.0.1:3000/
    ErrorLog \${APACHE_LOG_DIR}/play.quiz-error.log
    CustomLog \${APACHE_LOG_DIR}/play.quiz-access.log combined
</VirtualHost>
EOF

a2enmod proxy proxy_http >/dev/null
a2ensite play.quiz >/dev/null
apache2ctl configtest
systemctl reload apache2
echo "Apache reloaded with play.quiz vhost"

# 4. Verification.
echo "--- DNS via ${HOST_IP} ---"
dig +short @"$HOST_IP" "$DOMAIN" A
echo "--- upstream DNS via ${HOST_IP} ---"
dig +short @"$HOST_IP" example.com A | head -3
echo "--- Apache Host header ---"
curl -sS -o /dev/null -w 'HTTP %{http_code}\n' -H "Host: ${DOMAIN}" http://127.0.0.1/
echo "--- Apache via domain ---"
curl -sS -o /dev/null -w 'HTTP %{http_code}\n' "http://${DOMAIN}/"
echo "--- listeners ---"
ss -tlnup | grep -E ':(53|80) ' || true
