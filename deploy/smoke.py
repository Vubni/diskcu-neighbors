import json
import subprocess
import sys
from os import environ
from pathlib import Path
from re import findall
from tempfile import TemporaryDirectory
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent.parent


def smoke():
    with TemporaryDirectory() as directory:
        # A wrapper reports the bound ephemeral port after the real server starts.
        wrapper = """import runpy, http.server
class Server(http.server.ThreadingHTTPServer):
    def serve_forever(self):
        print(self.server_port, flush=True)
        super().serve_forever()
http.server.ThreadingHTTPServer = Server
runpy.run_module('server', run_name='__main__')
"""
        env = dict(environ, DEMO="0", BOT_TOKEN="ci-placeholder", ADMIN_TELEGRAM_ID="0",
                   HOST="127.0.0.1", PORT="0", DATABASE=f"{directory}/rooms.sqlite3")
        with subprocess.Popen([sys.executable, "-B", "-c", wrapper], cwd=ROOT, env=env,
                              stdout=subprocess.PIPE, text=True) as server:
            try:
                address = f"http://127.0.0.1:{int(server.stdout.readline())}"
                with urlopen(f"{address}/config", timeout=5) as response:
                    assert response.status == 200 and json.load(response)["demo"] is False
                with urlopen(address, timeout=5) as response:
                    page = response.read().decode()
                    launch, = findall(r"const launchId = '([0-9a-f]{12})';", page)
                    assert response.headers["Cache-Control"] == "no-store"
                    assets = findall(r'(?:src|href)="(/[^"]+\.(?:css|js))"', page)
                assert {asset.split(".")[0] for asset in assets} >= {"/app", "/map", "/style"}
                for asset in assets:
                    with urlopen(address + asset, timeout=5) as response:
                        assert response.status == 200 and response.read(), asset
                event = json.dumps({"launch": launch, "event": "page_js"}).encode()
                headers = {"Content-Type": "application/json", "X-Launch-Id": launch}
                with urlopen(Request(address + "/startup-event", event, headers), timeout=5) as response:
                    assert response.status == 200
                request = Request(f"{address}/api/state", b"{}", headers)
                try:
                    urlopen(request, timeout=5).close()
                except HTTPError as error:
                    with error:
                        assert error.code == 401
                else:
                    raise AssertionError("The production API accepted a request without Telegram auth")
                server.terminate()
                server.wait(timeout=5)
                for event_name in ("page_requested", "page_js", "state_http_401"):
                    assert server.stdout.readline().strip() == f"miniapp_startup launch={launch} event={event_name}"
                print("HTTP, frontend assets, startup diagnostics and Telegram authorization check passed")
            finally:
                server.terminate()


if __name__ == "__main__":
    smoke()
