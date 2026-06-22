"""
Vlipsy Meme Bulk Downloader — Python Backend Server
Serves the static frontend and proxies Vlipsy API requests.
Uses only Python stdlib (no pip install required).
"""

import http.server
import json
import os
import sys
import urllib.request
import urllib.parse
import urllib.error
import subprocess
import threading
import mimetypes

PORT = 3456
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PUBLIC_DIR = os.path.join(BASE_DIR, 'public')
CONFIG_PATH = os.path.join(BASE_DIR, 'config.json')
DOWNLOADS_DIR = os.path.join(BASE_DIR, 'downloads')

VLIPSY_API = 'https://apiv2.vlipsy.com/v1'
VLIPSY_KEY = 'vl_hFxn07bG43d0n9t'

DEFAULT_IDM_PATHS = [
    r'C:\Program Files (x86)\Internet Download Manager\IDMan.exe',
    r'C:\Program Files\Internet Download Manager\IDMan.exe',
]

# ── Config helpers ────────────────────────────────────────────────────────

def load_config():
    try:
        if os.path.exists(CONFIG_PATH):
            with open(CONFIG_PATH, 'r', encoding='utf-8') as f:
                return json.load(f)
    except Exception:
        pass
    return {}


def save_config(cfg):
    with open(CONFIG_PATH, 'w', encoding='utf-8') as f:
        json.dump(cfg, f, indent=2)


def find_idm(custom_path=None):
    if custom_path and os.path.isfile(custom_path):
        return custom_path
    for p in DEFAULT_IDM_PATHS:
        if os.path.isfile(p):
            return p
    return None


def get_download_folder():
    cfg = load_config()
    folder = cfg.get('downloadFolder')
    if folder and os.path.isdir(folder):
        return folder
    if not os.path.isdir(DOWNLOADS_DIR):
        os.makedirs(DOWNLOADS_DIR, exist_ok=True)
    return DOWNLOADS_DIR


# ── Proxy helper ──────────────────────────────────────────────────────────

def proxy_vlipsy(path, params):
    params['key'] = VLIPSY_KEY
    qs = urllib.parse.urlencode(params)
    url = f'{VLIPSY_API}{path}?{qs}'
    req = urllib.request.Request(url, headers={
        'User-Agent': 'MemeGrab/1.0',
        'Accept': 'application/json',
    })
    with urllib.request.urlopen(req, timeout=15) as resp:
        return resp.read()


# ── HTTP Handler ──────────────────────────────────────────────────────────

