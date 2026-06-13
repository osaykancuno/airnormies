"""Static server for AirNormies with correct MIME types for ES modules.
Run:  python serve.py        (serves http://localhost:8000)
Plain `python -m http.server` serves .js as text/plain on Windows,
which browsers refuse to load as a module — use this instead.
"""
import http.server, sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8000

class Handler(http.server.SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def guess_type(self, path):
        p = str(path)
        if p.endswith(".js") or p.endswith(".mjs"):
            return "text/javascript"
        if p.endswith(".css"):
            return "text/css"
        return super().guess_type(path)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

http.server.ThreadingHTTPServer.allow_reuse_address = True
httpd = http.server.ThreadingHTTPServer(("", PORT), Handler)
print(f"AirNormies serving on http://localhost:{PORT}")
httpd.serve_forever()
