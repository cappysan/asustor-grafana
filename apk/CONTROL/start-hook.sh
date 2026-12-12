#!/usr/bin/env sh
# SPDX-License-Identifier: MIT
#
# ------------------------------------------------------------------------------
. /usr/local/AppCentral/cappysan-grafana/.env.install
cd ${APKG_PKG_DIR:-/nonexistent} || exit 1
. ${APKG_PKG_DIR}/env


# Configuration
# =============
# /volumeX/.@cappysan-grafana: grafana.ini, data, logs and plugins.
# grafana.ini is created from grafana.ini.dist when missing, cf: CONTROL/settings.py
/usr/local/bin/python3 ${APKG_PKG_DIR}/CONTROL/settings.py secure
/usr/local/bin/python3 ${APKG_PKG_DIR}/CONTROL/settings.py init || {
  logger "[${WHAT}] Error: could not create the configuration."
  exit 1
}


# Certbot
# =======
# Deploy hook, restarts Grafana when the certificate is renewed
/usr/local/bin/python3 ${APKG_PKG_DIR}/CONTROL/settings.py certbot-register


# Certificate
# ===========
# Copy of the default certificate of the NAS, readable by Grafana.
# Rebuilt at each start, so also by the certbot deploy hook, which restarts.
# The certificate and its chain: ssl.crt, then chain.crt (when present).
as_cert=/usr/builtin/etc/certificate
cat ${as_cert}/ssl.crt ${as_cert}/chain.crt > ${APKG_PKG_DIR}/ssl.crt 2>/dev/null
cp -f ${as_cert}/ssl.key ${APKG_PKG_DIR}/ssl.key
chmod 644 ${APKG_PKG_DIR}/ssl.crt
chmod 600 ${APKG_PKG_DIR}/ssl.key
chown ${APKG_USER}:${APKG_GROUP} ${APKG_PKG_DIR}/ssl.crt ${APKG_PKG_DIR}/ssl.key

exit 0
