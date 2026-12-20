#!/usr/bin/env bash
set -euo pipefail

APP_USER="testcase-manager"
APP_GROUP="testcase-manager"
BACKEND_DIR="/usr/share/testcase-manager/backend"
DATA_DIR="/var/lib/testcase-manager"
VENV_DIR="${DATA_DIR}/venv"
CONF_DIR="/etc/testcase-manager"
CONF_FILE="${CONF_DIR}/config.env"
RUNTIME_FILE="${DATA_DIR}/runtime.env"

IS_POSTINST=0
DO_ENABLE_NGINX=0
DO_CHECK_ONLY=0
DO_RECHECK=0
ARG_DB_MODE=""
ARG_PY_MODE=""
ARG_HOST=""
ARG_PORT=""

usage() {
    cat << 'USAGE'
Aufruf: testcase-manager-configure [Optionen]

  --db sqlite|mysql         Datenbank-Backend wählen (Standard: sqlite)
  --python-mode auto|system|venv
                            Python-Umgebung (auto prüft Systempakete, Fallback venv)
  --host HOST               Bind-Adresse (Standard: 127.0.0.1)
  --port PORT               HTTP-Port (Standard: 8020)
  --enable-nginx            Nginx-Snippet nach /etc/nginx/snippets/ kopieren
  --recheck                 Abhängigkeiten neu prüfen & Dienst neu starten
  --check                   Nur Abhängigkeits- & Statusprüfung ausgeben
  -h, --help                Diese Hilfe anzeigen
USAGE
}

while [ $# -gt 0 ]; do
    case "$1" in
        --postinst) IS_POSTINST=1 ;;
        --db) ARG_DB_MODE="${2:-}"; shift ;;
        --python-mode) ARG_PY_MODE="${2:-}"; shift ;;
        --host) ARG_HOST="${2:-}"; shift ;;
        --port) ARG_PORT="${2:-}"; shift ;;
        --enable-nginx) DO_ENABLE_NGINX=1 ;;
        --recheck) DO_RECHECK=1 ;;
        --check) DO_CHECK_ONLY=1 ;;
        -h|--help) usage; exit 0 ;;
        *) echo "Unbekannte Option: $1" >&2; usage; exit 1 ;;
    esac
    shift
done

check_py_deps() {
    local py_bin="$1"
    local need_mysql="$2"
    [ -x "$py_bin" ] || return 1
    "$py_bin" - "$need_mysql" <<'PY' >/dev/null 2>&1
import re
import sys

need_mysql = sys.argv[1] == "1"

def major(mod):
    v = str(getattr(mod, "__version__", "0"))
    m = re.match(r"(\d+)", v)
    return int(m.group(1)) if m else 0

import fastapi
import uvicorn
import sqlalchemy
import pydantic

if major(sqlalchemy) < 2 or major(pydantic) < 2:
    sys.exit(1)
if need_mysql:
    import pymysql
PY
}

print_py_status() {
    local py_bin="$1"
    local need_mysql="$2"
    "$py_bin" - "$need_mysql" <<'PY'
import re
import sys

need_mysql = sys.argv[1] == "1"
pkgs = ["fastapi", "uvicorn", "sqlalchemy", "pydantic"] + (["pymysql"] if need_mysql else [])
ok_all = True
for name in pkgs:
    try:
        mod = __import__(name)
        ver = str(getattr(mod, "__version__", "unbekannt"))
        m = re.match(r"(\d+)", ver)
        maj = int(m.group(1)) if m else 0
        if name in ("sqlalchemy", "pydantic") and maj < 2:
            print(f"  [ZU ALT] {name} ({ver}, benötigt >= 2.0)")
            ok_all = False
        else:
            print(f"  [OK]     {name} ({ver})")
    except Exception:
        print(f"  [FEHLT]  {name}")
        ok_all = False
sys.exit(0 if ok_all else 1)
PY
}

ensure_dirs_and_user() {
    if ! id "$APP_USER" >/dev/null 2>&1; then
        if command -v adduser >/dev/null 2>&1; then
            adduser --system --group --home "$DATA_DIR" --no-create-home --shell /usr/sbin/nologin "$APP_USER" >/dev/null
        else
            groupadd --system "$APP_GROUP" 2>/dev/null || true
            useradd --system --gid "$APP_GROUP" --home-dir "$DATA_DIR" --no-create-home --shell /usr/sbin/nologin "$APP_USER"
        fi
    fi
    mkdir -p "$CONF_DIR" "$DATA_DIR/locales"
    chown "$APP_USER:$APP_GROUP" "$DATA_DIR" "$DATA_DIR/locales"
    chmod 750 "$DATA_DIR" "$DATA_DIR/locales"
}

