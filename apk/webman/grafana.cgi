#!/usr/local/bin/python3
# Grafana UI CGI
# SPDX-License-Identifier: MIT
import json
import os
import re
import subprocess
import sys
from urllib.parse import parse_qs

sys.path.insert(0, '/usr/local/AppCentral/cappysan-grafana/CONTROL')
import settings  # noqa: E402

START_STOP = '/usr/local/AppCentral/cappysan-grafana/CONTROL/start-stop.sh'
PID_FILE   = '/var/run/grafana.pid'


def get_params():
    body = ''
    if os.environ.get('REQUEST_METHOD') == 'POST':
        try:
            length = int(os.environ.get('CONTENT_LENGTH', 0))
        except ValueError:
            length = 0
        if length > 0:
            body = sys.stdin.read(length)
    query = os.environ.get('QUERY_STRING', '')
    params = parse_qs(query + '&' + body, keep_blank_values=True)
    return {k: v[0] for k, v in params.items()}


def param(params, name, default=''):
    return params.get(name, default)


def respond(data):
    print('Content-Type: application/json\r\n\r\n', end='')
    print(json.dumps(data), end='', flush=True)


def error(msg):
    return {'success': False, 'error_msg': msg}


# Uptime
# ======
def daemon_uptime():
    """Seconds since the daemon started, or -1 when it is not running."""
    try:
        with open(PID_FILE) as f:
            pid = f.read().strip()
        if not pid.isdigit():
            return -1
        with open('/proc/{}/stat'.format(pid)) as f:
            # The command name may contain spaces: split after the closing parenthesis.
            start_ticks = int(f.read().rsplit(')', 1)[1].split()[19])
        with open('/proc/uptime') as f:
            sys_uptime = float(f.read().split()[0])
        return max(0, int(sys_uptime - start_ticks / os.sysconf('SC_CLK_TCK')))
    except Exception:
        return -1


# General
# =======
def listen_value(values):
    """http_addr and http_port as one value: host:port. Empty when both are unset."""
    if 'http_addr' not in values and 'http_port' not in values:
        return ''
    host = values.get('http_addr', '')
    if ':' in host:
        host = '[%s]' % host
    return '%s:%s' % (host, values.get('http_port', '3000'))


def split_listen(listen):
    """host:port -> (http_addr, http_port), an empty value unsets. IPv6: [::1]:3000"""
    if listen == '':
        return '', ''
    host, sep, port = listen.rpartition(':')
    if not sep or not (port.isdigit() and 1 <= int(port) <= 65535) or re.search(r'\s', host):
        return None
    if host.startswith('[') and host.endswith(']'):
        host = host[1:-1]
    return host, port


def get_settings():
    try:
        values = settings.get_set()
    except (OSError, RuntimeError) as e:
        return error('Could not read grafana.ini: %s' % e)
    values['listen'] = listen_value(values)
    values.pop('http_addr', None)
    values.pop('http_port', None)
    return {
        'success':  True,
        'set':      values,
        'defaults': settings.DEFAULTS,
        'uptime':   daemon_uptime(),
    }


def set_settings(params):
    keys   = [k for k in settings.FIELDS if k not in ('http_addr', 'http_port')]
    values = {key: params[key].strip() for key in keys if key in params}
    if values.get('protocol', '') not in ('', 'http', 'https'):
        return error('Invalid value: protocol')
    for key in ('anonymous_enabled', 'allow_sign_up'):
        if values.get(key, '') not in ('', 'true', 'false'):
            return error('Invalid value: ' + key)
    if re.search(r'\s', values.get('root_url', '')):
        return error('Invalid value: root_url')
    if 'listen' in params:
        split = split_listen(params['listen'].strip())
        if split is None:
            return error('Invalid value: listen, expected host:port')
        values['http_addr'], values['http_port'] = split
    try:
        settings.set_values(values)
    except (OSError, RuntimeError) as e:
        return error('Could not write grafana.ini: %s' % e)
    return {'success': True}


# Configuration
# =============
def get_configuration():
    try:
        return {'success': True, 'grafana_ini': settings.read_ini()}
    except (OSError, RuntimeError) as e:
        return error('Could not read grafana.ini: %s' % e)


def set_configuration(params):
    if 'grafana_ini' not in params:
        return error('Missing value: grafana_ini')
    try:
        settings.write_ini(params['grafana_ini'])
    except (OSError, RuntimeError) as e:
        return error('Could not write grafana.ini: %s' % e)
    return {'success': True}


def default_configuration():
    try:
        settings.reset_ini()
    except (OSError, RuntimeError) as e:
        return error('Could not write grafana.ini: %s' % e)
    return {'success': True}


def run(action):
    subprocess.Popen([START_STOP, action], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, close_fds=True)
    return {'success': True}


PARAMS = get_params()
ACT = param(PARAMS, 'act')
TAB = param(PARAMS, 'tab')

# An error is returned to the UI, which would otherwise wait for an answer
try:
    if ACT == 'get' and TAB == 'general':
        respond(get_settings())

    elif ACT == 'set' and TAB == 'general':
        respond(set_settings(PARAMS))

    elif ACT == 'get' and TAB == 'configuration':
        respond(get_configuration())

    elif ACT == 'set' and TAB == 'configuration':
        respond(set_configuration(PARAMS))

    elif ACT == 'default' and TAB == 'configuration':
        respond(default_configuration())

    elif ACT == 'restart':
        respond(run(ACT))

    elif ACT == 'status':
        respond({'success': True, 'uptime': daemon_uptime()})

    else:
        respond({'success': False, 'error_code': 400, 'error_msg': 'Unknown action'})
except Exception as e:
    respond({'success': False, 'error_msg': '%s: %s' % (type(e).__name__, e)})
