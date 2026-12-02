# QuizSchool — LAN testing setup

Snapshot taken **2026-12-02** on the host that is running the hardened
QuizSchool production build. The Wi-Fi address is DHCP-assigned and can change
after a reconnect; `play.quiz` now follows it automatically (section 2a), but
the direct-IP URLs and QR codes must be regenerated when it does.

## 1. Host and network

| Item | Value |
| --- | --- |
| OS | Pop!_OS 24.04 LTS |
| Hostname | `P` |
| Wi-Fi interface | `wlp1s0` |
| Wi-Fi SSID | `gaduldhoj@vianet` |
| IPv4 address | **192.168.1.86/24** |
| Default gateway | `192.168.1.254` |
| DNS server | `192.168.1.254` |
| DHCP lease | dynamic, about 13.6 hours remaining |
| IPv6 | global addresses present, but the app listens on IPv4 only |

The address is DHCP-assigned. For repeatable testing add a **static DHCP
reservation** for this machine's Wi-Fi MAC on the router, otherwise the URLs
below can change after a reconnect.

## 2. Running production server

| Item | Value |
| --- | --- |
| Process | check with `ss -ltnp 'sport = :3000'` |
| Command | `bun .next/standalone/server.js` |
| Working directory | `/media/k2/TDisk/QuizSchool/codebase/.next/standalone` |
| `NODE_ENV` | `production` |
| Next.js | `16.1.3` (standalone output) |
| Listen address | **`0.0.0.0:3000`** (all IPv4 interfaces) |
| Database | `/media/k2/TDisk/QuizSchool/codebase/db/custom.db` |
| DB integrity | `PRAGMA integrity_check` → `ok` |

The PID changes whenever the server restarts. `bun run start` now goes through
`scripts/start-server.sh`: if port 3000 is already taken it prints the
listener's PID, command, process group and working directory, then offers
kill / another port / abort. It never prints a raw `next dev` stack trace.

### 2a. `play.quiz` follows DHCP changes

`/etc/NetworkManager/dispatcher.d/90-quizschool-dns` runs on Wi-Fi `up` and
`dhcp4-change`. It rewrites the `play.quiz` line in `/etc/hosts`, updates
`DNSStubListenerExtra` in `/etc/systemd/resolved.conf`, and restarts
`systemd-resolved`. Install or refresh it with:

```bash
sudo bash docs/lan-testing/finish-play-quiz.sh
```

Verify after a reconnect:

```bash
getent hosts play.quiz
dig +short @$(ip -4 -o addr show dev wlp1s0 scope global | awk '{print $4}' | cut -d/ -f1) play.quiz
curl -sS -o /dev/null -w '%{http_code}\n' http://play.quiz/
```

`server.log` confirms:

```text
- Local:    http://localhost:3000
- Network:  http://0.0.0.0:3000
```

`/media/k2/TDisk/QuizSchool/codebase/.env` and the copied
`.next/standalone/.env` both point at the same absolute database path. These
are set: `DATABASE_URL`, `AUTH_SECRET`, `ACCESS_CODE_SECRET`.
`PUBLIC_ORIGIN` and `TRUST_PROXY` are **unset**, which is correct for direct
LAN access. No environment or secret was changed.

Keep exactly one production server on port 3000. Stale dev servers on 3001 or
3100 should be stopped; they compete over `.next` and confuse the display.

## 3. Working LAN URLs

`play.quiz` is the custom-domain path. It needs the device to use
`192.168.1.86` as DNS (section 13). The direct-IP column works with no DNS
change and remains the reliable fallback.

| Purpose | Custom domain | Direct IP (no DNS change) |
| --- | --- | --- |
| Landing page | **http://play.quiz/** | **http://192.168.1.86:3000/** |
| Login | **http://play.quiz/login** | **http://192.168.1.86:3000/login** |
| School / participant joining | **http://play.quiz/join** | **http://192.168.1.86:3000/join** |
| Host dashboard | **http://play.quiz/events** (after login) | **http://192.168.1.86:3000/events** |
| Old `/host` link | `http://play.quiz/host` → `/events` | `http://192.168.1.86:3000/host` → `/events` |
| Projector / public display | **http://play.quiz/display** | **http://192.168.1.86:3000/display** |
| Projector pinned to an event | `http://play.quiz/display?event=<EVENT_CODE>` | `http://192.168.1.86:3000/display?event=<EVENT_CODE>` |
| Join page with prefilled code | `http://play.quiz/join?code=<ACCESS_CODE>` | `http://192.168.1.86:3000/join?code=<ACCESS_CODE>` |

