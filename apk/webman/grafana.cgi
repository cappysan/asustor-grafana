#!/bin/sh
# Grafana UI CGI
# SPDX-License-Identifier: MIT

BODY=""
if [ "$REQUEST_METHOD" = "POST" ] && [ -n "$CONTENT_LENGTH" ] && [ "$CONTENT_LENGTH" -gt 0 ]; then
    BODY=$(dd bs=1 count="$CONTENT_LENGTH" 2>/dev/null)
fi

ALL_PARAMS="${QUERY_STRING}&${BODY}"

urldecode() {
    echo "$1" | awk 'BEGIN{
        for (i=0; i<256; i++) chr[sprintf("%02X", i)] = sprintf("%c", i)
    }
    {
        gsub(/\+/, " ")
        out = ""
        while (match($0, /%[0-9A-Fa-f][0-9A-Fa-f]/)) {
            out = out substr($0, 1, RSTART-1) chr[toupper(substr($0, RSTART+1, 2))]
            $0 = substr($0, RSTART+RLENGTH)
        }
        print out $0
    }'
}

get_param() {
    raw=$(echo "$ALL_PARAMS" | tr '&' '\n' | grep "^${1}=" | head -1 | cut -d= -f2-)
    urldecode "$raw"
}

ACT=$(get_param act)
TAB=$(get_param tab)

respond() {
    printf 'Content-Type: application/json\r\n\r\n'
    printf '%s' "$1"
}

CFG_DIR="/share/Configuration/grafana"
if [ -n "$APKG_CFG_DIR" ]; then CFG_DIR="$APKG_CFG_DIR"; fi
ENV_FILE="${CFG_DIR}/env"
GRAFANA_INI="${CFG_DIR}/grafana.ini"

APACHE_SITES_AVAILABLE="${CFG_DIR}/deps.d/apache/sites-available"
APACHE_SITES_ENABLED="${CFG_DIR}/deps.d/apache/sites-enabled"
APACHE_CONF_AVAILABLE="${APACHE_SITES_AVAILABLE}/grafana.conf"
APACHE_CONF_ENABLED="${APACHE_SITES_ENABLED}/grafana.conf"

find_python() {
    for P in python3 python /usr/local/bin/python3 /usr/bin/python3 /usr/bin/python; do
        if command -v "$P" >/dev/null 2>&1; then echo "$P"; return; fi
    done
}

