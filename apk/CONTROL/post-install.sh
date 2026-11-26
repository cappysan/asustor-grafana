#!/usr/bin/env sh
# SPDX-License-Identifier: MIT
#
# ------------------------------------------------------------------------------
# Save variables
APKG_PKG_DIR=/usr/local/AppCentral/${APKG_PKG_NAME}
APKG_PKG_SHORT_VER="${APKG_PKG_VER%-*}"
APKG_CFG_DIR=/share/Configuration/grafana
export APKG_CFG_DIR APKG_PKG_VER APKG_PKG_SHORT_VER
env | grep APKG | grep -v APKG_PKG_STATUS \
  | grep -v " " | sort > ${APKG_PKG_DIR}/.env.install
# ------------------------------------------------------------------------------

cd ${APKG_PKG_DIR:-/nonexistent} || exit 1
if test -f ${APKG_PKG_DIR}/env; then
  . ${APKG_PKG_DIR}/env
fi

# Permissions
# ===========
# Ensure permissions are limited to root user for the application folder.
chown -R root:root ${APKG_PKG_DIR}


# Download
# ========
# The build number is part of the download URL, cf:
#   https://grafana.com/grafana/download/<version>?platform=linux&edition=oss
GRAFANA_BUILD=42849527790
export APKG_TAR_FILE=/tmp/grafana.tar.xz
URL="https://dl.grafana.com/grafana/release/${APKG_PKG_SHORT_VER}/grafana_${APKG_PKG_SHORT_VER}_${GRAFANA_BUILD}_linux_amd64.tar.gz"
wget --progress none -O ${APKG_TAR_FILE} "${URL}" || exit 1

# Replace application by new application
tar --strip-components=1 -vxf ${APKG_TAR_FILE} -C "${APKG_PKG_DIR}"/ || exit 1
rm -f ${APKG_TAR_FILE}


# Configuration folder
# ====================
mkdir -p ${APKG_CFG_DIR}
chown -R ${APKG_USER}:${APKG_GROUP} ${APKG_CFG_DIR}
chmod 750 ${APKG_CFG_DIR}


# Configuration
# =============
# Don't override files that could have been user modified.
rsync -a --inplace --ignore-existing ${APKG_PKG_DIR}/conf.dist/ ${APKG_CFG_DIR}
chown -R ${APKG_USER}:${APKG_GROUP} ${APKG_CFG_DIR}

logger "[${WHAT}] Application installed."

# ------------------------------------------------------------------------------
exit 0
