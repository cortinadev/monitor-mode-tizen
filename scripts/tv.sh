#!/usr/bin/env bash
# Packages, signs, installs, runs and debugs the app on a Samsung TV in Developer Mode, using the
# `tizen` and `sdb` CLIs from Tizen Studio. Normally called through `npm run tv:<command>`.
#
#   check      Report which prerequisites are present. Changes nothing.
#   connect    Connect sdb to the TV.
#   package    Build dist/ and sign it into build/MonitorMode.wgt.
#   install    Install build/MonitorMode.wgt on the TV.
#   run        Launch the installed app.
#   debug      Launch the app with the Web Inspector and forward its port to this computer.
#   uninstall  Remove the app from the TV.
#
# Settings come from .env.local in the repository root (see .env.example). Environment variables
# with the same names take precedence over the file.
#
# UNTESTED AGAINST THE REAL SDK: Tizen Studio was not installed when this was written. Each
# `tizen`/`sdb` call follows Samsung's CLI documentation or, where noted, community usage, and is
# marked UNTESTED until it has been run against the TV.
#
# Privacy (the repository is public): the TV address is never printed; tool output shows it as
# <TV_IP>, so logs can be shared.
#
# Written for the bash 3.2 that ships with macOS: no associative arrays, mapfile or ${var,,}.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$ROOT/.env.local"
CONFIG_XML="$ROOT/app/config.xml"
WGT_NAME="MonitorMode.wgt"
WGT_PATH="$ROOT/build/$WGT_NAME"
ENV_KEYS="TV_IP TV_SDB_PORT TIZEN_CERT_PROFILE TIZEN_STUDIO_HOME"
SETUP_DOC="docs/product.md, section 6 (Preparación y despliegue)"

TIZEN=""
SDB=""
SERIAL=""
STAGE=""

# --- output -------------------------------------------------------------------

info() { printf '==> %s\n' "$*"; }
warn() { printf 'warning: %s\n' "$*" >&2; }

# Prints an error with optional hint lines and exits.
die() {
  printf 'error: %s\n' "$1" >&2
  shift
  local hint
  for hint in "$@"; do printf '  %s\n' "$hint" >&2; done
  exit 1
}

# Replaces the TV address in a stream with <TV_IP>.
mask() {
  if [ -n "${TV_IP:-}" ]; then
    local pattern
    pattern="$(printf '%s' "$TV_IP" | sed 's/[][\.*^$/]/\\&/g')"
    sed "s/$pattern/<TV_IP>/g"
  else
    cat
  fi
}

