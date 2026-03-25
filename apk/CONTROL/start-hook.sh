#!/usr/bin/env sh
# SPDX-License-Identifier: MIT
#
# ------------------------------------------------------------------------------
. /usr/local/AppCentral/cappysan-grafana/.env.install
cd ${APKG_PKG_DIR:-/nonexistent} || exit 1
. ${APKG_PKG_DIR}/env


# Dependencies
# ============
export DOCKER_RELOAD=${DOCKER_RELOAD:-0}
export CERTBOT_RELOAD=${CERTBOT_RELOAD:-0}
/usr/local/AppCentral/cappysan-prometheus/CONTROL/start-stop.sh reload


# Certificate
# ===========
# Create a chain key just for grafana
# cf: start-stop.sh
cat /usr/builtin/etc/certificate/ssl.pem \
    /usr/builtin/etc/certificate/ssl.crt   > /usr/local/AppCentral/cappysan-grafana/ssl.crt
cp -f /usr/builtin/etc/certificate/ssl.key /usr/local/AppCentral/cappysan-grafana/ssl.key
chmod 600 /usr/local/AppCentral/cappysan-grafana/ssl.key
chown ${APKG_USER}:${APKG_GROUP} /usr/local/AppCentral/cappysan-grafana/ssl.key


# Signing key
# ===========
PATH=$PATH:/usr/builtin/bin/
PASSWORD=$(openssl rand -base64 14 | base64)
sed "s/XXXXXXXXXXXXXXXXXXXX/${PASSWORD}/" -i /share/Configuration/grafana/grafana.ini 

exit 0