case "$ACT" in

    get)
        PYTHON=$(find_python)
        if [ -z "$PYTHON" ]; then
            respond '{"success":false,"error_code":500,"error_msg":"No python interpreter found"}'
            exit 0
        fi

        case "$TAB" in
            settings)
                APACHE_PROXY_ENABLED="false"
                if [ -f "$APACHE_CONF_AVAILABLE" ]; then
                    APACHE_PROXY_ENABLED="true"
                fi

                export _ENV_FILE="$ENV_FILE"
                export _APACHE_PROXY_ENABLED="$APACHE_PROXY_ENABLED"
                export _GRAFANA_INI="$GRAFANA_INI"

                RESULT=$("$PYTHON" - << 'PYEOF'
import json, os, re, socket

env_path = os.environ.get('_ENV_FILE', '')
ini_path = os.environ.get('_GRAFANA_INI', '')

def parse_env(path):
    data = {}
    try:
        with open(path) as f:
            for line in f:
                line = line.rstrip('\n')
                s = line.strip()
                if not s or s.startswith('#'):
                    continue
                m = re.match(r'^\s*export\s+([A-Za-z0-9_]+)\s*=\s*(.*)$', line)
                if not m:
                    m = re.match(r'^\s*([A-Za-z0-9_]+)\s*=\s*(.*)$', line)
                if m:
                    key = m.group(1)
                    val = m.group(2).strip().strip("'").strip('"')
                    data[key] = val
    except Exception:
        pass
    return data

def read_ini_value(path, section, key):
    try:
        with open(path) as f:
            current_section = None
            for line in f:
                line = line.rstrip('\n')
                m = re.match(r'^\[([^\]]+)\]', line.strip())
                if m:
                    current_section = m.group(1).strip()
                    continue
                if current_section == section:
                    m = re.match(r'^\s*' + re.escape(key) + r'\s*=\s*(.*)', line)
                    if m:
                        return m.group(1).strip()
    except Exception:
        pass
    return ''

d = parse_env(env_path)

hostname = ''
fqdn = ''
try:
    hostname = socket.gethostname()
    fqdn = socket.getfqdn()
except Exception:
    pass

lan_ips = {'lan1': '', 'lan2': ''}
default_gateway = ''
gateway_ip = ''
try:
    import configparser
    with open('/etc/nas.conf') as f:
        raw = '[__root__]\n' + f.read()
    cp = configparser.RawConfigParser()
    cp.read_string(raw)
    for s in cp.sections():
        if s.lower() == 'network':
            for k, v in cp.items(s):
                k_lower = k.lower()
                if k_lower in ('lan1ip', 'lan1_ip'): lan_ips['lan1'] = v.strip()
                if k_lower in ('lan2ip', 'lan2_ip'): lan_ips['lan2'] = v.strip()
                if k_lower in ('defaultgateway', 'default_gateway'): default_gateway = v.strip()
except Exception:
    pass

if default_gateway and default_gateway in lan_ips:
    gateway_ip = lan_ips[default_gateway]

result = {
    'success': True,
    'web_url_override':       d.get('WEB_URL_OVERRIDE', ''),
    'apache_proxy_enabled':   os.environ.get('_APACHE_PROXY_ENABLED', 'false') == 'true',
    'hostname':               hostname,
    'fqdn':                   fqdn,
    'lan_ips':                lan_ips,
    'gateway_ip':             gateway_ip,
    'server_protocol':        read_ini_value(ini_path, 'server', 'protocol'),
    'server_http_addr':       read_ini_value(ini_path, 'server', 'http_addr'),
    'server_http_port':       read_ini_value(ini_path, 'server', 'http_port'),
    'auth_anonymous_enabled': read_ini_value(ini_path, 'auth.anonymous', 'enabled'),
}
print(json.dumps(result))
PYEOF
)
                printf 'Content-Type: application/json\r\n\r\n'
                printf '%s' "$RESULT"
                ;;

            configuration)
                export _GRAFANA_INI="$GRAFANA_INI"
                RESULT=$("$PYTHON" - << 'PYEOF'
import json, os
path = os.environ.get('_GRAFANA_INI', '')
try:
    with open(path) as f:
        content = f.read()
except Exception:
    content = ''
print(json.dumps({'success': True, 'grafana_ini': content}))
PYEOF
)
                printf 'Content-Type: application/json\r\n\r\n'
                printf '%s' "$RESULT"
                ;;

            apache)
                A_HOSTNAME="grafana"
                A_FQDN='${hostname}.${domain}'
                A_REDIRECT='https://${server_fqdn}/'
                A_PROXY_TO='https://127.0.0.1:3000/'
                if [ -f "$APACHE_CONF_AVAILABLE" ]; then
                    EXTRACTED_H=$(grep -m1 "^Define hostname " "$APACHE_CONF_AVAILABLE" 2>/dev/null | sed 's/^Define hostname[ ]*//')
                    EXTRACTED_F=$(grep -m1 "^Define server_fqdn " "$APACHE_CONF_AVAILABLE" 2>/dev/null | sed 's/^Define server_fqdn[ ]*//')
                    EXTRACTED_R=$(grep -m1 "^Define redirect_to " "$APACHE_CONF_AVAILABLE" 2>/dev/null | sed 's/^Define redirect_to[ ]*//')
                    EXTRACTED_P=$(grep -m1 "^Define proxy_to " "$APACHE_CONF_AVAILABLE" 2>/dev/null | sed 's/^Define proxy_to[ ]*//')
                    [ -n "$EXTRACTED_H" ] && A_HOSTNAME="$EXTRACTED_H"
                    [ -n "$EXTRACTED_F" ] && A_FQDN="$EXTRACTED_F"
                    [ -n "$EXTRACTED_R" ] && A_REDIRECT="$EXTRACTED_R"
                    [ -n "$EXTRACTED_P" ] && A_PROXY_TO="$EXTRACTED_P"
                fi

                export _A_HOSTNAME="$A_HOSTNAME"
                export _A_FQDN="$A_FQDN"
                export _A_REDIRECT="$A_REDIRECT"
                export _A_PROXY_TO="$A_PROXY_TO"

                RESULT=$("$PYTHON" - << 'PYEOF'
import json, os
print(json.dumps({
    'success': True,
    'apache_hostname':    os.environ.get('_A_HOSTNAME', 'grafana'),
    'apache_fqdn':        os.environ.get('_A_FQDN', '${hostname}.${domain}'),
    'apache_redirect_to': os.environ.get('_A_REDIRECT', 'https://${server_fqdn}/'),
    'apache_proxy_to':    os.environ.get('_A_PROXY_TO', 'https://127.0.0.1:3000/')
}))
PYEOF
)
                printf 'Content-Type: application/json\r\n\r\n'
                printf '%s' "$RESULT"
                ;;

            *)
                respond '{"success":true}'
                ;;
        esac
        ;;

    set)
        PYTHON=$(find_python)
        if [ -z "$PYTHON" ]; then
            respond '{"success":false,"error_code":500,"error_msg":"No python interpreter found"}'
            exit 0
        fi
        mkdir -p "$CFG_DIR"

        case "$TAB" in
            settings)
                URL_OVERRIDE=$(get_param web_url_override)
                SERVER_PROTOCOL=$(get_param server_protocol)
                SERVER_HTTP_ADDR=$(get_param server_http_addr)
                SERVER_HTTP_PORT=$(get_param server_http_port)
                AUTH_ANON_ENABLED=$(get_param auth_anonymous_enabled)

                export _ENV_FILE="$ENV_FILE"
                export _URL_OVERRIDE="$URL_OVERRIDE"
                export _GRAFANA_INI="$GRAFANA_INI"
                export _SERVER_PROTOCOL="$SERVER_PROTOCOL"
                export _SERVER_HTTP_ADDR="$SERVER_HTTP_ADDR"
                export _SERVER_HTTP_PORT="$SERVER_HTTP_PORT"
                export _AUTH_ANON_ENABLED="$AUTH_ANON_ENABLED"

                "$PYTHON" - << 'PYEOF'