# Shows a path with the home directory as ~, to keep user names out of shared logs.
pretty_path() {
  case "$1" in
    "$HOME"/*) printf '~/%s' "${1#"$HOME"/}" ;;
    *) printf '%s' "$1" ;;
  esac
}

# --- configuration ------------------------------------------------------------

trim() {
  local s="$1"
  s="${s#"${s%%[![:space:]]*}"}"
  s="${s%"${s##*[![:space:]]}"}"
  printf '%s' "$s"
}

# Reads KEY=VALUE lines from .env.local without executing it as shell code.
load_env() {
  [ -f "$ENV_FILE" ] || return 0
  local line key value lineno=0
  local skip_re='^[[:space:]]*(#.*)?$'
  local pair_re='^[[:space:]]*(export[[:space:]]+)?([A-Za-z_][A-Za-z0-9_]*)[[:space:]]*=(.*)$'
  local dquote_re='^"(.*)"$'
  local squote_re="^'(.*)'$"
  while IFS= read -r line || [ -n "$line" ]; do
    lineno=$((lineno + 1))
    line="${line%$'\r'}"
    if [[ "$line" =~ $skip_re ]]; then continue; fi
    if ! [[ "$line" =~ $pair_re ]]; then
      warn ".env.local line $lineno ignored: expected KEY=VALUE"
      continue
    fi
    key="${BASH_REMATCH[2]}"
    value="$(trim "${BASH_REMATCH[3]}")"
    if [[ "$value" =~ $dquote_re ]] || [[ "$value" =~ $squote_re ]]; then
      value="${BASH_REMATCH[1]}"
    fi
    case " $ENV_KEYS " in
      *" $key "*) ;;
      *)
        warn ".env.local line $lineno ignored: unknown key $key"
        continue
        ;;
    esac
    if [ -z "${!key:-}" ]; then
      printf -v "$key" '%s' "$value"
      export "${key?}"
    fi
  done <"$ENV_FILE"
}

env_hint() {
  if [ -f "$ENV_FILE" ]; then
    printf 'Set it in .env.local (format documented in .env.example).'
  else
    printf 'Copy .env.example to .env.local and fill in your values.'
  fi
}

require_tv() {
  [ -n "${TV_IP:-}" ] || die "TV_IP is not set." "$(env_hint)"
  case "$TV_IP" in
    192.0.2.*) die "TV_IP still has the example value from .env.example." "Set the TV's address in .env.local." ;;
  esac
  if ! [[ "$TV_IP" =~ ^[A-Za-z0-9.-]+$ ]]; then
    die "TV_IP must be an IPv4 address or host name, without port or spaces." "Put the port in TV_SDB_PORT."
  fi
  TV_SDB_PORT="${TV_SDB_PORT:-26101}"
  if ! [[ "$TV_SDB_PORT" =~ ^[0-9]+$ ]]; then die "TV_SDB_PORT must be a number (default 26101)."; fi
  SERIAL="$TV_IP:$TV_SDB_PORT"
}

require_profile() {
  [ -n "${TIZEN_CERT_PROFILE:-}" ] || die "TIZEN_CERT_PROFILE is not set." "$(env_hint)" \
    "It is the certificate profile name from Tizen Studio's Certificate Manager."
  if [ "$TIZEN_CERT_PROFILE" = "example-profile" ]; then
    die "TIZEN_CERT_PROFILE still has the example value from .env.example."
  fi
}

# Application ID (<package>.<name>) from app/config.xml. The element is kept on one line.
app_id() {
  local line id
  line="$(grep -m1 '<tizen:application[[:space:]]' "$CONFIG_XML")" ||
    die "No <tizen:application> element in app/config.xml."
  id="$(printf '%s\n' "$line" | sed -n 's/.*[[:space:]]id="\([^"]*\)".*/\1/p')"
  if ! [[ "$id" =~ ^[0-9A-Za-z]{10}\.[0-9A-Za-z]+$ ]]; then
    die "Could not read a valid application ID from app/config.xml."
  fi
  printf '%s' "$id"
}

# --- tools --------------------------------------------------------------------

studio_home() { printf '%s' "${TIZEN_STUDIO_HOME:-$HOME/tizen-studio}"; }

# Prints the path of a Tizen Studio tool. An explicit TIZEN_STUDIO_HOME wins, then PATH, then
# the default install location. The relative paths follow Tizen Studio's standard layout
# (UNTESTED on this machine).
find_tool() {
  local name="$1" relpath="$2" candidate
  if [ -n "${TIZEN_STUDIO_HOME:-}" ] && [ -x "$TIZEN_STUDIO_HOME/$relpath" ]; then
    printf '%s' "$TIZEN_STUDIO_HOME/$relpath"
    return 0
  fi
  if candidate="$(command -v "$name" 2>/dev/null)"; then
    printf '%s' "$candidate"
    return 0
  fi
  candidate="$(studio_home)/$relpath"
  if [ -x "$candidate" ]; then
    printf '%s' "$candidate"
    return 0
  fi
  return 1
}

missing_tool() {
  local name="$1" relpath="$2"
  die "Tizen Studio CLI '$name' not found. Nothing was changed." \
    "Looked in PATH and $(pretty_path "$(studio_home)/$relpath")." \
    "Install Tizen Studio with the Web CLI, Samsung TV Extension and Samsung Certificate" \
    "Extension, or set TIZEN_STUDIO_HOME in .env.local to its install directory." \
    "Setup steps: $SETUP_DOC."
}

require_tizen() { TIZEN="$(find_tool tizen tools/ide/bin/tizen)" || missing_tool tizen tools/ide/bin/tizen; }
require_sdb() { SDB="$(find_tool sdb tools/sdb)" || missing_tool sdb tools/sdb; }

# Runs a tool with stdin closed (a password prompt fails instead of hanging), prints its output
# with the TV address masked and fails on a non-zero exit or a failure message. The output check
# exists because the Tizen CLI has been reported to exit 0 on some failures (UNTESTED here).
run_tool() {
  local output status=0
  output="$("$@" </dev/null 2>&1)" || status=$?
  [ -z "$output" ] || printf '%s\n' "$output" | mask
  [ "$status" -eq 0 ] || return "$status"
  if printf '%s\n' "$output" | grep -qiE '(^|[^a-z])(fail(ed|ure)?|error)([^a-z]|$)'; then
    return 1
  fi
}

