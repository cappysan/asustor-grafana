#!/usr/bin/env sh
# SPDX-License-Identifier: MIT
#
# ------------------------------------------------------------------------------
. /usr/local/AppCentral/cappysan-grafana/.env.install
cd ${APKG_PKG_DIR:-/nonexistent} || exit 1
if test -f ${APKG_PKG_DIR}/env; then
  . ${APKG_PKG_DIR}/env
fi
# ------------------------------------------------------------------------------
export PID_FILE=/var/run/grafana.pid

case $1 in
  start)
    logger "[${WHAT}] Starting daemon..."
    touch "${APKG_PKG_DIR}/active"
    ./CONTROL/start-hook.sh || exit 1
    CONFIG_FILE=$(/usr/local/bin/python3 ${APKG_PKG_DIR}/CONTROL/settings.py ini-file) || exit 1
    start-stop-daemon -S -b -m -p ${PID_FILE} -c ${APKG_USER}:nogroup -x "${APKG_PKG_DIR}/bin/grafana" -- \
      server --config ${CONFIG_FILE}
    ;;

  stop)
    logger "[${WHAT}] Stopping daemon..."
    rm -f "${APKG_PKG_DIR}/active"
    if test -f ${PID_FILE}; then
      start-stop-daemon -K -p ${PID_FILE}
      rm -f ${PID_FILE}
    fi
    ;;

  restart)
    ./CONTROL/start-stop.sh stop
    ./CONTROL/start-stop.sh start
    ;;

  *)
    echo "usage: $0 {start|stop|restart}"
    exit 1
    ;;
esac

exit 0