write_config_env() {
    local host="$1"
    local port="$2"
    local py_mode="$3"
    local db_mode="$4"
    local db_url="$5"
    cat <<ENVEOF > "$CONF_FILE"
TC_HOST=${host}
TC_PORT=${port}
TC_PYTHON_MODE=${py_mode}
TC_DB_MODE=${db_mode}
TESTCASES_DB_URL=${db_url}
TESTCASES_DATA_DIR=${DATA_DIR}
TESTCASES_LOCALES_DIR=${DATA_DIR}/locales
TESTCASES_FRONTEND_DIR=/usr/share/testcase-manager/frontend
TESTCASES_ROOT_PATH=
ENVEOF
    chown "root:${APP_GROUP}" "$CONF_FILE"
    chmod 640 "$CONF_FILE"
}

read_existing_config() {
    TC_HOST="127.0.0.1"
    TC_PORT="8020"
    TC_PYTHON_MODE="auto"
    TC_DB_MODE="sqlite"
    TESTCASES_DB_URL="sqlite:////var/lib/testcase-manager/testcases.db"
    if [ -f "$CONF_FILE" ]; then
        set -a
        # shellcheck disable=SC1090
        . "$CONF_FILE"
        set +a
    fi
}

setup_mysql_db() {
    local db_cli=""
    if command -v mysql >/dev/null 2>&1; then
        db_cli="mysql"
    elif command -v mariadb >/dev/null 2>&1; then
        db_cli="mariadb"
    else
        echo "FEHLER: Weder 'mysql' noch 'mariadb' gefunden. Bitte zuerst MySQL/MariaDB installieren." >&2
        return 1
    fi

    if command -v systemctl >/dev/null 2>&1; then
        if ! systemctl is-active --quiet mysql && ! systemctl is-active --quiet mariadb; then
            echo "HINWEIS: MySQL/MariaDB läuft aktuell nicht. Bitte starten (z. B. sudo systemctl start mysql oder mariadb)." >&2
            return 1
        fi
    fi

    local db_name="testcase_manager_db"
    local db_user="tcm_user"
    local db_pass
    db_pass="$(openssl rand -hex 12)"

    "$db_cli" -u root <<SQL
CREATE DATABASE IF NOT EXISTS \`${db_name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '${db_user}'@'localhost' IDENTIFIED BY '${db_pass}';
ALTER USER '${db_user}'@'localhost' IDENTIFIED BY '${db_pass}';
GRANT ALL PRIVILEGES ON \`${db_name}\`.* TO '${db_user}'@'localhost';
FLUSH PRIVILEGES;
SQL

    RESOLVED_DB_URL="mysql+pymysql://${db_user}:${db_pass}@localhost/${db_name}?charset=utf8mb4"
    echo "MySQL/MariaDB-Datenbank '${db_name}' und Benutzer '${db_user}' eingerichtet."
}

setup_python_runtime() {
    local py_mode="$1"
    local need_mysql="$2"
    local selected_py=""

    if [ "$py_mode" = "system" ] || [ "$py_mode" = "auto" ]; then
        if check_py_deps "/usr/bin/python3" "$need_mysql"; then
            selected_py="/usr/bin/python3"
            echo "Python-Laufzeit: System-Pakete (/usr/bin/python3) erfüllen alle Abhängigkeiten."
        elif [ "$py_mode" = "system" ]; then
            echo "FEHLER: System-Python erfüllt nicht alle Abhängigkeiten:" >&2
            print_py_status "/usr/bin/python3" "$need_mysql" || true
            return 1
        fi
    fi

    if [ -z "$selected_py" ]; then
        if check_py_deps "${VENV_DIR}/bin/python" "$need_mysql"; then
            selected_py="${VENV_DIR}/bin/python"
            echo "Python-Laufzeit: vorhandenes venv (${VENV_DIR}) wird weiterverwendet."
        else
            echo "System-Pakete unvollständig oder venv angefordert -> richte ${VENV_DIR} ein..."
            if [ ! -x "${VENV_DIR}/bin/pip" ]; then
                if ! /usr/bin/python3 -m venv "$VENV_DIR"; then
                    echo "WARNUNG: Konnte venv nicht erstellen. Prüfe python3-venv." >&2
                    return 1
                fi
            fi
            local pip_pkgs=("fastapi>=0.110,<1" "uvicorn>=0.27,<1" "sqlalchemy>=2.0,<3" "pydantic>=2.0,<3")
            if [ "$need_mysql" = "1" ]; then
                pip_pkgs+=("pymysql>=1.1,<2")
            fi
            if ! "${VENV_DIR}/bin/pip" install --quiet --upgrade "${pip_pkgs[@]}"; then
                echo "WARNUNG: pip-Installation fehlgeschlagen (evtl. offline)." >&2
                echo "         Sobald Internet vorhanden ist: sudo testcase-manager-configure --recheck" >&2
                return 1
            fi
            chown -R "$APP_USER:$APP_GROUP" "$VENV_DIR"
            selected_py="${VENV_DIR}/bin/python"
        fi
    fi

    printf 'TC_PYTHON_BIN=%s\n' "$selected_py" > "$RUNTIME_FILE"
    chown "root:${APP_GROUP}" "$RUNTIME_FILE"
    chmod 644 "$RUNTIME_FILE"
    SELECTED_PY="$selected_py"
}

init_db_schema() {
    local py_bin="$1"
    local db_url="$2"
    su -s /bin/sh "$APP_USER" -c "TESTCASES_DB_URL='${db_url}' TESTCASES_DATA_DIR='${DATA_DIR}' '${py_bin}' -c \"import sys; sys.path.insert(0, '${BACKEND_DIR}'); from database import Base, engine; import models; Base.metadata.create_all(bind=engine)\""
    echo "Datenbank-Schema geprüft/angelegt."
}

read_existing_config

if [ "$DO_CHECK_ONLY" -eq 1 ]; then
    need_mysql=0
    [ "$TC_DB_MODE" = "mysql" ] && need_mysql=1
    echo "Konfiguration: DB=${TC_DB_MODE} | Host=${TC_HOST}:${TC_PORT} | Python-Modus=${TC_PYTHON_MODE}"
    echo "Prüfe /usr/bin/python3:"
    print_py_status "/usr/bin/python3" "$need_mysql" || true
    if [ -x "${VENV_DIR}/bin/python" ]; then
        echo "Prüfe ${VENV_DIR}/bin/python:"
        print_py_status "${VENV_DIR}/bin/python" "$need_mysql" || true
    fi
    exit 0
fi

# Interaktives Menü nur bei direktem Aufruf ohne Parameter im Terminal
if [ "$IS_POSTINST" -eq 0 ] && [ "$DO_RECHECK" -eq 0 ] && [ "$DO_ENABLE_NGINX" -eq 0 ] \
   && [ -z "$ARG_DB_MODE" ] && [ -z "$ARG_PY_MODE" ] && [ -z "$ARG_HOST" ] && [ -z "$ARG_PORT" ] \
   && [ -t 0 ]; then
    echo "=== Testcase Manager Konfiguration ==="
    read -r -p "Datenbank [sqlite/mysql] (aktuell: ${TC_DB_MODE}): " in_db
    ARG_DB_MODE="${in_db:-$TC_DB_MODE}"
    read -r -p "Python-Modus [auto/system/venv] (aktuell: ${TC_PYTHON_MODE}): " in_py
    ARG_PY_MODE="${in_py:-$TC_PYTHON_MODE}"
    read -r -p "Host (aktuell: ${TC_HOST}): " in_host
    ARG_HOST="${in_host:-$TC_HOST}"
    read -r -p "Port (aktuell: ${TC_PORT}): " in_port
    ARG_PORT="${in_port:-$TC_PORT}"
fi

FINAL_HOST="${ARG_HOST:-$TC_HOST}"
FINAL_PORT="${ARG_PORT:-$TC_PORT}"
FINAL_PY_MODE="${ARG_PY_MODE:-$TC_PYTHON_MODE}"
FINAL_DB_MODE="${ARG_DB_MODE:-$TC_DB_MODE}"
RESOLVED_DB_URL="$TESTCASES_DB_URL"

if [ "$IS_POSTINST" -eq 1 ] && [ ! -f "$CONF_FILE" ]; then
    FINAL_DB_MODE="${TC_DB_MODE_OVERRIDE:-sqlite}"
fi

case "$FINAL_DB_MODE" in
    sqlite|mysql) ;;
    *) echo "FEHLER: Ungültiger DB-Modus '${FINAL_DB_MODE}' (erlaubt: sqlite, mysql)." >&2; exit 1 ;;
esac
case "$FINAL_PY_MODE" in
    auto|system|venv) ;;
    *) echo "FEHLER: Ungültiger Python-Modus '${FINAL_PY_MODE}' (erlaubt: auto, system, venv)." >&2; exit 1 ;;
esac
if ! [[ "$FINAL_PORT" =~ ^[0-9]+$ ]] || [ "$FINAL_PORT" -lt 1 ] || [ "$FINAL_PORT" -gt 65535 ]; then
    echo "FEHLER: Ungültiger Port '${FINAL_PORT}' (1–65535)." >&2
    exit 1
fi

ensure_dirs_and_user

if [ "$IS_POSTINST" -eq 1 ] && [ ! -f "$CONF_FILE" ]; then
    if [ "$FINAL_DB_MODE" = "mysql" ]; then
        if ! setup_mysql_db; then
            echo "WARNUNG: MySQL-Einrichtung nicht möglich – falle auf SQLite zurück." >&2
            FINAL_DB_MODE="sqlite"
            RESOLVED_DB_URL="sqlite:////var/lib/testcase-manager/testcases.db"
        fi
    else
        RESOLVED_DB_URL="sqlite:////var/lib/testcase-manager/testcases.db"
    fi
    write_config_env "$FINAL_HOST" "$FINAL_PORT" "$FINAL_PY_MODE" "$FINAL_DB_MODE" "$RESOLVED_DB_URL"
elif [ "$IS_POSTINST" -eq 0 ] && { [ -n "$ARG_DB_MODE" ] || [ -n "$ARG_PY_MODE" ] || [ -n "$ARG_HOST" ] || [ -n "$ARG_PORT" ]; }; then
    if [ "$FINAL_DB_MODE" = "mysql" ] && { [ "$TC_DB_MODE" != "mysql" ] || [[ "$RESOLVED_DB_URL" != mysql* ]]; }; then
        setup_mysql_db
    elif [ "$FINAL_DB_MODE" = "sqlite" ]; then
        RESOLVED_DB_URL="sqlite:////var/lib/testcase-manager/testcases.db"
    fi
    write_config_env "$FINAL_HOST" "$FINAL_PORT" "$FINAL_PY_MODE" "$FINAL_DB_MODE" "$RESOLVED_DB_URL"
fi

NEED_MYSQL=0
[ "$FINAL_DB_MODE" = "mysql" ] && NEED_MYSQL=1

SELECTED_PY=""
if setup_python_runtime "$FINAL_PY_MODE" "$NEED_MYSQL"; then
    init_db_schema "$SELECTED_PY" "$RESOLVED_DB_URL"
    if [ "$DO_ENABLE_NGINX" -eq 1 ] && [ -d /etc/nginx/snippets ]; then
        cp /usr/share/testcase-manager/nginx/testcase-manager.conf /etc/nginx/snippets/testcase-manager.conf
        sed -i "s|127\.0\.0\.1:8020|${FINAL_HOST}:${FINAL_PORT}|g" /etc/nginx/snippets/testcase-manager.conf
        echo "Nginx-Snippet abgelegt unter /etc/nginx/snippets/testcase-manager.conf"
        echo "Bitte im gewünschten server { ... }-Block ergänzen: include snippets/testcase-manager.conf;"
        echo "Danach prüfen mit: sudo nginx -t && sudo systemctl reload nginx"
    fi
    if [ -d /run/systemd/system ] && command -v systemctl >/dev/null 2>&1; then
        systemctl daemon-reload
        systemctl enable testcase-manager.service >/dev/null 2>&1 || true
        systemctl restart testcase-manager.service || true
        echo "Dienst aktiv: http://${FINAL_HOST}:${FINAL_PORT}/"
    fi
else
    echo "Installation abgeschlossen, Dienst jedoch noch nicht gestartet."
    echo "Nach Beheben der Abhängigkeiten ausführen: sudo testcase-manager-configure --recheck"
fi
