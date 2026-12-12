#!/usr/local/bin/python3
# SPDX-License-Identifier: MIT
"""Grafana settings of the ADM application.

Grafana keeps its configuration and its data on the volume of the package:

    /volumeX/.@cappysan-grafana/grafana.ini
    /volumeX/.@cappysan-grafana/data
    /volumeX/.@cappysan-grafana/logs
    /volumeX/.@cappysan-grafana/plugins

grafana.ini is created from grafana.ini.dist when it is missing, and is edited
by the ADM application. A missing or commented key is unset: the default value
of Grafana is used. Saving an empty value comments the key.

The certbot deploy hook is registered in /usr/etc/cappysan.conf, section [CERTBOT]:

    [CERTBOT]
    deploy.grafana = /usr/local/AppCentral/cappysan-grafana/CONTROL/certbot-deploy.sh

Usage: settings.py init                create the data folders and grafana.ini
       settings.py ini-file            print the path of grafana.ini
       settings.py secure              chmod 600 the settings file
       settings.py certbot-register    add the certbot deploy hook
       settings.py certbot-unregister  remove the certbot deploy hook
"""
import configparser
import os
import re
import secrets
import shutil
import sys

CONF_FILE    = '/usr/etc/cappysan.conf'
PKG_DIR      = '/usr/local/AppCentral/cappysan-grafana'
INI_DIST     = PKG_DIR + '/grafana.ini.dist'
CERTBOT_KEY  = 'deploy.grafana'
CERTBOT_HOOK = PKG_DIR + '/CONTROL/certbot-deploy.sh'
USER         = 'admin'
SUBDIRS      = ('data', 'logs', 'plugins')

# Settings of the General tab: (section, key) in grafana.ini, and Grafana's default
FIELDS = {
    'protocol':          ('server', 'protocol'),
    'http_addr':         ('server', 'http_addr'),
    'http_port':         ('server', 'http_port'),
    'root_url':          ('server', 'root_url'),
    'anonymous_enabled': ('auth.anonymous', 'enabled'),
    'allow_sign_up':     ('users', 'allow_sign_up'),
}
DEFAULTS = {
    'protocol':          'http',
    'listen':            '0.0.0.0:3000',
    'root_url':          '%(protocol)s://%(domain)s:%(http_port)s/',
    'anonymous_enabled': 'false',
    'allow_sign_up':     'false',
}


# Settings file
# =============
def secure():
    """The file can hold passwords: readable by root only."""
    try:
        os.chmod(CONF_FILE, 0o600)
    except Exception:
        pass


def load():
    secure()
    cp = configparser.RawConfigParser()
    cp.optionxform = str
    try:
        cp.read(CONF_FILE)
    except Exception:
        pass
    return cp


def save(cp):
    os.makedirs(os.path.dirname(CONF_FILE), exist_ok=True)
    tmp = CONF_FILE + '.grafana.tmp'
    with open(tmp, 'w') as f:
        cp.write(f)
    os.chmod(tmp, 0o600)
    os.replace(tmp, CONF_FILE)


# Folders
# =======
def data_dir():
    """/volumeX/.@cappysan-grafana, on the volume of the package:
    /usr/local/AppCentral/cappysan-grafana -> /volumeX/.@plugins/AppCentral/cappysan-grafana"""
    real   = os.path.realpath(PKG_DIR)
    volume = real.split('/')[1]
    if not re.match(r'^volume[0-9]+$', volume):
        raise RuntimeError('The package is not installed on a volume: ' + real)
    return '/%s/.@cappysan-grafana' % volume


def ini_file():
    return data_dir() + '/grafana.ini'


def chown(path):
    try:
        shutil.chown(path, USER, 'root')
    except Exception:
        pass


# grafana.ini
# ===========
def read_ini():
    with open(ini_file()) as f:
        return f.read()


def write_ini(content):
    path = ini_file()
    tmp  = path + '.tmp'
    with open(tmp, 'w') as f:
        f.write(content)
    os.chmod(tmp, 0o640)
    chown(tmp)
    os.replace(tmp, path)


def secret_key(content):
    """Value of [security] secret_key, or None."""
    for section, key, value, active in ini_lines(content):
        if section == 'security' and key == 'secret_key' and active:
            return value
    return None


def default_ini(keep_secret=None):
    """grafana.ini.dist with the data folder, and a random secret key. The secret key
    encrypts the secrets kept by Grafana (data sources...): keep_secret keeps it."""
    with open(INI_DIST) as f:
        text = f.read()
    text = text.replace('@DATA_DIR@', data_dir())
    key  = keep_secret or secrets.token_hex(32)
    return re.sub(r'(?m)^(secret_key[ \t]*=[ \t]*)X+[ \t]*$', lambda m: m.group(1) + key, text)


