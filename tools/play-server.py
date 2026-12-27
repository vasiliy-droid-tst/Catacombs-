"""Serves the game from this computer, with a local AI beside it, so the monsters and bots can be led by the AI
without anything to set up in the game (it looks for ai/v1 next to the page).

    python3 tools/play-server.py [--port 8500] [--ai http://127.0.0.1:8080/v1] [--key-file FILE]

The AI's key stays here: it is added on the way and never sent to the page. Only the two things the game needs
are passed on (the list of models, and short chat answers), and only for the game's own page."""
import argparse
import http.client
import json
import os
import threading
import urllib.parse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ap = argparse.ArgumentParser()
ap.add_argument("--port", type=int, default=8500)
ap.add_argument("--bind", default="127.0.0.1")
ap.add_argument("--ai", default="http://127.0.0.1:8080/v1")
ap.add_argument("--key-file", default="")
o = ap.parse_args()
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AI = urllib.parse.urlsplit(o.ai)
ONE = threading.Lock()          # one question at a time


class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def path_ok(self):          # nothing hidden (.git and the like)
        return not any(p.startswith(".") for p in urllib.parse.unquote(self.path.split("?")[0]).split("/") if p)

    def answer(self, code, data):
        body = data if isinstance(data, bytes) else json.dumps(data).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def ask(self, method, path, body=None):
        head = {"Content-Type": "application/json"}
        if o.key_file:
            with open(o.key_file, encoding="utf-8") as f:
                head["Authorization"] = "Bearer " + f.read().split()[0]
        c = (http.client.HTTPSConnection if AI.scheme == "https" else http.client.HTTPConnection)(AI.hostname, AI.port, timeout=40)
        try:
            c.request(method, AI.path.rstrip("/") + path, body, head)
            r = c.getresponse()
            self.answer(r.status, r.read())
        except OSError:
            self.answer(502, {"error": "the AI isn't running"})
        finally:
            c.close()

    def do_GET(self):
        if self.path == "/ai/v1/models":
            return self.ask("GET", "/models")
        return super().do_GET() if self.path_ok() else self.send_error(404)

    def do_HEAD(self):
        return super().do_HEAD() if self.path_ok() else self.send_error(404)

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        origin = urllib.parse.urlsplit(self.headers.get("Origin") or "").netloc
        if self.path != "/ai/v1/chat/completions" or not 0 < n < 60000 or origin != self.headers.get("Host"):
            self.close_connection = True
            return self.answer(403, {"error": "not allowed"})
        try:
            d = json.loads(self.rfile.read(n))
            d = {k: d[k] for k in ("model", "messages", "temperature", "response_format", "chat_template_kwargs") if k in d} | {"max_tokens": min(600, int(d.get("max_tokens") or 400)), "stream": False}
        except (ValueError, TypeError):
            return self.answer(400, {"error": "not understood"})
        if not ONE.acquire(timeout=30):
            return self.answer(503, {"error": "the AI is busy"})
        try:
            self.ask("POST", "/chat/completions", json.dumps(d).encode())
        finally:
            ONE.release()


if __name__ == "__main__":
    print(f"The game: http://{o.bind}:{o.port}/", flush=True)
    ThreadingHTTPServer((o.bind, o.port), H).serve_forever()