The database contains several test events (`2MOBILE-1`, `QUIZ-TESTING-1`, and
older runs). Check the host's **Events** page for the live one. The join and
display screens show no active event until the host prepares/launches an event
and issues school codes. This is data state, not a LAN or auth problem.

Operator accounts are the existing seeded ones (`owner`, `host2`, `presenter`).
Passwords are not repeated here; use the values documented in
`docs/OPERATOR_GUIDE.md` / `docs/BASELINE_LOCAL.md`. The admin seat allows only
one active operator at a time — sign out on the other device before signing in.

## 4. QR code

Generated for the participant join page:

- `docs/lan-testing/join-qr-play-quiz.png` / `.svg` — **http://play.quiz/join**
  (requires the device DNS change from section 13)
- `docs/lan-testing/join-qr-nip-io.png` / `.svg` —
  **http://play.quiz.192.168.1.86.nip.io/join** (no DNS change; public DNS
  resolves the embedded private IP)
- `docs/lan-testing/join-qr.png` / `.svg` —
  **http://192.168.1.86:3000/join** (direct IP, no DNS change)

Regenerate after any IP change. The command reads the current Wi-Fi address,
so it cannot silently bake in an old one:

```bash
cd /media/k2/TDisk/QuizSchool/codebase
IP=$(ip -4 -o addr show dev wlp1s0 scope global | awk '{print $4}' | cut -d/ -f1 | head -n1)
IP="$IP" bun -e '
import QRCode from "qrcode";
const ip = process.env.IP;
if (!ip) throw new Error("IP missing");
const targets = [
  ["docs/lan-testing/join-qr-play-quiz.png", "http://play.quiz/join"],
  ["docs/lan-testing/join-qr-play-quiz.svg", "http://play.quiz/join"],
  ["docs/lan-testing/join-qr-nip-io.png", `http://play.quiz.${ip}.nip.io/join`],
  ["docs/lan-testing/join-qr-nip-io.svg", `http://play.quiz.${ip}.nip.io/join`],
  ["docs/lan-testing/join-qr.png", `http://${ip}:3000/join`],
  ["docs/lan-testing/join-qr.svg", `http://${ip}:3000/join`],
];
for (const [file, text] of targets) {
  await QRCode.toFile(file, text, { width: 640, margin: 2, errorCorrectionLevel: "M" });
  console.log(file, "->", text);
}
'
```

### If a phone shows “This page hit a problem”

That is the app's error boundary, not a server crash. Most often the phone is
still on an old host address or a cached page from before the last build.
1. Check the address bar. It must match the host's current Wi-Fi IPv4 address
   (or the `play.quiz.<current-ip>.nip.io` name).
2. Close the tab and open the URL fresh; the error screen now shows the
   address it is on and its **Try again** button does a hard reload.
3. If it persists, clear the site data for that origin, or use the QR code
   regenerated above.
4. `play.quiz` only works on phones whose DNS points at the host
   (`192.168.1.x`), not the router's DNS. The nip.io or direct-IP URL is the
   zero-config fallback.

## 5. Verification performed against 192.168.1.86 (2026-12-02)

| Check | Result |
| --- | --- |
| `GET /` | `200`, landing page title returned |
| `GET /login` | `200` |
| `GET /join` | `200` |
| `GET /display` | `200` |
| `GET /display?event=<EVENT_CODE>` | `200` |
| `GET /host` | `307` → `/events` (expected; `/host` is retired) |
| `GET /events` with session | `200` |
| `GET /brand/favicon.png` | `200` |
| `POST /api/auth/login` with **no Origin / no Sec-Fetch-Site** | `403 BAD_ORIGIN` |
| `POST /api/auth/login` with `Sec-Fetch-Site: cross-site` | `403 BAD_ORIGIN` |
| `POST /api/auth/login` with `Origin: http://evil.example` | `403 BAD_ORIGIN` |
| `POST /api/auth/login` with `Origin: http://192.168.1.86:3000`, bad password | `401 BAD_CREDENTIALS` (origin accepted) |
| `POST /api/auth/login` with LAN Origin, valid `owner` | `200`, session cookie set |
| Session cookie flags over HTTP | `HttpOnly; SameSite=lax; Path=/` — **no `Secure`**, correct for HTTP LAN |
| `GET /api/competitions` with session cookie | `200` |
| `POST /api/auth/logout` with cookie but no Origin | `403 BAD_ORIGIN` |
| `POST /api/auth/logout` with cookie + LAN Origin | `200` |
| `POST /api/join` no Origin / cross-site / evil Origin | `403 BAD_ORIGIN` |
| `POST /api/join` with LAN Origin | `400 VALIDATION` (origin accepted; no code supplied) |
| `POST /api/join` with `Sec-Fetch-Site: same-origin` | `400 VALIDATION` (browser path accepted) |
| `curl --interface wlp1s0 http://192.168.1.86:3000/` | `200` from `192.168.1.86` |

