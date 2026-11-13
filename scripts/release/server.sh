#!/usr/bin/env bash
# Server side of a Raptor release. Runs as "deployer" on the Raptor droplet (its own droplet,
# not the one the backend runs on); release.mjs uploads it to ~/deploy/raptor.sh. See README.md.
#
#   raptor.sh deploy   <id>    install ~/deploy/incoming/raptor-<id>.tgz and go live
#   raptor.sh install  <id>    unpack + Python environment only (nothing goes live)
#   raptor.sh rollback         put the previous release back
#   raptor.sh status
#   raptor.sh logs
#
# Layout: ~/raptor/releases/<id>   the engine's Python files + dist/ (the map test page)
#         ~/raptor/current -> releases/<id>   what systemd's "raptor" service runs
#         ~/raptor/shared/.env                production settings, never shipped by a release
#         ~/raptor/shared/frontend.env        VITE_* values the map page is built with
#         ~/raptor/shared/venvs/<hash>        one Python environment per (.python-version,
#                                             requirements.lock); releases link to theirs
# The service listens on 127.0.0.1:5004 behind nginx (raptor.az3tech.com). A release that
# fails its health check is rolled back at once.
set -euo pipefail

DEPLOY="$HOME/deploy"
BASE="$HOME/raptor"
KEEP=5
PORT=5004
export PATH="$HOME/.local/bin:$PATH"   # uv

cmd="${1:-}"

say() { printf '%s\n' "$*"; }
die() { printf '!! %s\n' "$*" >&2; exit 1; }

current_id() { local l; l="$(readlink "$BASE/current" 2>/dev/null || true)"; [ -n "$l" ] && basename "$l" || true; }

point_to() {
    ln -sfn "releases/$1" "$BASE/current.new"
    mv -Tf "$BASE/current.new" "$BASE/current"
}

reload() {
    sudo /usr/bin/systemctl restart raptor
    say "   raptor service restarted"
}

# Startup loads every agency from Postgres, which takes a minute or two on this droplet.
healthy() {
    local i body
    for i in $(seq 1 100); do
        body="$(curl -s --max-time 5 "http://127.0.0.1:$PORT/health" || true)"
        case "$body" in *'"data_loaded":true'*) say "   raptor: $body (after ~$((i * 3))s)"; return 0;; esac
        sleep 3
    done
    return 1
}

# Python environments are keyed by the Python version and the lock file, so a release that
# changes neither reuses the previous one and installs nothing.
python_env() {
    local dir="$1" key env py
    key="$(cat "$dir/.python-version" "$dir/requirements.lock" | sha256sum | cut -c1-16)"
    env="$BASE/shared/venvs/$key"
    py="$(tr -d ' \r\n' < "$dir/.python-version")"
    say "== Python $py"
    if [ -x "$env/bin/python" ]; then
        say "   lock unchanged: using environment $key"
    else
        command -v uv >/dev/null || die "uv is not installed for $(whoami)"
        rm -rf "$env"
        if ! { uv venv -q --python "$py" "$env" && VIRTUAL_ENV="$env" uv pip install -q -r "$dir/requirements.lock"; }; then
            rm -rf "$env"; die "could not build the Python environment"
        fi
        say "   new environment $key ($("$env/bin/python" --version))"
    fi
    ln -sfn "$env" "$dir/venv"
}

install_release() {
    local id="$1" dir="$BASE/releases/$1" tgz="$DEPLOY/incoming/raptor-$1.tgz"
    [ -f "$tgz" ] || die "$tgz not found"
    [ -e "$dir" ] && die "release raptor $id already exists"
    mkdir -p "$dir"
    tar -xzf "$tgz" -C "$dir"
    rm -f "$tgz"
    python_env "$dir"
    chmod 600 "$BASE/shared/.env" "$BASE/shared/frontend.env" 2>/dev/null || true
    ln -sfn "$BASE/shared/.env" "$dir/.env"
}

prune() {
    local cur keep_ids r used v
    cur="$(current_id)"
    keep_ids="$(ls -1t "$BASE/releases" | head -n "$KEEP")"
    for r in $(ls -1 "$BASE/releases"); do
        if [ "$r" != "$cur" ] && ! grep -qx "$r" <<<"$keep_ids"; then
            rm -rf "${BASE:?}/releases/$r"; say "   removed old release $r"
        fi
    done
    # Environments no remaining release links to.
    used="$(for r in "$BASE"/releases/*; do readlink "$r/venv" 2>/dev/null || true; done)"
    for v in "$BASE"/shared/venvs/*; do
        [ -d "$v" ] || continue
        grep -qx "$v" <<<"$used" || { rm -rf "$v"; say "   removed unused environment $(basename "$v")"; }
    done
}

case "$cmd" in
  install)
    install_release "${2:?release id}"
    say "Installed raptor $2 (not live)."
    ;;

  deploy)
    id="${2:?release id}"
    say "== Install raptor $id"
    install_release "$id"
    prev="$(current_id)"
    say "== Go live: raptor ${prev:-none} -> $id"
    point_to "$id"
    reload
    if ! healthy; then
        say "!! raptor $id failed its health check"
        journalctl -u raptor -n 40 --no-pager || true
        if [ -n "$prev" ]; then
            point_to "$prev"; reload
            healthy && say "   rolled back to $prev" || say "!! $prev is not healthy either"
        fi
        exit 1
    fi
    prune
    say "== raptor $id is live"
    ;;

  rollback)
    cur="$(current_id)"
    prev="$(ls -1t "$BASE/releases" | grep -vx "$cur" | head -n 1 || true)"
    [ -n "$prev" ] || die "no earlier raptor release to roll back to"
    say "== Roll back raptor $cur -> $prev"
    point_to "$prev"
    reload
    healthy || die "$prev is not healthy"
    touch "$BASE/releases/$prev"
    say "== raptor $prev is live"
    ;;

  status)
    cur="$(current_id)"
    say "raptor: live ${cur:-none}   releases: $(ls -1t "$BASE/releases" 2>/dev/null | tr '\n' ' ')"
    [ -n "$cur" ] && [ -f "$BASE/releases/$cur/RELEASE.json" ] \
        && grep -E '"(commit|builtAt|builtBy)"' "$BASE/releases/$cur/RELEASE.json" | tr -d ' ,' | sed 's/^/   /'
    say "   service: $(systemctl is-active raptor), health: $(curl -s --max-time 5 "http://127.0.0.1:$PORT/health" || echo unreachable)"
    say "   python environments: $(ls -1 "$BASE/shared/venvs" 2>/dev/null | tr '\n' ' ')"
    ;;

  logs)
    journalctl -u raptor -n 60 --no-pager
    ;;

  *) die "usage: raptor.sh deploy|install|rollback|status|logs ..." ;;
esac
