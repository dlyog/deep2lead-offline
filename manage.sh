#!/usr/bin/env bash
#
# Deep2Lead Offline Discovery Arena — run it, stop it, look at it.
#
#   ./manage.sh start            serve the files directly (needs python3)
#   ./manage.sh start --container   run it in a container instead
#   ./manage.sh stop | restart | status | log   [--container]
#
# Both modes serve the same bundle on the same port, so the only thing
# --container changes is what is doing the serving.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${D2L_PORT:-8778}"
IMAGE="${D2L_IMAGE:-ghcr.io/dlyog/deep2lead-offline:latest}"
NAME="${D2L_NAME:-deep2lead-offline}"
RUNDIR="$HERE/.run"
PIDFILE="$RUNDIR/server.pid"
LOGFILE="$RUNDIR/server.log"

USE_CONTAINER=0
FOLLOW=0
ACTION=""

for arg in "$@"; do
  case "$arg" in
    --container) USE_CONTAINER=1 ;;
    -f|--follow) FOLLOW=1 ;;
    --port=*)    PORT="${arg#*=}" ;;
    -h|--help)   ACTION="help" ;;
    start|stop|restart|status|log|logs|build) [ -z "$ACTION" ] && ACTION="$arg" ;;
    *) echo "unknown argument: $arg" >&2; exit 2 ;;
  esac
done
[ "$ACTION" = "logs" ] && ACTION="log"

c_red=$'\033[31m'; c_grn=$'\033[32m'; c_yel=$'\033[33m'; c_dim=$'\033[2m'; c_off=$'\033[0m'
say()  { printf '%s\n' "$*"; }
ok()   { printf '%s✓%s %s\n' "$c_grn" "$c_off" "$*"; }
warn() { printf '%s!%s %s\n' "$c_yel" "$c_off" "$*"; }
die()  { printf '%s✗%s %s\n' "$c_red" "$c_off" "$*" >&2; exit 1; }

usage() {
  cat <<EOF
Deep2Lead Offline Discovery Arena

  ./manage.sh start   [--container] [--port=N]   start it
  ./manage.sh stop    [--container]              stop it
  ./manage.sh restart [--container] [--port=N]   stop then start
  ./manage.sh status  [--container]              is it up, and on what
  ./manage.sh log     [--container] [-f]         show output (-f follows)
  ./manage.sh build                              build the container image locally

Without --container the files are served by python3 directly -- nothing to
install. With --container the same bundle runs under Docker or Podman, which
is the portable option if python3 is awkward on your machine.

  port   $PORT        (D2L_PORT, or --port=N)
  image  $IMAGE   (D2L_IMAGE)
EOF
}

# ------------------------------------------------------------- container ---
runtime() {
  if command -v docker >/dev/null 2>&1; then echo docker
  elif command -v podman >/dev/null 2>&1; then echo podman
  else echo ""; fi
}

RUNTIME=""
need_runtime() {
  # Sets $RUNTIME in the *current* shell. Do not wrap this in $( ): die would
  # then exit only the subshell and the caller would run with an empty name.
  RUNTIME="$(runtime)"
  [ -n "$RUNTIME" ] || die "no container runtime found. Install Docker Desktop (https://docs.docker.com/get-docker/) or Podman, or drop --container to serve the files directly."
  "$RUNTIME" info >/dev/null 2>&1 || die "$RUNTIME is installed but not running. Start Docker Desktop (or 'podman machine start') and try again."
}

container_running() {
  local r="$1"
  [ -n "$("$r" ps  --filter "name=^${NAME}$" --format '{{.ID}}' 2>/dev/null)" ]
}
container_exists() {
  local r="$1"
  [ -n "$("$r" ps -a --filter "name=^${NAME}$" --format '{{.ID}}' 2>/dev/null)" ]
}

image_present() {
  local r="$1"
  "$r" image inspect "$IMAGE" >/dev/null 2>&1
}

do_build() {
  need_runtime; local r="$RUNTIME"
  say "building $IMAGE from $HERE ..."
  "$r" build -t "$IMAGE" "$HERE" || die "build failed"
  ok "built $IMAGE"
}

start_container() {
  need_runtime; local r="$RUNTIME"
  if container_running "$r"; then
    warn "already running as container '$NAME'"; status_container; return 0
  fi
  container_exists "$r" && "$r" rm -f "$NAME" >/dev/null 2>&1

  if ! image_present "$r"; then
    say "image not present locally, trying to pull $IMAGE ..."
    if ! "$r" pull "$IMAGE" >/dev/null 2>&1; then
      warn "could not pull (offline, or the image is not published yet) -- building locally"
      "$r" build -t "$IMAGE" "$HERE" || die "build failed"
    fi
  fi

  "$r" run -d --name "$NAME" -p "${PORT}:80" --restart unless-stopped "$IMAGE" >/dev/null \
    || die "could not start the container (is port $PORT already in use?)"
  sleep 1
  container_running "$r" || { "$r" logs "$NAME" 2>&1 | tail -20; die "container exited immediately"; }
  ok "running in $r as '$NAME'"
  say "   open http://localhost:${PORT}"
}