Authentication, CSRF and origin validation therefore work with the real LAN
address, not just `localhost`. Test logins created normal session/audit rows;
they were logged out afterwards. No schema, auth code or security control was
changed.

## 6. Firewall

No firewall change was made and nothing was disabled.

| Item | Finding |
| --- | --- |
| `ufw` systemd unit | `active (exited)` |
| `/etc/ufw/ufw.conf` | `ENABLED=no` — ufw rules are not loaded at boot |
| `nftables` unit | inactive |
| `firewalld` unit | inactive |
| `iptables` unit | inactive |
| `ss -tln` | `0.0.0.0:3000` listening |

`sudo` is not passwordless on this host, so `sudo ufw status verbose` and
`sudo nft list ruleset` could not be run by the agent. The readable
`ufw.conf` says the firewall is disabled; confirm with:

```bash
sudo ufw status verbose
sudo nft list ruleset
```

If `ufw` is in fact active on another configuration path, allow only the LAN
subnet (never the public side):

```bash
sudo ufw allow from 192.168.1.0/24 to any port 3000 proto tcp
```

Do **not** create a router port-forward for 3000. The server binds `0.0.0.0`,
but the host has only private Wi-Fi and virtual-bridge IPv4 addresses (no
public IPv4 address); no port-forward was added. IPv6 is not served by this
process.

## 7. Manual testing from phone / other laptops

1. Connect the phone/laptop to the same SSID `gaduldhoj@vianet`, not a guest
   network.
2. Open `http://192.168.1.86:3000/` first. If that loads, the LAN path works.
   For the custom domain, set the device DNS to `192.168.1.86` (section 13.4)
   and open `http://play.quiz/`; or use the zero-config fallback
   `http://play.quiz.192.168.1.86.nip.io/`.
3. Participant: open `http://192.168.1.86:3000/join` or scan
   `docs/lan-testing/join-qr.png`.
4. Host laptop: open `http://192.168.1.86:3000/login`, sign in as `owner` or
   `host2`, then use `http://192.168.1.86:3000/events` to prepare/launch the
   event and issue school access codes. Only one operator can hold the admin
   seat; sign out on the other device first.
5. Projector: open `http://192.168.1.86:3000/display` (or
   `.../display?event=<EVENT_CODE>`).
6. Re-open the join page with an issued code to confirm redemption, lobby and
   live play.

Troubleshooting order:

```bash
# on the host
ss -tlnp | grep ':3000'
curl -v http://192.168.1.86:3000/
ip -4 addr show wlp1s0

# on the phone/laptop (if available)
ping 192.168.1.86
curl -v http://192.168.1.86:3000/
```

If the host works but other devices do not:

- Check the router for **AP/client isolation** or a guest-network setting.
- Confirm both devices are on `192.168.1.0/24` (not a different VLAN/subnet).
- Confirm no VPN on the phone routes LAN traffic away.
- Confirm `sudo ufw status` is inactive, or add the LAN-only rule above.
- Use the IPv4 literal, not `localhost`, `P.local` or an IPv6 address.

