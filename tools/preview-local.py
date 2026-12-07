"""本地预览站及测试预约接口。运行 python3 tools/preview-local.py 即可。"""
import argparse
import hashlib
import json
import os
import re
import sqlite3
import tempfile
import uuid
import webbrowser
from datetime import datetime, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
DATA = Path(tempfile.gettempdir()) / 'gefei-local-preview'
LIMIT = 8192


def save_lead(db_path, key, data):
    fields = {}
    for name, limit in [('projectUrl', 500), ('question', 1000), ('contact', 120)]:
        value = data.get(name)
        if not isinstance(value, str) or not 0 < len(value.strip()) <= limit:
            return 422, {'error': '请核对项目地址、问题与联系方式'}
        fields[name] = value.strip()
    url = urlsplit(fields['projectUrl'])
    if url.scheme not in ('http', 'https') or not url.hostname:
        return 422, {'error': '请输入 HTTP(S) 项目网址'}
    source = data.get('source', {})
    if not isinstance(source, dict):
        return 422, {'error': '来源格式有误'}
    fields['source'] = {k: str(source.get(k, ''))[:160] for k in ('page', 'channel')}
    payload = json.dumps(fields, ensure_ascii=False, sort_keys=True)
    digest = hashlib.sha256(payload.encode()).hexdigest()
    db = sqlite3.connect(db_path, timeout=5)
    try:
        with db:
            db.execute('CREATE TABLE IF NOT EXISTS leads (id TEXT PRIMARY KEY, digest TEXT, ref TEXT UNIQUE, payload TEXT, created TEXT)')
            db.execute('BEGIN IMMEDIATE')
            row = db.execute('SELECT digest, ref FROM leads WHERE id=?', (key,)).fetchone()
            if row:
                if row[0] != digest:
                    return 409, {'error': '同一请求编号已用于其他内容'}
                return 200, {'reference': row[1]}
            recent = db.execute("SELECT count(*) FROM leads WHERE datetime(created) >= datetime('now','-1 minute')").fetchone()[0]
            if recent >= 20:
                return 429, {'error': '请稍后重试'}
            ref = 'DEV-' + uuid.uuid4().hex[:12].upper()
            db.execute('INSERT INTO leads VALUES (?,?,?,?,?)',
                       (key, digest, ref, payload, datetime.now(timezone.utc).isoformat()))
            return 201, {'reference': ref}
    finally:
        db.close()


class Preview(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        # Always revalidate editable preview pages and their scripts.
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

    def send_head(self):
        path = Path(self.translate_path(self.path)).resolve()
        if not path.is_relative_to(ROOT) or any(p.startswith('.') for p in path.relative_to(ROOT).parts):
            self.send_error(404)
            return None
        return super().send_head()

    def list_directory(self, path):
        self.send_error(404)
        return None

    def reply(self, status, obj):
        body = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.path != '/api/v1/leads':
            return self.reply(404, {'error': '找不到接口'})
        port = self.server.server_port
        allowed = {f'localhost:{port}', f'127.0.0.1:{port}'}
        if self.headers.get('Host') not in allowed or self.headers.get('Origin') not in (None, 'http://' + self.headers['Host']):
            return self.reply(403, {'error': '仅允许本机页面提交'})
        key = self.headers.get('Idempotency-Key', '')
        if not re.fullmatch(r'[a-zA-Z0-9-]{8,80}', key):
            return self.reply(422, {'error': '请求编号有误'})
        if self.headers.get_content_type() != 'application/json':
            return self.reply(415, {'error': '需要 JSON'})
        try:
            size = int(self.headers.get('Content-Length', 0))
            if not 0 < size <= LIMIT:
                return self.reply(413, {'error': '请求大小有误'})
            data = json.loads(self.rfile.read(size))
            if not isinstance(data, dict):
                raise ValueError()
            status, result = save_lead(self.server.db_path, key, data)
        except (ValueError, UnicodeError):
            return self.reply(422, {'error': '内容格式有误'})
        except sqlite3.Error:
            return self.reply(503, {'error': '本地数据库暂时不可用'})
        self.reply(status, result)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8765)
    parser.add_argument('--open', action='store_true')
    args = parser.parse_args()
    try:
        server = ThreadingHTTPServer(('127.0.0.1', args.port), Preview)
    except OSError as error:
        parser.exit(1, f'本地端口不可用：{error}。可以直接打开项目中的 index.html 预览。\n')
    os.umask(0o077)
    DATA.mkdir(exist_ok=True, mode=0o700)
    server.db_path = DATA / 'leads.sqlite3'
    address = f'http://127.0.0.1:{server.server_port}/'
    print(f'本地预览 {address}\n测试预约数据库 {server.db_path}', flush=True)
    if args.open:
        webbrowser.open(address)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
