"""A stand-in for POST …/audio/transcriptions on 127.0.0.1, for tests. It keeps every request and answers from a script.

    with FakeSpeech() as fake:
        fake.script = [400, (200, {"text": "hi"}), "hang"]     # one entry per request; when empty, `default(request)` answers
        Sender(…, base_url=fake.url)
        fake.requests[0]["parts"]                              # [(name, content type, file name, body)], in the order received
        fake.connections                                       # TCP connections accepted
"""
import json
import re
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


def parse_multipart(body: bytes, content_type: str) -> list[tuple[str, str, str | None, bytes]]:
    boundary = re.search(r'boundary="?([^";]+)', content_type)[1].encode()
    out = []
    for chunk in body.split(b"--" + boundary)[1:-1]:
        head, _, data = chunk[2:-2].partition(b"\r\n\r\n")
        headers = head.decode()
        name = re.search(r'name="([^"]*)"', headers)[1]
        file_name = re.search(r'filename="([^"]*)"', headers)
        out.append((name, re.search(r"Content-Type: ([^\r\n]+)", headers)[1], file_name and file_name[1], data))
    return out


class FakeSpeech:
    def __init__(self):
        self.requests, self.script, self.connections = [], [], 0
        self.default = lambda request: (200, {"text": "", "usage": {"cost": 0.0}})
        self._release, self._lock = threading.Event(), threading.Lock()
        fake = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_POST(self):
                body = self.rfile.read(int(self.headers["Content-Length"]))
                request = {"path": self.path, "headers": dict(self.headers), "body": body,
                           "parts": parse_multipart(body, self.headers["Content-Type"])}
                with fake._lock:
                    fake.requests.append(request)
                    answer = fake.script.pop(0) if fake.script else fake.default(request)
                if answer == "hang":
                    fake._release.wait(30)
                    return
                status, reply = answer if isinstance(answer, tuple) else (answer, {"error": {"message": "scripted"}})
                data = reply if isinstance(reply, bytes) else json.dumps(reply).encode()
                self.send_response(status)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

        class Server(ThreadingHTTPServer):
            daemon_threads = True

            def get_request(self):
                got = super().get_request()
                fake.connections += 1
                return got

        self._server = Server(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self._server.server_address[1]}/api/v1"

    def __enter__(self):
        threading.Thread(target=self._server.serve_forever, daemon=True).start()
        return self

    def __exit__(self, *exc):
        self._release.set()
        self._server.shutdown()
        self._server.server_close()