## 8. Local DNS: `quizschool.test` / `quizcompetition.test`

Current state:

- `quizschool.test` and `quizcompetition.test` do **not** resolve on this host.
- The router at `192.168.1.254` returns NXDOMAIN/SOA for `.test`; it has no
  local override for these names.
- `.test` is a reserved TLD (RFC 6761), so public DNS will never resolve it.
  That makes it a safe choice for a local-only name.

Recommended: add a **static local DNS / host entry on the router**:

```text
quizschool.test       192.168.1.86
quizcompetition.test  192.168.1.86
```

The router UI name varies: “Local DNS”, “Static DNS”, “DNS Host Mapping”,
“Host Names”, or “DHCP Static Lease + DNS”. After saving, every device that
uses the router for DNS can open:

```text
http://quizschool.test:3000
http://quizcompetition.test:3000
```

Caveats:

- Android **Private DNS**, iCloud Private Relay, and Chrome/Firefox “Secure
  DNS” can bypass the router’s resolver. Disable them for testing.
- If the router does not support local DNS records, per-device hosts files work
  on Windows, Linux and macOS, but **not** on unrooted Android or iOS:
  - Windows: `C:\Windows\System32\drivers\etc\hosts`
  - Linux/macOS: `/etc/hosts`
  - entry: `192.168.1.86 quizschool.test`
- An advanced alternative is to run a local resolver (dnsmasq is installed but
  inactive) on `192.168.1.86:53` and point the router’s DNS at this host. That
  needs root, affects the whole LAN, and is outside this immediate setup.

Zero-config fallback (not local DNS): `http://192.168.1.86.nip.io:3000`
resolves via public DNS to the private address and was verified to load and
pass the origin gate. It depends on Internet DNS and is not a substitute for a
router-local record.

## 9. mDNS (`.local`) across platforms

`avahi-daemon` is active and `nsswitch.conf` has `mdns4_minimal`, but the
current `.local` name is **not usable for phones**:

```text
avahi-resolve -4 -n p.local  → 172.17.0.1     # docker0, not Wi-Fi
avahi-resolve    -n p.local  → IPv6 addresses # server is IPv4-only
```

`P.local` points at the Docker bridge `172.17.0.1` (and IPv6), so a phone that
resolves it cannot reach the app. `quizschool.local` is not published;
`avahi-publish-address` reported “Local name collision” and this Avahi version
has no `-i` interface selector. Publishing an alias would need a root-level
`/etc/avahi/hosts` entry or a systemd unit, and even then:

| Platform | `.local` support |
| --- | --- |
| iOS / macOS | Good (Bonjour) |
| Windows 10/11 | Good (built-in mDNS), subject to firewall/network profile |
| Linux | Good with Avahi + nss-mdns (present here) |
| Android | Unreliable in browsers; Android’s mDNS APIs are not used by Chrome for URL resolution |

Because of the wrong A record and Android’s behaviour, **router DNS is the
cross-platform option**; `.local` is not recommended for this test.

## 10. Optional Caddy reverse proxy (remove `:3000`)

Current state:

- Caddy is **not installed**.
- Port **80 is already owned by Apache 2.4.58** (`*:80`, default site from
  `/var/www/html`). Caddy cannot bind port 80 while Apache holds it.
- Port 443 is free; port 81 is free.
- The repository `Caddyfile` listens on `:81` and proxies to
  `localhost:3000` with `Host`, `X-Forwarded-For`, `X-Forwarded-Proto` and
  `X-Real-IP` headers. That would give `http://192.168.1.86:81` — still a port,
  so it does not meet the “remove the port” goal.

Options, in order of least disruption:

1. **Apache reverse-proxy vhost on port 80** (no Caddy): add a vhost for
   `quizschool.test` that proxies to `http://127.0.0.1:3000`. Keeps Apache and
   removes the port. Requires root and an Apache config change; not applied.