def reset_ini():
    """Replace grafana.ini by the default configuration, keeping its secret key."""
    try:
        old = secret_key(read_ini())
    except FileNotFoundError:
        old = None
    write_ini(default_ini(old))


def init():
    """Create the data folders, and grafana.ini when missing."""
    top = data_dir()
    os.makedirs(top, exist_ok=True)
    os.chmod(top, 0o750)
    chown(top)
    for name in SUBDIRS:
        path = top + '/' + name
        os.makedirs(path, exist_ok=True)
        chown(path)
    if not os.path.isfile(ini_file()):
        write_ini(default_ini())


SECTION_RE = re.compile(r'^\s*\[([^\]]+)\]')
KEY_RE     = re.compile(r'^\s*(;|#)?\s*([A-Za-z0-9_.]+)\s*=\s*(.*?)\s*$')


def ini_lines(content):
    """(section, key, value, active) for each key line, active is False when commented."""
    section = None
    for line in content.splitlines():
        m = SECTION_RE.match(line)
        if m:
            section = m.group(1).strip()
            continue
        m = KEY_RE.match(line)
        if m and section is not None:
            yield section, m.group(2), m.group(3), m.group(1) is None


def get_set():
    """The General settings that are set in grafana.ini."""
    found = {}
    for section, key, value, active in ini_lines(read_ini()):
        for name, where in FIELDS.items():
            if where == (section, key) and active and value != '':
                found[name] = value
    return found


def set_ini_values(content, updates):
    """updates: {(section, key): value}, None comments the key.

    The active lines of the key in its section are changed, or else its first
    commented line. A missing key is added at the end of its section, or in a new
    section."""
    lines   = content.splitlines(True)
    found   = {}
    ends    = {}
    section = None
    for i, line in enumerate(lines):
        m = SECTION_RE.match(line)
        if m:
            section = m.group(1).strip()
            ends[section] = i + 1
            continue
        if section is None:
            continue
        if line.strip():
            ends[section] = i + 1
        m = KEY_RE.match(line)
        if m and (section, m.group(2)) in updates:
            found.setdefault((section, m.group(2)), []).append((i, m.group(1) is None))

    missing = []
    for where, value in updates.items():
        places = found.get(where, [])
        active = [i for i, is_active in places if is_active]
        if value is None:
            for i in active:
                lines[i] = ';' + lines[i]
        elif active:
            for i in active:
                lines[i] = '%s = %s\n' % (where[1], value)
        elif places:
            lines[places[0][0]] = '%s = %s\n' % (where[1], value)
        else:
            missing.append((where, value))

    # Missing keys, from the end of the file so the line numbers stay valid
    for (sec, key), value in sorted(missing, key=lambda x: -ends.get(x[0][0], len(lines) + 1)):
        if sec in ends:
            lines.insert(ends[sec], '%s = %s\n' % (key, value))
        else:
            if lines and not lines[-1].endswith('\n'):
                lines[-1] += '\n'
            lines.append('\n[%s]\n%s = %s\n' % (sec, key, value))
    return ''.join(lines)


def set_values(values):
    """values: {name: value} of the General tab, an empty value unsets the setting."""
    updates = {}
    for name, value in values.items():
        if name in FIELDS:
            updates[FIELDS[name]] = value if value != '' else None
    # Secure cookies only work over HTTPS: follow the protocol
    if 'protocol' in values:
        updates[('security', 'cookie_secure')] = 'true' if values['protocol'] == 'https' else 'false'
    write_ini(set_ini_values(read_ini(), updates))


# Certbot
# =======
def certbot_register(register=True):
    cp = load()
    if register:
        if not cp.has_section('CERTBOT'):
            cp.add_section('CERTBOT')
        if cp.has_option('CERTBOT', CERTBOT_KEY) and cp.get('CERTBOT', CERTBOT_KEY) == CERTBOT_HOOK:
            return
        cp.set('CERTBOT', CERTBOT_KEY, CERTBOT_HOOK)
    else:
        if not cp.has_section('CERTBOT') or not cp.has_option('CERTBOT', CERTBOT_KEY):
            return
        cp.remove_option('CERTBOT', CERTBOT_KEY)
    save(cp)


if __name__ == '__main__':
    try:
        if sys.argv[1:] == ['init']:
            init()
        elif sys.argv[1:] == ['ini-file']:
            print(ini_file())
        elif sys.argv[1:] == ['secure']:
            secure()
        elif sys.argv[1:] == ['certbot-register']:
            certbot_register(True)
        elif sys.argv[1:] == ['certbot-unregister']:
            certbot_register(False)
        else:
            sys.stderr.write(__doc__)
            sys.exit(2)
    except RuntimeError as e:
        sys.stderr.write(str(e) + '\n')
        sys.exit(1)