class Handler(http.server.BaseHTTPRequestHandler):

    def log_message(self, fmt, *args):
        # Quieter logs — only errors
        if args and '404' in str(args[0]):
            super().log_message(fmt, *args)

    # ── Helpers ───────────────────────────────────────────────────────────

    def send_json(self, data, status=200):
        body = json.dumps(data).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', len(body))
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(body)

    def read_body(self):
        length = int(self.headers.get('Content-Length', 0))
        if length:
            return json.loads(self.rfile.read(length))
        return {}

    def parse_qs(self):
        parsed = urllib.parse.urlparse(self.path)
        return dict(urllib.parse.parse_qsl(parsed.query))

    # ── GET ───────────────────────────────────────────────────────────────

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        # API routes
        if path == '/api/config':
            return self.handle_get_config()
        if path == '/api/trending':
            return self.handle_trending()
        if path == '/api/search':
            return self.handle_search()
        if path == '/api/select-folder':
            return self.handle_select_folder()
        if path == '/api/downloads/existing':
            return self.handle_existing_downloads()

        # Static files
        self.serve_static(path)

    def handle_get_config(self):
        cfg = load_config()
        download_folder = get_download_folder()
        idm_path = find_idm(cfg.get('idmPath'))
        self.send_json({
            'downloadFolder': download_folder,
            'idmPath': idm_path,
            'idmFound': idm_path is not None,
            'useWatermark': cfg.get('useWatermark', False),
        })

    def handle_trending(self):
        qs = self.parse_qs()
        params = {
            'limit': qs.get('limit', '30'),
            'pos': qs.get('pos', '0'),
        }
        try:
            data = proxy_vlipsy('/vlips/trending', params)
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', len(data))
            self.end_headers()
            self.wfile.write(data)
        except Exception as e:
            self.send_json({'error': str(e)}, 500)

    def handle_search(self):
        qs = self.parse_qs()
        params = {
            'q': qs.get('q', ''),
            'limit': qs.get('limit', '30'),
            'pos': qs.get('pos', '0'),
        }
        try:
            data = proxy_vlipsy('/vlips/search', params)
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', len(data))
            self.end_headers()
            self.wfile.write(data)
        except Exception as e:
            self.send_json({'error': str(e)}, 500)

    def handle_select_folder(self):
        try:
            import tkinter as tk
            from tkinter import filedialog

            root = tk.Tk()
            root.withdraw()
            root.wm_attributes('-topmost', 1)

            initial_dir = get_download_folder()
            selected_dir = filedialog.askdirectory(
                initialdir=initial_dir,
                title="Select Downloads Folder"
            )
            root.destroy()

            if selected_dir:
                selected_dir = os.path.normpath(selected_dir)
                self.send_json({'folder': selected_dir})
            else:
                self.send_json({'folder': None})
        except Exception as e:
            self.send_json({'error': str(e)}, 500)

    def handle_existing_downloads(self):
        try:
            folder = get_download_folder()
            if not os.path.isdir(folder):
                return self.send_json({'files': []})
            files = [f for f in os.listdir(folder) if os.path.isfile(os.path.join(folder, f))]
            self.send_json({'files': files})
        except Exception as e:
            self.send_json({'error': str(e)}, 500)

    # ── POST ──────────────────────────────────────────────────────────────

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == '/api/config':
            return self.handle_post_config()
        if path == '/api/download/idm':
            return self.handle_download_idm()
        if path == '/api/download/direct':
            return self.handle_download_direct()

        self.send_json({'error': 'Not found'}, 404)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()

    def handle_post_config(self):
        body = self.read_body()
        cfg = load_config()
        if 'downloadFolder' in body:
            cfg['downloadFolder'] = body['downloadFolder']
        if 'idmPath' in body:
            cfg['idmPath'] = body['idmPath']
        if 'useWatermark' in body:
            cfg['useWatermark'] = body['useWatermark']
        save_config(cfg)
        self.send_json({'ok': True})

    def handle_download_idm(self):
        body = self.read_body()
        clips = body.get('clips', [])
        cfg = load_config()
        idm_exe = find_idm(cfg.get('idmPath'))

        if not idm_exe:
            return self.send_json({
                'error': 'IDM executable not found. Please configure the path in Settings.'
            }, 400)

        download_folder = get_download_folder()
        results = []

        for clip in clips:
            filename = clip['filename']
            file_path = os.path.join(download_folder, filename)
            if os.path.exists(file_path):
                results.append({'filename': filename, 'status': 'already_exists'})
                continue

            try:
                subprocess.run(
                    [idm_exe, '/d', clip['url'], '/p', download_folder,
                     '/f', filename, '/a', '/n'],
                    timeout=10, check=False,
                    creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == 'win32' else 0
                )
                results.append({'filename': filename, 'status': 'queued'})
            except Exception as e:
                results.append({'filename': filename, 'status': 'error', 'message': str(e)})

        # Start the IDM queue
        try:
            subprocess.Popen(
                [idm_exe, '/s'],
                creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == 'win32' else 0
            )
        except Exception:
            pass

        self.send_json({'results': results, 'downloadFolder': download_folder})

    def handle_download_direct(self):
        body = self.read_body()
        clips = body.get('clips', [])
        download_folder = get_download_folder()
        results = []

        for clip in clips:
            filename = clip['filename']
            file_path = os.path.join(download_folder, filename)
            if os.path.exists(file_path):
                results.append({'filename': filename, 'status': 'already_exists'})
                continue

            try:
                req = urllib.request.Request(clip['url'], headers={
                    'User-Agent': 'MemeGrab/1.0'
                })
                with urllib.request.urlopen(req, timeout=60) as resp:
                    with open(file_path, 'wb') as f:
                        while True:
                            chunk = resp.read(65536)
                            if not chunk:
                                break
                            f.write(chunk)
                results.append({'filename': filename, 'status': 'downloaded'})
            except Exception as e:
                results.append({'filename': filename, 'status': 'error', 'message': str(e)})

        self.send_json({'results': results, 'downloadFolder': download_folder})

    # ── Static file server ────────────────────────────────────────────────

    def serve_static(self, path):
        if path == '/':
            path = '/index.html'

        file_path = os.path.join(PUBLIC_DIR, path.lstrip('/'))
        file_path = os.path.normpath(file_path)

        # Security: prevent traversal
        if not file_path.startswith(os.path.normpath(PUBLIC_DIR)):
            self.send_error(403)
            return

        if not os.path.isfile(file_path):
            # SPA fallback
            file_path = os.path.join(PUBLIC_DIR, 'index.html')

        if not os.path.isfile(file_path):
            self.send_error(404)
            return

        mime_type, _ = mimetypes.guess_type(file_path)
        if not mime_type:
            mime_type = 'application/octet-stream'

        with open(file_path, 'rb') as f:
            content = f.read()

        self.send_response(200)
        self.send_header('Content-Type', mime_type)
        self.send_header('Content-Length', len(content))
        self.send_header('Cache-Control', 'no-cache')
        self.end_headers()
        self.wfile.write(content)


# ── Main ──────────────────────────────────────────────────────────────────

def main():
    os.makedirs(DOWNLOADS_DIR, exist_ok=True)

    server = http.server.HTTPServer(('', PORT), Handler)
    print(f'\n  [*] Meme Downloader running at  http://localhost:{PORT}\n')
    print(f'  [>] Downloads folder: {get_download_folder()}')
    idm = find_idm(load_config().get('idmPath'))
    if idm:
        print(f'  [+] IDM found: {idm}')
    else:
        print(f'  [!] IDM not detected (configure in Settings)')
    print()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\n  Shutting down...')
        server.shutdown()


if __name__ == '__main__':
    main()