# Temporary directory without spaces. The repository path contains spaces and it is not known
# whether every Tizen CLI version quotes its arguments; staging avoids depending on it.
make_stage() {
  local tmp="${TMPDIR:-/tmp}"
  STAGE="$(mktemp -d "${tmp%/}/monitor-mode.XXXXXX")"
  case "$STAGE" in *' '*) warn "Temporary directory contains spaces: $STAGE" ;; esac
}

cleanup() {
  if [ -n "$STAGE" ] && [ -d "$STAGE" ]; then rm -rf "$STAGE"; fi
}
trap cleanup EXIT

# --- device -------------------------------------------------------------------

connect_tv() {
  info "Connecting sdb to <TV_IP>:$TV_SDB_PORT"
  # UNTESTED: `sdb connect <ip>:<port>`. It may report a failure and still exit 0, so the result
  # is checked in `sdb devices` (columns: serial, state, name).
  "$SDB" connect "$SERIAL" </dev/null 2>&1 | mask || true
  if ! "$SDB" devices </dev/null 2>/dev/null |
    awk -v serial="$SERIAL" '$1 == serial && $2 == "device" { found = 1 } END { exit !found }'; then
    die "The TV is not connected through sdb (expected state 'device' in 'sdb devices')." \
      "Check that the TV is on and on the same network, and that Developer Mode is enabled" \
      "with this computer's IP as Host PC IP (restart the TV after changing it)." \
      "State 'unauthorized' or 'offline' usually means the TV did not accept this computer." \
      "Setup steps: $SETUP_DOC."
  fi
}

# --- commands -----------------------------------------------------------------

cmd_check() {
  local problems=0 path id

  if [ -f "$ENV_FILE" ]; then
    info ".env.local: found"
  else
    warn ".env.local: missing. Copy .env.example to .env.local."
    problems=$((problems + 1))
  fi

  case "${TV_IP:-}" in
    "") warn "TV_IP: not set"; problems=$((problems + 1)) ;;
    192.0.2.*) warn "TV_IP: still the example value"; problems=$((problems + 1)) ;;
    *) info "TV_IP: set (value hidden)" ;;
  esac
  info "TV_SDB_PORT: ${TV_SDB_PORT:-26101}"
  case "${TIZEN_CERT_PROFILE:-}" in
    "") warn "TIZEN_CERT_PROFILE: not set"; problems=$((problems + 1)) ;;
    example-profile) warn "TIZEN_CERT_PROFILE: still the example value"; problems=$((problems + 1)) ;;
    *) info "TIZEN_CERT_PROFILE: set" ;;
  esac

  if path="$(find_tool tizen tools/ide/bin/tizen)"; then
    info "tizen CLI: $(pretty_path "$path")"
    TIZEN="$path"
  else
    warn "tizen CLI: not found (PATH, $(pretty_path "$(studio_home)/tools/ide/bin/tizen"))"
    problems=$((problems + 1))
  fi
  if path="$(find_tool sdb tools/sdb)"; then
    info "sdb: $(pretty_path "$path")"
  else
    warn "sdb: not found (PATH, $(pretty_path "$(studio_home)/tools/sdb"))"
    problems=$((problems + 1))
  fi

  # UNTESTED: assumes `tizen security-profiles list` prints one profile name per line.
  if [ -n "$TIZEN" ] && [ -n "${TIZEN_CERT_PROFILE:-}" ]; then
    if "$TIZEN" security-profiles list </dev/null 2>/dev/null | grep -qF -- "$TIZEN_CERT_PROFILE"; then
      info "Certificate profile: listed by 'tizen security-profiles list'"
    else
      warn "Certificate profile: not listed by 'tizen security-profiles list'"
      problems=$((problems + 1))
    fi
  fi

  id="$(app_id)"
  info "Application ID: $id"

  if [ "$problems" -gt 0 ]; then
    die "$problems prerequisite(s) missing for the TV commands. Nothing was changed." \
      "Setup steps: $SETUP_DOC."
  fi
  info "Ready."
}

cmd_connect() {
  require_sdb
  require_tv
  connect_tv
  info "Connected."
}