2. **Caddy on 443 with internal TLS**: frees the URL from a port
   (`https://quizschool.test`), but devices must trust Caddy’s local CA or
   accept a certificate warning. Set `TRUST_PROXY=1` and
   `PUBLIC_ORIGIN=https://quizschool.test` when doing this so secure-cookie and
   origin handling stay correct. Not applied.
3. **Caddy on 80 after stopping Apache**: not recommended; it disrupts the
   existing Apache site.
4. **Caddy on 81** using the current Caddyfile: works only after installing
   Caddy, and leaves `:81` in the URL.

Direct IP access on `:3000` remains the immediate, working path. No proxy was
installed or started.

## 11. Commands

Status and logs:

```bash
ss -tlnp | grep ':3000'
curl -sS -o /dev/null -w '%{http_code}\n' http://192.168.1.86:3000/
tail -f /media/k2/TDisk/QuizSchool/codebase/server.log
```

Restart only if needed (the current process is already serving LAN traffic):

```bash
cd /media/k2/TDisk/QuizSchool/codebase
NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 \
  bun .next/standalone/server.js
```

The package script is equivalent but pipes through `tee server.log`:

```bash
cd /media/k2/TDisk/QuizSchool/codebase
bun run start
```

## 12. What changed / limitations

Changed:

- Added `docs/lan-testing/` artifacts (QR codes and this document).
- Performed verification logins/logouts (normal session + audit rows).
- Added a host-only `play.quiz` DNS entry, a systemd-resolved LAN listener on
  `192.168.1.86:53`, an Apache port-80 reverse-proxy vhost for `play.quiz`,
  and a NetworkManager dispatcher hook. Details and rollback in section 13.

Not changed:

- No application source, auth logic, CSRF/origin rules, database schema,
  `.env`, secrets or firewall rules.
- No Docker and no public port-forward. The Apache vhost reuses the existing
  `*:80` listener; it does not add a new listener or port-forward. The host has
  no public IPv4 address.
- The existing server was not restarted; it remains running for manual testing.

Limitations:

- The LAN URL depends on DHCP; add a router reservation.
- The only event is `draft` with no access codes, so join/display have nothing
  to show until the host prepares it.
- `.local` currently resolves to `172.17.0.1`; do not use it.
- `.test` names need router DNS or per-device hosts entries.
- `:3000` is removed for `http://play.quiz` via the Apache vhost on port 80.
  The direct IP URL still uses `:3000`.
- External reachability from a phone still depends on router AP isolation and
  Wi-Fi client-to-client policy, which cannot be proven from the host alone.

## 13. `play.quiz` custom domain (applied)

Status: **applied and verified on the host** on 2026-11-29 18:16 NPT.

### 13.1 Why local DNS is required

`play.quiz` is not a public domain. The `.quiz` suffix is not an IANA-delegated
TLD, and public DNS returns NXDOMAIN for `play.quiz`. It therefore cannot be
resolved by a registrar or public DNS. It is a local-only name, so every device
that should open it must use a resolver that knows the name, or a hosts entry.

The host now acts as that resolver on the LAN address only:
`192.168.1.86:53` (UDP and TCP). Other queries are forwarded upstream. The
listener is bound to the private Wi-Fi address, not `0.0.0.0`, and no firewall
rule or port-forward was added.

### 13.2 What was applied

| Change | Path / value |
| --- | --- |
| Host entry | `/etc/hosts` → `192.168.1.86 play.quiz` |
| LAN DNS listener | `/etc/systemd/resolved.conf` → `[Resolve]` / `DNSStubListenerExtra=192.168.1.86` |
| Apache vhost | `/etc/apache2/sites-available/play.quiz.conf` |
| Vhost names | `ServerName play.quiz`; `ServerAlias play.quiz.192.168.1.86.nip.io` |
| Proxy target | `http://127.0.0.1:3000/`, with `ProxyPreserveHost On` |
| Apache modules | `proxy`, `proxy_http` enabled; site `play.quiz` enabled |
| Apache action | `apache2ctl configtest` → `Syntax OK`; `systemctl reload apache2` |
| Reboot hook | `/etc/NetworkManager/dispatcher.d/90-quizschool-dns` restarts `systemd-resolved` on `wlp1s0` `up` / `dhcp4-change` |
| Backups | `/root/quizschool-lan-backup-20261129-181325` (hosts, resolved.conf, sites-available) and `/root/quizschool-lan-backup-20261129-181607` (vhost) |

