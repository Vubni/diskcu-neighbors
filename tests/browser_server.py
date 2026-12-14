"""Start the regular app with a disposable database for browser tests."""
import os
import runpy
import signal
from pathlib import Path
from tempfile import TemporaryDirectory


def stop(*_):
    raise SystemExit(0)


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, stop)
    with TemporaryDirectory(prefix="diskcu-browser-") as directory:
        os.environ.update(DEMO="0", ADMIN_TELEGRAM_ID="9800", HOST="127.0.0.1", CAMPUS_WEATHER="0",
                          DATABASE=str(Path(directory) / "rooms.sqlite3"))
        runpy.run_module("server", run_name="__main__")
