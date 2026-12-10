"""로컬 HTTP: 디스크 플래너가 최신 ZOD를 바로 읽게 한다(127.0.0.1만).
다른 웹사이트가 읽어 가지 못하게, 브라우저 요청은 플래너 주소(Origin)만 허용하고 Host 가 127.0.0.1·localhost 인 요청만 받는다(DNS 리바인딩 차단).
주소창에서 직접 열기·curl 처럼 Origin 이 없는 요청은 허용한다."""
import json
import re
import threading

ALLOWED_ORIGIN = re.compile(r"^(https://zzz-disc-planner\.hosik\.workers\.dev|http://(127\.0\.0\.1|localhost)(:\d+)?)$")
LOCAL_HOST = re.compile(r"^(127\.0\.0\.1|localhost)(:\d+)?$")
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


def start(port, get_zod, get_status, log):
    class H(BaseHTTPRequestHandler):
        def _ok(self):
            """허용된 요청이면 Origin(없으면 None), 아니면 False."""
            if not LOCAL_HOST.match(self.headers.get("Host", "")):
                return False
            origin = self.headers.get("Origin")
            if origin is None:
                return None
            return origin if ALLOWED_ORIGIN.match(origin) else False

        def _cors(self, origin):
            if origin:
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Access-Control-Allow-Private-Network", "true")
            self.send_header("Vary", "Origin")

        def _deny(self):
            self.send_response(403)
            self.send_header("Content-Length", "0")
            self.end_headers()

        def _head(self, code, origin=None, ctype="application/json; charset=utf-8"):
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self._cors(origin)
            self.send_header("Cache-Control", "no-store")
            self.end_headers()

        def do_OPTIONS(self):  # noqa: N802
            origin = self._ok()
            if origin is False:
                return self._deny()
            self.send_response(204)
            self._cors(origin)
            self.send_header("Access-Control-Allow-Methods", "GET")
            self.send_header("Access-Control-Allow-Headers", "*")
            self.end_headers()

        def do_GET(self):  # noqa: N802
            origin = self._ok()
            if origin is False:
                return self._deny()
            path = self.path.split("?")[0]
            if path == "/zod.json":
                body = get_zod()
            elif path in ("/status", "/status.json", "/"):
                body = json.dumps(get_status(), ensure_ascii=False).encode("utf-8")
            else:
                self._head(404, origin)
                return
            self._head(200, origin)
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
