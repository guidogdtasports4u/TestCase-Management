#!/usr/bin/env bash
set -euo pipefail

VERSION="${1:-1.0.0}"
if ! [[ "$VERSION" =~ ^[0-9][A-Za-z0-9.+:~-]*$ ]]; then
    echo "FEHLER: Ungültige Paketversion '${VERSION}'." >&2
    exit 1
fi

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DIST_DIR="${ROOT_DIR}/dist"
VENDOR_CACHE="${ROOT_DIR}/packaging/vendor-cache"
STAGE_DIR="$(mktemp -d /tmp/tcm-deb-build.XXXXXX)"
trap 'rm -rf "$STAGE_DIR"' EXIT

BS_VER="5.3.3"
BSI_VER="1.11.3"

fetch_asset() {
    local url="$1"
    local dest="$2"
    if [ ! -s "$dest" ]; then
        echo "Lade herunter: ${url}"
        mkdir -p "$(dirname "$dest")"
        if ! curl -fsSL --retry 2 --connect-timeout 10 "$url" -o "$dest"; then
            rm -f "$dest"
            echo "FEHLER: Download fehlgeschlagen: ${url}" >&2
            exit 1
        fi
    fi
}

# 1) Offline-Assets einmalig cachen (Bootstrap 5.3.3 & Bootstrap Icons 1.11.3)
fetch_asset "https://cdn.jsdelivr.net/npm/bootstrap@${BS_VER}/dist/css/bootstrap.min.css" \
            "${VENDOR_CACHE}/bootstrap/bootstrap.min.css"
fetch_asset "https://cdn.jsdelivr.net/npm/bootstrap@${BS_VER}/dist/js/bootstrap.bundle.min.js" \
            "${VENDOR_CACHE}/bootstrap/bootstrap.bundle.min.js"
fetch_asset "https://cdn.jsdelivr.net/npm/bootstrap-icons@${BSI_VER}/font/bootstrap-icons.css" \
            "${VENDOR_CACHE}/bootstrap-icons/bootstrap-icons.css"
fetch_asset "https://cdn.jsdelivr.net/npm/bootstrap-icons@${BSI_VER}/font/fonts/bootstrap-icons.woff2" \
            "${VENDOR_CACHE}/bootstrap-icons/fonts/bootstrap-icons.woff2"
fetch_asset "https://cdn.jsdelivr.net/npm/bootstrap-icons@${BSI_VER}/font/fonts/bootstrap-icons.woff" \
            "${VENDOR_CACHE}/bootstrap-icons/fonts/bootstrap-icons.woff"

# 2) Paket-Gerüst in Staging-Verzeichnis kopieren
cp -a "${ROOT_DIR}/packaging/deb/." "$STAGE_DIR/"
sed -i "s|__VERSION__|${VERSION}|g" "${STAGE_DIR}/DEBIAN/control"

# 3) Backend & Frontend explizit kopieren (ohne Altlasten, Temp-Dateien oder Cache)
APP_BASE="${STAGE_DIR}/usr/share/testcase-manager"
mkdir -p "${APP_BASE}/backend" \
         "${APP_BASE}/frontend/js" \
         "${APP_BASE}/frontend/locales" \
         "${APP_BASE}/frontend/vendor"

cp -a "${ROOT_DIR}/backend/"*.py "${APP_BASE}/backend/"
cp -a "${ROOT_DIR}/frontend/index.html" "${ROOT_DIR}/frontend/help.html" "${APP_BASE}/frontend/"
cp -a "${ROOT_DIR}/frontend/js/"*.js "${APP_BASE}/frontend/js/"
cp -a "${ROOT_DIR}/frontend/locales/"*.json "${APP_BASE}/frontend/locales/"
cp -a "${VENDOR_CACHE}/." "${APP_BASE}/frontend/vendor/"

DOC_DIR="${STAGE_DIR}/usr/share/doc/testcase-manager"
mkdir -p "$DOC_DIR"
cp -a "${ROOT_DIR}/LICENSE" "${DOC_DIR}/LICENSE"

# 4) CDN-Links ausschließlich in den Staging-HTMLs auf lokale Pfade umbiegen
for html in "${APP_BASE}/frontend/index.html" "${APP_BASE}/frontend/help.html"; do
    sed -i \
        -e "s|https://cdn\.jsdelivr\.net/npm/bootstrap@${BS_VER}/dist/css/bootstrap\.min\.css|vendor/bootstrap/bootstrap.min.css|g" \
        -e "s|https://cdn\.jsdelivr\.net/npm/bootstrap-icons@${BSI_VER}/font/bootstrap-icons\.css|vendor/bootstrap-icons/bootstrap-icons.css|g" \
        -e "s|https://cdn\.jsdelivr\.net/npm/bootstrap@${BS_VER}/dist/js/bootstrap\.bundle\.min\.js|vendor/bootstrap/bootstrap.bundle.min.js|g" \
        "$html"
    if grep -q "cdn\.jsdelivr\.net" "$html"; then
        echo "FEHLER: Es verbleibt ein CDN-Link in ${html}" >&2
        exit 1
    fi
done

# 5) Dateirechte sauber setzen
find "$STAGE_DIR" -type d -exec chmod 755 {} +
find "$APP_BASE" -type f -exec chmod 644 {} +
find "$DOC_DIR" -type f -exec chmod 644 {} +
chmod 644 "${STAGE_DIR}/DEBIAN/control" \
          "${STAGE_DIR}/DEBIAN/templates" \
          "${STAGE_DIR}/usr/lib/systemd/system/testcase-manager.service"
chmod 755 "${STAGE_DIR}/DEBIAN/config" \
          "${STAGE_DIR}/DEBIAN/postinst" \
          "${STAGE_DIR}/DEBIAN/prerm" \
          "${STAGE_DIR}/DEBIAN/postrm" \
          "${STAGE_DIR}/usr/bin/testcase-manager-configure" \
          "${STAGE_DIR}/usr/lib/testcase-manager/run.sh" \
          "${STAGE_DIR}/usr/lib/testcase-manager/setup.sh"

# 6) .deb bauen
mkdir -p "$DIST_DIR"
OUT_DEB="${DIST_DIR}/testcase-manager_${VERSION}_all.deb"
rm -f "$OUT_DEB"
dpkg-deb --root-owner-group --build "$STAGE_DIR" "$OUT_DEB"

echo "Paket erstellt: ${OUT_DEB}"
ls -lh "$OUT_DEB"