`ProxyPreserveHost On` is important: Next.js sees `Host: play.quiz`, and the
same-origin check sees `Origin: http://play.quiz`, so the existing CSRF/origin
gate works without `PUBLIC_ORIGIN` or `TRUST_PROXY`.

### 13.3 Verification

| Check | Result |
| --- | --- |
| `dig +short @192.168.1.86 play.quiz A` | `192.168.1.86` |
| `dig +tcp +short @192.168.1.86 play.quiz A` | `192.168.1.86` |
| `GET http://play.quiz/` | `200`, title `QuizSchool — Inter-School Quiz Competitions` |
| `GET http://play.quiz/login` | `200` |
| `GET http://play.quiz/join` | `200` |
| `GET http://play.quiz/display` | `200` |
| `GET http://play.quiz.192.168.1.86.nip.io/` | `200` |
| `POST /api/auth/login` no Origin | `403 BAD_ORIGIN` |
| `POST /api/auth/login` evil Origin | `403 BAD_ORIGIN` |
| `POST /api/auth/login` `Origin: http://play.quiz`, bad password | `401 BAD_CREDENTIALS` (origin accepted) |
| `POST /api/auth/login` `Origin: http://play.quiz`, valid `owner` | `200`, session cookie set |
| Cookie flags over HTTP | `HttpOnly; SameSite=lax; Path=/` — no `Secure`, correct for HTTP |
| `GET /api/competitions` with session | `200` |
| `POST /api/auth/logout` with `Origin: http://play.quiz` | `200` |
| `POST /api/join` with `Origin: http://play.quiz` | `400 VALIDATION` (origin accepted) |
| `POST /api/auth/login` to `nip.io` host, no Origin | `403 BAD_ORIGIN` |
| `POST /api/auth/login` to `nip.io` host, matching Origin, bad password | `401 BAD_CREDENTIALS` (origin accepted) |
| `POST /api/auth/login` to `play.quiz` with `Origin: http://play.quiz.192.168.1.86.nip.io` | `403 BAD_ORIGIN` (cross-name request rejected) |
| Default Apache vhost (`Host: 192.168.1.86`) | Apache default page, unchanged |
| Direct app `http://192.168.1.86:3000/` | `200` |

These checks prove the proxy preserves the Host header and the existing auth,
CSRF and origin behavior still applies to the custom domain. They also show
that the two hostnames are not treated as interchangeable origins.

### 13.4 Per-device DNS (required for exact `play.quiz`)

Set the Wi-Fi DNS server to **`192.168.1.86`**. Use `192.168.1.254` as the
secondary server where the OS allows it, so ordinary Internet DNS still works
if the host is off.

- **iPhone / iPad:** Settings → Wi-Fi → tap the ⓘ next to `gaduldhoj@vianet` →
  Configure DNS → Manual → Add Server `192.168.1.86`; add `192.168.1.254` as
  the second server.
- **Android:** Settings → Network & internet → Wi-Fi → gear next to the SSID →
  IP settings → Static. Enter the phone’s current IP (for example
  `192.168.1.x`), gateway `192.168.1.254`, prefix length `24`, DNS 1
  `192.168.1.86`, DNS 2 `192.168.1.254`. Some Android builds only expose
  Private DNS; set Private DNS to Off/Automatic. Static IP is the fiddliest
  step — if you cannot change DNS, use the fallback in 13.5.
- **Windows 10/11:** Settings → Network & Internet → Wi-Fi → Hardware
  properties → DNS server assignment → Edit → Manual → IPv4 On → Preferred
  `192.168.1.86`, Alternate `192.168.1.254`. Or use `ncpa.cpl` → adapter →
  IPv4 properties.
- **macOS:** System Settings → Network → Wi-Fi → Details → DNS → `+` →
  `192.168.1.86`.
- **Linux (NetworkManager):**
  `nmcli connection modify "gaduldhoj@vianet" ipv4.dns "192.168.1.86 192.168.1.254" ipv4.ignore-auto-dns yes && nmcli connection up "gaduldhoj@vianet"`.

