"""로컬 HTTP: 디스크 플래너 등이 최신 ZOD를 바로 읽게 한다(127.0.0.1만)."""
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


def start(port, get_zod, get_status, log):
    class H(BaseHTTPRequestHandler):
        def _head(self, code, ctype="application/json; charset=utf-8"):
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()

        def do_OPTIONS(self):  # noqa: N802
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET")
            self.send_header("Access-Control-Allow-Headers", "*")
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.end_headers()

        def do_GET(self):  # noqa: N802
            path = self.path.split("?")[0]
            if path == "/zod.json":
                body = get_zod()
            elif path in ("/status", "/status.json", "/"):
                body = json.dumps(get_status(), ensure_ascii=False).encode("utf-8")
            else:
                self._head(404)
                return
            self._head(200)
            self.wfile.write(body)

        def log_message(self, *a):
            pass

    try:
        srv = ThreadingHTTPServer(("127.0.0.1", port), H)
    except OSError as e:
        log(f"로컬 주소 {port} 열기 실패: {e}")
        return None
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    log(f"최신 데이터 주소: http://127.0.0.1:{port}/zod.json")
    return srv
