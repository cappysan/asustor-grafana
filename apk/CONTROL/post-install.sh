#!/usr/bin/env sh
# SPDX-License-Identifier: MIT
#
# ------------------------------------------------------------------------------
# Save variables
APKG_PKG_DIR=/usr/local/AppCentral/${APKG_PKG_NAME}
APKG_PKG_SHORT_VER="${APKG_PKG_VER%-*}"
export APKG_PKG_VER APKG_PKG_SHORT_VER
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
# VERSION and BUILD of the Grafana release, cf: version
. ${APKG_PKG_DIR}/version

# The build of the processor of the NAS
case "$(uname -m)" in
  x86_64)  APKG_ARCH=amd64 ;;
  aarch64) APKG_ARCH=arm64 ;;
  armv7l)  APKG_ARCH=arm-7 ;;
  *)
    logger "[${WHAT}] Error: unsupported processor: $(uname -m)"
    exit 1
    ;;
esac
export APKG_TAR_FILE=/tmp/grafana.tar.gz
URL="https://dl.grafana.com/grafana/release/${VERSION}/grafana_${VERSION}_${BUILD}_linux_${APKG_ARCH}.tar.gz"
wget --progress none -O ${APKG_TAR_FILE} "${URL}" || exit 1

# Replace application by new application
tar --strip-components=1 -vxf ${APKG_TAR_FILE} -C "${APKG_PKG_DIR}"/ || exit 1
rm -f ${APKG_TAR_FILE}

# The configuration file distributed by Grafana, for reference
cp -f ${APKG_PKG_DIR}/conf/sample.ini ${APKG_PKG_DIR}/grafana.ini.pkg

logger "[${WHAT}] Application installed."

# ------------------------------------------------------------------------------
exit 0