Disable these while testing if `play.quiz` still does not resolve:

- Android Private DNS
- Chrome/Firefox Secure DNS
- iCloud Private Relay
- Any VPN that sends DNS to a remote resolver

Some phones keep using the router’s IPv6 DNS even after you set an IPv4 DNS.
If `play.quiz` returns NXDOMAIN on a phone, use the fallback in 13.5 or disable
IPv6 for that Wi-Fi network.

Type the full **`http://play.quiz`** including `http://`; some browsers treat an
unknown suffix as a search term. The QR code avoids typing on phones.

The host itself already resolves `play.quiz` from `/etc/hosts`; the host’s own
DNS does not need to change.

### 13.5 Zero-config fallback (no per-device DNS)

If changing DNS on a phone is inconvenient, use:

**http://play.quiz.192.168.1.86.nip.io/**

`nip.io` is public DNS that maps the embedded `192.168.1.86` back to the
private address. The Apache vhost has a `ServerAlias` for this name, so it
serves the same app on port 80. It is not the exact `play.quiz` name, but it
needs no DNS change. The app still stays LAN-only because the resolved address
is private.

Direct IP fallback: **http://192.168.1.86:3000/**.

### 13.6 Router option (best long-term)

If you can reach the router admin page, add a static DNS record:

```text
play.quiz   192.168.1.86
```

and a DHCP reservation for this host’s Wi-Fi MAC. Then no per-device DNS change
is needed. The router at `192.168.1.254` currently has no reachable web UI on
80/443/8080/8000, so this could not be applied.

### 13.7 Limitations

- `play.quiz` is local-only. It will not resolve on cellular or outside this
  LAN.
- The host address is DHCP. If it changes, update `/etc/hosts`, the
  `DNSStubListenerExtra` value, and the `ServerAlias`; the vhost proxy to
  `127.0.0.1:3000` does not need changing. Add a DHCP reservation.
- If the host is off, devices using it as DNS lose DNS. Keep
  `192.168.1.254` as secondary where possible.
- If UFW is enabled later, allow LAN-only DNS and HTTP:
  `sudo ufw allow from 192.168.1.0/24 to any port 53 proto udp`,
  `sudo ufw allow from 192.168.1.0/24 to any port 53 proto tcp`,
  `sudo ufw allow from 192.168.1.0/24 to any port 80 proto tcp`.
- No application source, auth, CSRF, database, `.env`, secret or firewall
  change was made.

### 13.8 Rollback

```bash
sudo a2dissite play.quiz
sudo rm -f /etc/apache2/sites-available/play.quiz.conf
sudo rm -f /etc/NetworkManager/dispatcher.d/90-quizschool-dns
sudo cp -a /root/quizschool-lan-backup-20261129-181325/hosts /etc/hosts
sudo cp -a /root/quizschool-lan-backup-20261129-181325/resolved.conf /etc/systemd/resolved.conf
sudo systemctl restart systemd-resolved
sudo systemctl reload apache2
```

The `proxy` and `proxy_http` modules are left enabled to avoid breaking other
vhosts. If you are sure nothing else uses them:

```bash
sudo a2dismod proxy_http proxy
sudo systemctl reload apache2
```

### 13.9 Checks

```bash
dig +short @192.168.1.86 play.quiz A
curl -sS -o /dev/null -w '%{http_code}\n' http://play.quiz/
curl -sS -o /dev/null -w '%{http_code}\n' http://play.quiz.192.168.1.86.nip.io/
ss -tlnup | grep -E '192\.168\.1\.86:53|:80 '
apache2ctl -S
journalctl -u systemd-resolved -n 30 --no-pager
```

The setup scripts are copied to `docs/lan-testing/setup-play-quiz.sh`,
`docs/lan-testing/finish-play-quiz.sh`, and
`docs/lan-testing/rollback-play-quiz.sh` for reference. Run them in that order;
`rollback-play-quiz.sh` reverses both. The live config is
`/etc/apache2/sites-available/play.quiz.conf` and
`/etc/systemd/resolved.conf`.
