# Testcase Manager

Lightweight, standalone web-based UAT testcase management tool built with
FastAPI, SQLAlchemy, Vanilla JavaScript, and locally bundled Bootstrap assets
for offline operation.

<img width="3344" height="714" alt="TestCase-Management" src="https://github.com/user-attachments/assets/1e72166e-7062-40ae-92f1-c979aed7467a" />

## Features

- Master testcase catalog separated from execution cycles
- Multi-tester four-eyes workflows and live status aggregation
- Cycle closing vs. full test round archiving (reset to untested without deletion)
- Change history, CSV export, and 6-language UI + manual (`de`, `en`, `es`, `fr`, `it`, `pl`)
- SQLite (default) or local MySQL/MariaDB backend
- Automatic Python runtime selection (system packages or isolated `venv`)
- Optional Nginx reverse-proxy snippet

## Install from `.deb`

Verify the checksum first (from the release assets):

```bash
sha256sum -c SHA256SUMS
```

Interactive install (opens `debconf` selector for `sqlite` vs. `mysql`):

```bash
sudo apt install ./testcase-manager_1.0.2_all.deb
```

Non-interactive install (defaults to SQLite):

```bash
sudo DEBIAN_FRONTEND=noninteractive apt install -y ./testcase-manager_1.0.2_all.deb
```

Default URL: `http://127.0.0.1:8020/` (`testcase-manager.service`).

> **Note on MySQL/MariaDB:** `mysql` requires an already installed, running
> local MySQL or MariaDB server reachable via `unix_socket` root login. If setup
> fails during installation, it falls back to SQLite.

## Reconfigure

```bash
sudo testcase-manager-configure
```

Available flags: `--db sqlite|mysql`, `--python-mode auto|system|venv`,
`--host`, `--port`, `--enable-nginx`, `--check`, `--recheck`.

Switching between SQLite and MySQL does **not** migrate existing data.

## Configuration, Backup & Removal

- Config: `/etc/testcase-manager/config.env`
- Data (SQLite): `/var/lib/testcase-manager/testcases.db`
- Back up `config.env` and `testcases.db` regularly (or use `mysqldump` for MySQL/MariaDB).
- `sudo apt purge testcase-manager` removes configuration and runtime files while
  preserving `/var/lib/testcase-manager/testcases.db` for safety.

## Build the `.deb` Package

Requires `bash`, `curl`, `dpkg-deb`, and `python3` (internet access is needed
once to download Bootstrap `5.3.3` and Bootstrap Icons `1.11.3` into
`packaging/vendor-cache/`):

```bash
./build_deb.sh 1.0.2
```

## License & Disclaimer

Licensed under **GNU GPL-3.0-or-later** — see `LICENSE` and
`packaging/deb/usr/share/doc/testcase-manager/copyright` (which also includes
the MIT/Expat notices for Bootstrap and Bootstrap Icons).

This software is provided strictly **"AS IS"**, without warranty of any kind
or support obligations.

## AI-Assisted Development Notice

Architecture, code, scripts, and translations were developed by Guido
Nettelnstroth with assistance from Google Gemini (a generative AI model). The
application itself does not embed, execute, or call any AI model at runtime.
