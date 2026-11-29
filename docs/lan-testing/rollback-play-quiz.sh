#!/usr/bin/env bash
set -euo pipefail

# Roll back the play.quiz host changes. Run as root:
#   sudo docs/lan-testing/rollback-play-quiz.sh /root/quizschool-lan-backup-YYYYMMDD-HHMMSS
#
# Use the backup directory created by setup-play-quiz.sh, which contains
# hosts and resolved.conf.

BACKUP_DIR="${1:-}"
if [[ ${EUID} -ne 0 ]]; then
  echo "This script must run as root." >&2
  exit 1
fi
if [[ -z "$BACKUP_DIR" || ! -f "$BACKUP_DIR/hosts" || ! -f "$BACKUP_DIR/resolved.conf" ]]; then
  echo "Usage: $0 /root/quizschool-lan-backup-YYYYMMDD-HHMMSS" >&2
  echo "The directory must contain hosts and resolved.conf." >&2
  exit 1
fi

a2dissite play.quiz >/dev/null 2>&1 || true
rm -f /etc/apache2/sites-available/play.quiz.conf
rm -f /etc/NetworkManager/dispatcher.d/90-quizschool-dns

cp -a "$BACKUP_DIR/hosts" /etc/hosts
cp -a "$BACKUP_DIR/resolved.conf" /etc/systemd/resolved.conf

systemctl restart systemd-resolved
systemctl reload apache2

echo "Removed play.quiz vhost and NetworkManager dispatcher."
echo "Restored /etc/hosts and /etc/systemd/resolved.conf from ${BACKUP_DIR}."
echo "proxy and proxy_http modules were left enabled."