stop_container() {
  need_runtime; local r="$RUNTIME"
  if container_exists "$r"; then
    "$r" rm -f "$NAME" >/dev/null 2>&1 && ok "stopped and removed container '$NAME'"
  else
    warn "no container named '$NAME'"
  fi
}

status_container() {
  local r; r="$(runtime)"
  [ -n "$r" ] || { warn "no container runtime installed"; return 1; }
  if ! "$r" info >/dev/null 2>&1; then
    warn "$r is installed but not running -- start Docker Desktop to check"
    return 1
  fi
  if container_running "$r"; then
    ok "container '$NAME' is running"
    "$r" ps --filter "name=^${NAME}$" --format '   image   {{.Image}}
   ports   {{.Ports}}
   uptime  {{.Status}}'
    # Read the port off the running container, not $PORT: status is often run
    # without the --port the container was started with.
    local live; live="$("$r" port "$NAME" 80/tcp 2>/dev/null | head -1 | sed 's/.*://')"
    say "   open http://localhost:${live:-$PORT}"
  else
    warn "container '$NAME' is not running"
    return 1
  fi
}

log_container() {
  need_runtime; local r="$RUNTIME"
  container_exists "$r" || die "no container named '$NAME' -- start it first"
  if [ "$FOLLOW" = "1" ]; then "$r" logs -f "$NAME"; else "$r" logs --tail 50 "$NAME"; fi
}

# ---------------------------------------------------------------- native ---
python_bin() {
  command -v python3 >/dev/null 2>&1 && { echo python3; return; }
  command -v python  >/dev/null 2>&1 && { echo python;  return; }
  echo ""
}

native_pid() {
  [ -f "$PIDFILE" ] || return 1
  local pid; pid="$(cat "$PIDFILE" 2>/dev/null)"
  [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null && { echo "$pid"; return 0; }
  rm -f "$PIDFILE"; return 1
}

start_native() {
  if pid="$(native_pid)"; then
    warn "already running (pid $pid)"; status_native; return 0
  fi
  local py; py="$(python_bin)"
  [ -n "$py" ] || die "python3 not found. Install Python 3, or use --container."

  # Fail loudly here rather than leaving a dead pidfile behind.
  if command -v lsof >/dev/null 2>&1 && lsof -nP -i ":$PORT" >/dev/null 2>&1; then
    die "port $PORT is already in use. Stop whatever holds it, or pass --port=NNNN."
  fi

  mkdir -p "$RUNDIR"
  nohup "$py" -m http.server "$PORT" --directory "$HERE" >"$LOGFILE" 2>&1 &
  echo $! > "$PIDFILE"
  sleep 1
  if ! native_pid >/dev/null; then
    tail -20 "$LOGFILE" 2>/dev/null; die "server exited immediately -- see $LOGFILE"
  fi
  ok "serving $HERE with $py (pid $(cat "$PIDFILE"))"
  say "   open http://localhost:${PORT}"
}

stop_native() {
  if pid="$(native_pid)"; then
    kill "$pid" 2>/dev/null
    for _ in 1 2 3 4 5; do kill -0 "$pid" 2>/dev/null || break; sleep 0.3; done
    kill -0 "$pid" 2>/dev/null && kill -9 "$pid" 2>/dev/null
    rm -f "$PIDFILE"; ok "stopped (pid $pid)"
  else
    warn "not running"
  fi
}

status_native() {
  if pid="$(native_pid)"; then
    ok "running (pid $pid) on port $PORT"
    say "   serving http://localhost:${PORT}"
    say "   log     $LOGFILE"
  else
    warn "not running"
    return 1
  fi
}

log_native() {
  [ -f "$LOGFILE" ] || die "no log yet at $LOGFILE -- start it first"
  if [ "$FOLLOW" = "1" ]; then tail -f "$LOGFILE"; else tail -50 "$LOGFILE"; fi
}

# ------------------------------------------------------------------ main ---
case "$ACTION" in
  start)   if [ "$USE_CONTAINER" = "1" ]; then start_container;  else start_native;  fi ;;
  stop)    if [ "$USE_CONTAINER" = "1" ]; then stop_container;   else stop_native;   fi ;;
  restart) if [ "$USE_CONTAINER" = "1" ]; then stop_container; start_container
           else stop_native; start_native; fi ;;
  status)  if [ "$USE_CONTAINER" = "1" ]; then status_container; else status_native; fi ;;
  log)     if [ "$USE_CONTAINER" = "1" ]; then log_container;    else log_native;    fi ;;
  build)   do_build ;;
  help|"") usage ;;
  *)       usage; exit 2 ;;
esac
