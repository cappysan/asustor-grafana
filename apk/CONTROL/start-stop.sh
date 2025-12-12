#!/usr/bin/env sh
#
APKG_PKG_NAME=cappysan-grafana
APKG_PKG_SHORT_NAME="${APKG_PKG_NAME#*-}"
APKG_PKG_DIR=/usr/local/AppCentral/${APKG_PKG_NAME}

cd ${APKG_PKG_DIR} || exit 1

if test -f /share/Configuration/${APKG_PKG_SHORT_NAME}/env; then
  source /share/Configuration/${APKG_PKG_SHORT_NAME}/env
fi
export HOME=/share/Configuration/${APKG_PKG_SHORT_NAME}
export PID_FILE=/var/run/${APKG_PKG_SHORT_NAME}.pid

export CONFIG_FILE=${CONFIG_FILE:-/share/Configuration/${APKG_PKG_SHORT_NAME}/grafana.ini}

case $1 in
  start)
    start-stop-daemon -S -b -m -p ${PID_FILE} -c grafana:nogroup -x "./grafana/bin/grafana" -- \
      server --config ${CONFIG_FILE} --homepath $(pwd)/grafana \
       ${CMDLINE_APPEND}
    ;;

  stop)
    if test -f ${PID_FILE}; then
      start-stop-daemon -K -p ${PID_FILE}
      rm -f ${PID_FILE}
    fi
    ;;

  restart)
    ${0} stop
    ${0} start
    ;;

  *)
    echo "usage: $0 {start|stop|restart}"
    exit 1
    ;;

esac
exit 0