import os, re

# --- env file (WEB_URL_OVERRIDE) ---
env_path = os.environ.get('_ENV_FILE', '')
updates = {
    'WEB_URL_OVERRIDE': os.environ.get('_URL_OVERRIDE', ''),
}

try:
    with open(env_path) as f:
        lines = f.readlines()
except Exception:
    lines = []

seen = set()

def render_env(key, val):
    return '%s="%s"\n' % (key, val)

out = []
for line in lines:
    m = re.match(r'^\s*([A-Za-z0-9_]+)\s*=', line)
    if m and m.group(1) in updates:
        key = m.group(1)
        out.append(render_env(key, updates[key]))
        seen.add(key)
    else:
        out.append(line)

for key, val in updates.items():
    if key not in seen:
        if out and not out[-1].endswith('\n'):
            out[-1] = out[-1] + '\n'
        out.append(render_env(key, val))

with open(env_path, 'w') as f:
    f.writelines(out)

# --- grafana.ini ---
ini_path = os.environ.get('_GRAFANA_INI', '')
ini_updates = {
    ('server',         'protocol'):  os.environ.get('_SERVER_PROTOCOL', ''),
    ('server',         'http_addr'): os.environ.get('_SERVER_HTTP_ADDR', ''),
    # Port: digits only, Grafana's default is 3000
    ('server',         'http_port'): os.environ.get('_SERVER_HTTP_PORT', '') if re.match(r'^[0-9]{1,5}$', os.environ.get('_SERVER_HTTP_PORT', '')) else '3000',
    ('auth.anonymous', 'enabled'):   os.environ.get('_AUTH_ANON_ENABLED', 'false'),
    # Secure cookies only work over HTTPS: follow the protocol
    ('security',       'cookie_secure'): 'true' if os.environ.get('_SERVER_PROTOCOL', '') == 'https' else 'false',
}

try:
    with open(ini_path) as f:
        lines = f.readlines()
except Exception:
    lines = []

current_section = None
written = set()
out = []

for line in lines:
    stripped = line.strip()
    m_sec = re.match(r'^\[([^\]]+)\]', stripped)
    if m_sec:
        current_section = m_sec.group(1).strip()
        out.append(line)
        continue
    m_kv = re.match(r'^(\s*)([A-Za-z0-9_.]+)\s*=', stripped)
    if m_kv and current_section is not None:
        key = m_kv.group(2).strip()
        pair = (current_section, key)
        if pair in ini_updates:
            indent = re.match(r'^(\s*)', line).group(1)
            out.append('%s%s = %s\n' % (indent, key, ini_updates[pair]))
            written.add(pair)
            continue
    out.append(line)

# Append any keys not yet found under their section
from collections import defaultdict
missing = defaultdict(list)
for (sec, key), val in ini_updates.items():
    if (sec, key) not in written:
        missing[sec].append((key, val))

for target_sec, pairs in missing.items():
    inserted = False
    new_out = []
    in_target = False
    for line in out:
        new_out.append(line)
        m_sec = re.match(r'^\[([^\]]+)\]', line.strip())
        if m_sec:
            if in_target and not inserted:
                for k, v in pairs:
                    new_out.insert(-1, '%s = %s\n' % (k, v))
                inserted = True
            in_target = (m_sec.group(1).strip() == target_sec)
    if in_target and not inserted:
        for k, v in pairs:
            new_out.append('%s = %s\n' % (k, v))
        inserted = True
    if not inserted:
        new_out.append('\n[%s]\n' % target_sec)
        for k, v in pairs:
            new_out.append('%s = %s\n' % (k, v))
    out = new_out

