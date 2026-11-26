#!/usr/bin/env sh
# SPDX-License-Identifier: MIT
#
# ------------------------------------------------------------------------------
. /usr/local/AppCentral/cappysan-grafana/.env.install
cd ${APKG_PKG_DIR:-/nonexistent} || exit 1
if test -f ${APKG_PKG_DIR}/env; then
  . ${APKG_PKG_DIR}/env
fi

export PID_FILE=/var/run/grafana.pid
if test -f ${HOME}/env; then
  source ${HOME}/env
fi

export CONFIG_FILE=${CONFIG_FILE:-/share/Configuration/grafana/grafana.ini}

case $1 in
  start)
    logger "[${WHAT}] Starting daemon..."
    touch "${APKG_PKG_DIR}/active"
    ./CONTROL/start-hook.sh
    start-stop-daemon -S -b -m -p ${PID_FILE} -c ${APKG_USER}:nogroup -x "${APKG_PKG_DIR}/bin/grafana" -- \
      server --config ${CONFIG_FILE} \
       ${CMDLINE_APPEND}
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

  reload)
    # Grafana reads its certificate at startup, so restart it to apply a
    # renewed certificate (start-hook.sh refreshes the certificate files).
    if test -f "${APKG_PKG_DIR}/active"; then
      logger "[${WHAT}] Reloading daemon..."
      ./CONTROL/start-stop.sh restart
    fi
    ;;

  *)
    echo "usage: $0 {start|stop|restart|reload}"
    exit 1
    ;;
esac

exit 0
