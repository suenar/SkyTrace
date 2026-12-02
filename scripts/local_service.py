import http.client
import json
import os
import secrets
import shutil
import subprocess
import time
from contextlib import contextmanager
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RUNTIME = ROOT / ".skytrace-run"
STATE = RUNTIME / "service.json"
LOG = RUNTIME / "server.log"


@contextmanager
def command_lock():
    RUNTIME.mkdir(mode=0o700, exist_ok=True)
    with (RUNTIME / "command.lock").open("a+b") as lock:
        if os.name == "nt":
            import msvcrt

            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl

            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield


def stopped_file(state):
    return RUNTIME / (state["token"] + ".stopped")


def shutdown_state(state):
    try:
        return stopped_file(state).read_text()
    except FileNotFoundError:
        return ""


def clear_state(state):
    for path in (STATE, stopped_file(state)):
        if path.exists():
            path.unlink()


def service_request(state, method):
    connection = http.client.HTTPConnection("127.0.0.1", state["port"], timeout=2)
    try:
        connection.request(
            method, "/api/local-service", headers={"Authorization": "Bearer " + state["token"]}
        )
        response = connection.getresponse()
        if method == "GET" and response.status == 200:
            return json.load(response)["database"]
        return response.status == 202 if method == "POST" else None
    except ConnectionRefusedError:
        return None
    finally:
        connection.close()


def find_node(cached_runtime):
    path_node = shutil.which("node")
    cached_node = str(cached_runtime / "node" / "bin" / "node")
    candidates = [path_node, cached_node]
    # On macOS the app-signed Node can fail to load the project's native build modules.
    if path_node and "ChatGPT.app" in Path(path_node).resolve().parts:
        candidates.reverse()
    for node in candidates:
        if not node:
            continue
        try:
            major = subprocess.check_output(
                [node, "-p", "process.versions.node.split('.')[0]"], stderr=subprocess.DEVNULL
            )
            if int(major) >= 24:
                return node
        except (OSError, ValueError, subprocess.CalledProcessError):
            continue
    raise RuntimeError("Node.js 24+ was not found. Add Node.js 24+ to PATH, then retry.")


def start(database, port):
    if port is None:
        port = int(os.environ.get("PORT") or "3000")
    if not 1 <= port <= 65535:
        raise ValueError("Port must be between 1 and 65535.")
    with command_lock():
        if STATE.exists():
            previous = json.loads(STATE.read_text())
            phase = shutdown_state(previous)
            if phase == "stopping":
                raise RuntimeError("SkyTrace is still shutting down. Run python3 stop.py again.")
            if phase != "stopped" and service_request(previous, "GET"):
                raise RuntimeError("SkyTrace is already running. Run python3 stop.py before switching databases.")
            clear_state(previous)

        cached_runtime = (
            Path.home() / ".cache" / "codex-runtimes" / "codex-primary-runtime" / "dependencies"
        )
        node = find_node(cached_runtime)
        if not (ROOT / "node_modules").is_dir():
            raise RuntimeError("Run pnpm install --frozen-lockfile before starting SkyTrace.")
        if not (ROOT / "dist" / "index.html").is_file():
            build_env = os.environ.copy()
            build_env["PATH"] = os.pathsep.join(
                (
                    str(Path(node).parent),
                    os.environ.get("PATH", os.defpath),
                    str(cached_runtime / "bin" / "fallback"),
                )
            )
            # Build with the installed dependencies; dependency installation is a separate step.
            build_env["pnpm_config_verify_deps_before_run"] = "false"
            pnpm = shutil.which("pnpm", path=build_env["PATH"])
            if not pnpm:
                raise RuntimeError("Install pnpm, then run pnpm build to prepare SkyTrace.")
            subprocess.run([pnpm, "build"], cwd=ROOT, env=build_env, check=True)

        state = {"port": port, "token": secrets.token_hex(32)}
        env = dict(
            os.environ,
            PORT=str(port),
            SKYTRACE_SERVICE_TOKEN=state["token"],
            SKYTRACE_STOP_RECEIPT=str(stopped_file(state)),
        )
        if database is not None:
            env["SKYTRACE_DB"] = str(database.expanduser().resolve())
        detached = (
            {"creationflags": subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP}
            if os.name == "nt"
            else {"start_new_session": True}
        )
        temporary_state = STATE.with_suffix(".tmp")
        temporary_state.write_text(json.dumps(state))
        temporary_state.replace(STATE)
        try:
            with LOG.open("w") as log:
                child = subprocess.Popen(
                    [node, "--import", "tsx", "server/index.ts", "--production"],
                    cwd=ROOT,
                    env=env,
                    stdin=subprocess.DEVNULL,
                    stdout=log,
                    stderr=log,
                    **detached
                )
        except OSError:
            clear_state(state)
            raise

        try:
            deadline = time.monotonic() + 30
            while child.poll() is None and time.monotonic() < deadline:
                try:
                    active = service_request(state, "GET")
                except (OSError, http.client.HTTPException):
                    active = None
                if active:
                    print("SkyTrace: http://127.0.0.1:{}".format(port))
                    print("Database: {}".format(active))
                    return
                time.sleep(0.1)
            raise RuntimeError("SkyTrace failed to start. See {}".format(LOG))
        except BaseException:
            if child.poll() is None:
                child.terminate()
                child.wait(timeout=10)
            clear_state(state)
            raise


def stop():
    with command_lock():
        if not STATE.exists():
            print("SkyTrace is stopped.")
            return
        state = json.loads(STATE.read_text())
        phase = shutdown_state(state)
        if phase == "stopping" or (phase != "stopped" and service_request(state, "POST")):
            deadline = time.monotonic() + 30
            while shutdown_state(state) != "stopped" and time.monotonic() < deadline:
                time.sleep(0.1)
            if shutdown_state(state) != "stopped":
                raise RuntimeError("SkyTrace is still shutting down. See {}".format(LOG))
        clear_state(state)
        print("SkyTrace is stopped.")


def run_command(command):
    try:
        command()
    except BlockingIOError:
        raise SystemExit("Another SkyTrace start or stop command is running.")
    except (ValueError, OSError, RuntimeError, http.client.HTTPException, subprocess.SubprocessError) as error:
        raise SystemExit(str(error))