with open(ini_path, 'w') as f:
    f.writelines(out)
PYEOF
                chmod 640 "$ENV_FILE" 2>/dev/null
                chmod 640 "$GRAFANA_INI" 2>/dev/null

                respond '{"success":true}'
                ;;

            configuration)
                GRAFANA_INI_CONTENT=$(get_param grafana_ini)
                export _GRAFANA_INI="$GRAFANA_INI"
                export _GRAFANA_INI_CONTENT="$GRAFANA_INI_CONTENT"
                "$PYTHON" - << 'PYEOF'
import os
path = os.environ.get('_GRAFANA_INI', '')
content = os.environ.get('_GRAFANA_INI_CONTENT', '')
with open(path, 'w') as f:
    f.write(content)
PYEOF
                chmod 640 "$GRAFANA_INI" 2>/dev/null
                respond '{"success":true}'
                ;;

            apache)
                APACHE_HOSTNAME=$(get_param apache_hostname)
                APACHE_FQDN=$(get_param apache_fqdn)
                APACHE_REDIRECT=$(get_param apache_redirect_to)
                APACHE_PROXY_TO=$(get_param apache_proxy_to)

                [ -z "$APACHE_HOSTNAME" ] && APACHE_HOSTNAME="grafana"
                [ -z "$APACHE_FQDN" ] && APACHE_FQDN='${hostname}.${domain}'
                [ -z "$APACHE_REDIRECT" ] && APACHE_REDIRECT='https://${server_fqdn}/'
                [ -z "$APACHE_PROXY_TO" ] && APACHE_PROXY_TO='https://127.0.0.1:3000/'

                mkdir -p "$APACHE_SITES_AVAILABLE" 2>/dev/null
                if [ ! -f "$APACHE_CONF_AVAILABLE" ]; then
                    TEMPLATE="/usr/local/AppCentral/cappysan-grafana/CONTROL/apache.conf"
                    if [ -f "$TEMPLATE" ]; then
                        cp "$TEMPLATE" "$APACHE_CONF_AVAILABLE"
                    fi
                fi

                export _A_HOSTNAME="$APACHE_HOSTNAME"
                export _A_FQDN="$APACHE_FQDN"
                export _A_REDIRECT="$APACHE_REDIRECT"
                export _A_PROXY_TO="$APACHE_PROXY_TO"
                export _CONF="$APACHE_CONF_AVAILABLE"

                "$PYTHON" - << 'PYEOF'
import os

path = os.environ.get('_CONF', '')
hostname = os.environ.get('_A_HOSTNAME', 'grafana')
fqdn = os.environ.get('_A_FQDN', '${hostname}.${domain}')
redirect = os.environ.get('_A_REDIRECT', 'https://${server_fqdn}/')
proxy_to = os.environ.get('_A_PROXY_TO', 'https://127.0.0.1:3000/')

try:
    with open(path) as f:
        lines = f.readlines()
except Exception:
    lines = []

out = []
for line in lines:
    if line.startswith('Define hostname '):
        out.append('Define hostname    %s\n' % hostname)
    elif line.startswith('Define server_fqdn '):
        out.append('Define server_fqdn %s\n' % fqdn)
    elif line.startswith('Define redirect_to '):
        out.append('Define redirect_to %s\n' % redirect)
    elif line.startswith('Define proxy_to '):
        out.append('Define proxy_to %s\n' % proxy_to)
    else:
        out.append(line)

with open(path, 'w') as f:
    f.writelines(out)
PYEOF

                mkdir -p "$APACHE_SITES_ENABLED" 2>/dev/null
                rm -f "$APACHE_CONF_ENABLED" 2>/dev/null
                ln -s ../sites-available/grafana.conf "$APACHE_CONF_ENABLED" 2>/dev/null

                APACHE_SCRIPT="/usr/local/AppCentral/cappysan-apache/CONTROL/start-stop.sh"
                if [ ! -f "$APACHE_SCRIPT" ]; then
                    respond '{"success":true,"warning":"cappysan-apache package is not installed."}'
                elif ! "$APACHE_SCRIPT" reload >/dev/null 2>&1; then
                    respond '{"success":true,"warning":"Failed to reload cappysan-apache."}'
                else
                    respond '{"success":true}'
                fi
                ;;

            *)
                respond '{"success":true}'
                ;;
        esac
        ;;

    restart)
        /usr/local/AppCentral/cappysan-grafana/CONTROL/start-stop.sh restart >/dev/null 2>&1 &
        respond '{"success":true}'
        ;;

    *)
        respond '{"success":false,"error_code":400,"error_msg":"Unknown action"}'
        ;;
esac
exit 0