cmd_package() {
  require_tizen
  require_profile
  info "Building dist/"
  (cd "$ROOT" && npm run build)

  make_stage
  cp -R "$ROOT/dist/." "$STAGE/"
  info "Signing with certificate profile '$TIZEN_CERT_PROFILE'"
  # UNTESTED: `tizen package -t wgt -s <profile> -- <dir>` (Samsung CLI page) writes the signed
  # .wgt into <dir>. It is not run through run_tool: it touches no device and may need the
  # terminal if the profile passwords are not stored.
  "$TIZEN" package -t wgt -s "$TIZEN_CERT_PROFILE" -- "$STAGE"

  # The exit code alone is not trusted: require exactly one .wgt.
  set -- "$STAGE"/*.wgt
  if [ ! -f "$1" ] || [ "$#" -ne 1 ]; then
    die "'tizen package' did not produce exactly one .wgt (see its output above)." \
      "Check the certificate profile with: tizen security-profiles list"
  fi
  mkdir -p "$ROOT/build"
  cp "$1" "$WGT_PATH"
  info "Signed package: build/$WGT_NAME"
}

cmd_install() {
  require_tizen
  require_sdb
  require_tv
  [ -f "$WGT_PATH" ] || die "build/$WGT_NAME not found." "Run first: npm run tv:package"
  connect_tv

  make_stage
  cp "$WGT_PATH" "$STAGE/$WGT_NAME"
  info "Installing build/$WGT_NAME"
  # UNTESTED: `tizen install -n <file> -s <serial> -- <dir>` (Samsung CLI page).
  run_tool "$TIZEN" install -n "$WGT_NAME" -s "$SERIAL" -- "$STAGE" ||
    die "Installation failed (see the output above)." \
      "An author certificate mismatch with an installed copy needs: npm run tv:uninstall" \
      "A distributor certificate without this TV's DUID needs a new certificate profile."
  info "Installed."
}

cmd_run() {
  local id
  require_tizen
  require_sdb
  require_tv
  id="$(app_id)"
  connect_tv
  info "Launching $id"
  # UNTESTED: `tizen run -p <app id> -s <serial>`. For TV apps -p takes the application ID, not
  # the package ID (Samsung CLI page).
  run_tool "$TIZEN" run -p "$id" -s "$SERIAL" ||
    die "Launch failed (see the output above)." "Is the app installed? npm run tv:install"
}

cmd_debug() {
  local id output port status=0
  require_sdb
  require_tv
  id="$(app_id)"
  connect_tv
  info "Launching $id in debug mode"
  # UNTESTED, community usage (not in Samsung's CLI page): `sdb shell 0 debug <app id>` starts
  # the app with the Web Inspector and prints "... port: <n>". The port changes on every launch.
  # Some firmwares need a timeout argument: `sdb shell 0 debug <app id> 300`.
  output="$("$SDB" -s "$SERIAL" shell 0 debug "$id" </dev/null 2>&1)" || status=$?
  [ -z "$output" ] || printf '%s\n' "$output" | mask
  port="$(printf '%s\n' "$output" | sed -n 's/.*port:[[:space:]]*\([0-9][0-9]*\).*/\1/p' | head -n 1)"
  if [ "$status" -ne 0 ] || [ -z "$port" ]; then
    die "The TV did not report a debug port (see the output above)." \
      "Is the app installed? npm run tv:install"
  fi
  # UNTESTED: `sdb -s <serial> forward tcp:<local> tcp:<remote>`.
  run_tool "$SDB" -s "$SERIAL" forward "tcp:$port" "tcp:$port" ||
    die "Could not forward port $port from the TV."
  info "Web Inspector forwarded to localhost:$port."
  info "Open http://localhost:$port in a Chromium browser, or add localhost:$port under"
  info "chrome://inspect > Configure. Samsung notes that recent Chrome versions may not work"
  info "with the TV inspector; an older Chromium may be needed."
}

cmd_uninstall() {
  local id
  require_tizen
  require_sdb
  require_tv
  id="$(app_id)"
  connect_tv
  info "Uninstalling $id"
  # UNTESTED: `tizen uninstall -p <app id> -s <serial>` (Samsung CLI page: -p takes the
  # application ID for TV apps).
  run_tool "$TIZEN" uninstall -p "$id" -s "$SERIAL" || die "Uninstall failed (see the output above)."
  info "Uninstalled."
}

usage() {
  printf 'Usage: %s <check|connect|package|install|run|debug|uninstall>\n' "$(basename "$0")"
  printf 'Normally run as: npm run tv:<command>. Settings: .env.local (see .env.example).\n'
}

main() {
  local command="${1:-}"
  load_env
  case "$command" in
    check) cmd_check ;;
    connect) cmd_connect ;;
    package) cmd_package ;;
    install) cmd_install ;;
    run) cmd_run ;;
    debug) cmd_debug ;;
    uninstall) cmd_uninstall ;;
    -h | --help | help) usage ;;
    *)
      usage >&2
      exit 2
      ;;
  esac
}

main "$@"
