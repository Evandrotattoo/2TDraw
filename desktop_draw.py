import os
import sys
import threading
import http.server
import socketserver
import socket
import base64
import json
import subprocess
import webview

def get_base_path():
    if getattr(sys, 'frozen', False):
        return sys._MEIPASS
    return os.path.dirname(os.path.abspath(__file__))

base_path = get_base_path()

def find_free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=base_path, **kwargs)

    def log_message(self, format, *args):
        pass  # Quiet logs

def start_server(port):
    server = socketserver.TCPServer(('127.0.0.1', port), QuietHandler)
    server.serve_forever()

_main_window = None
MCP_BRIDGE_PORT = int(os.environ.get('TWOTDRAW_MCP_PORT', '4721'))


class ThreadedTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    daemon_threads = True
    allow_reuse_address = True


class McpControlHandler(http.server.BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def _send_json(self, obj, status=200):
        raw = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        if self.path == '/api/mcp/health':
            self._send_json({'ok': True, 'app': '2TDraw', 'port': MCP_BRIDGE_PORT, 'windowReady': _main_window is not None})
            return
        self._send_json({'ok': False, 'error': 'Not found'}, 404)

    def do_POST(self):
        length = int(self.headers.get('Content-Length', 0) or 0)
        body_bytes = self.rfile.read(length) if length > 0 else b'{}'
        try:
            body = json.loads(body_bytes.decode('utf-8'))
        except Exception:
            body = {}

        if self.path == '/api/mcp/eval':
            if not _main_window:
                self._send_json({'ok': False, 'error': 'Janela do 2T Draw ainda não está pronta.'}, 503)
                return
            code = str(body.get('code', '')).strip()
            if not code:
                self._send_json({'ok': False, 'error': 'Código vazio.'}, 400)
                return
            try:
                res = _main_window.evaluate_js(code)
                self._send_json({'ok': True, 'result': res})
            except Exception as e:
                self._send_json({'ok': False, 'error': str(e)}, 500)
            return

        if self.path == '/api/mcp/save-direct':
            try:
                out_path = str(body.get('path', '')).strip()
                content = body.get('content', '')
                is_b64 = bool(body.get('isBase64', False))
                if not out_path:
                    desk = os.path.join(os.path.expanduser('~'), 'Desktop')
                    out_path = os.path.join(desk, f"2TDraw_MCP_{int(__import__('time').time())}.svg")
                out_path = os.path.abspath(out_path)
                os.makedirs(os.path.dirname(out_path), exist_ok=True)
                if is_b64:
                    if ',' in content:
                        content = content.split(',', 1)[1]
                    with open(out_path, 'wb') as f:
                        f.write(base64.b64decode(content))
                else:
                    with open(out_path, 'w', encoding='utf-8') as f:
                        f.write(str(content))
                self._send_json({'ok': True, 'path': out_path})
            except Exception as e:
                self._send_json({'ok': False, 'error': str(e)}, 500)
            return

        if self.path == '/api/mcp/read-file':
            try:
                fp = os.path.abspath(str(body.get('path', '')).strip())
                if not os.path.isfile(fp):
                    self._send_json({'ok': False, 'error': f'Arquivo não encontrado: {fp}'}, 404)
                    return
                ext = os.path.splitext(fp)[1].lower()
                if ext in ('.svg', '.2tdraw', '.json', '.xml'):
                    with open(fp, 'r', encoding='utf-8', errors='ignore') as f:
                        self._send_json({'ok': True, 'type': 'text', 'ext': ext, 'content': f.read()})
                else:
                    mime = 'image/png' if ext == '.png' else ('image/webp' if ext == '.webp' else 'image/jpeg')
                    with open(fp, 'rb') as f:
                        b64 = base64.b64encode(f.read()).decode('ascii')
                    self._send_json({'ok': True, 'type': 'binary', 'ext': ext, 'dataUrl': f'data:{mime};base64,{b64}'})
            except Exception as e:
                self._send_json({'ok': False, 'error': str(e)}, 500)
            return

        self._send_json({'ok': False, 'error': 'Rota MCP não encontrada.'}, 404)


def start_mcp_control_server():
    try:
        srv = ThreadedTCPServer(('127.0.0.1', MCP_BRIDGE_PORT), McpControlHandler)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
    except Exception:
        pass

class DesktopApi:
    def save_file_dialog(self, filename, base64_content, file_type):
        global _main_window
        try:
            type_filters = {
                'png': ('Imagens PNG (*.png)', 'Todos os arquivos (*.*)'),
                'jpg': ('Imagens JPEG (*.jpg;*.jpeg)', 'Todos os arquivos (*.*)'),
                'jpeg': ('Imagens JPEG (*.jpg;*.jpeg)', 'Todos os arquivos (*.*)'),
                'svg': ('Vetores SVG (*.svg)', 'Todos os arquivos (*.*)'),
                '2tdraw': ('Projeto 2T Draw (*.2tdraw)', 'Todos os arquivos (*.*)'),
                'pdf': ('Documento PDF (*.pdf)', 'Todos os arquivos (*.*)')
            }
            filters = type_filters.get(file_type.lower(), ('Todos os arquivos (*.*)',))
            
            # Abre o diálogo nativo do Windows "Salvar Como"
            if not _main_window:
                return {'cancelled': True}

            res = _main_window.create_file_dialog(
                dialog_type=webview.FileDialog.SAVE,
                save_filename=filename,
                file_types=filters
            )
            
            if not res:
                return {'cancelled': True}
                
            filepath = res[0] if isinstance(res, (list, tuple)) else res
            if not filepath:
                return {'cancelled': True}
                
            ext = f".{file_type.lower()}"
            if not filepath.lower().endswith(ext):
                filepath += ext

            if ',' in base64_content:
                base64_content = base64_content.split(',', 1)[1]
            
            file_bytes = base64.b64decode(base64_content)
            with open(filepath, 'wb') as f:
                f.write(file_bytes)
                
            return {'success': True, 'path': filepath}
        except Exception as e:
            return {'success': False, 'error': str(e)}

    def open_file_dialog(self, file_types=None):
        global _main_window
        try:
            if not _main_window:
                return {'cancelled': True}

            default_filters = (
                'Projetos 2T Draw (*.2tdraw)',
                'Vetores SVG (*.svg)',
                'Imagens (*.png;*.jpg;*.jpeg)',
                'Todos os arquivos (*.*)'
            )
            filters = file_types if file_types else default_filters
            res = _main_window.create_file_dialog(
                dialog_type=webview.FileDialog.OPEN,
                file_types=filters
            )
            if not res:
                return {'cancelled': True}
            filepath = res[0] if isinstance(res, (list, tuple)) else res
            if not filepath or not os.path.exists(filepath):
                return {'cancelled': True}
            
            filename = os.path.basename(filepath)
            ext = os.path.splitext(filename)[1].lower()
            
            # Text formats (2tdraw, svg)
            if ext in ['.2tdraw', '.svg', '.json', '.xml']:
                with open(filepath, 'r', encoding='utf-8', errors='ignore') as f:
                    content = f.read()
                return {'success': True, 'path': filepath, 'filename': filename, 'ext': ext, 'type': 'text', 'content': content}
            else:
                # Binary formats (png, jpg, etc.)
                with open(filepath, 'rb') as f:
                    data = base64.b64encode(f.read()).decode('ascii')
                mime = 'image/png' if ext == '.png' else 'image/jpeg'
                data_url = f"data:{mime};base64,{data}"
                return {'success': True, 'path': filepath, 'filename': filename, 'ext': ext, 'type': 'binary', 'content': data_url}
        except Exception as e:
            return {'success': False, 'error': str(e)}

    def open_in_explorer(self, file_path):
        try:
            if os.path.exists(file_path):
                subprocess.Popen(f'explorer /select,"{os.path.normpath(file_path)}"')
                return True
            else:
                folder = os.path.dirname(file_path)
                if os.path.exists(folder):
                    subprocess.Popen(f'explorer "{os.path.normpath(folder)}"')
                    return True
        except Exception:
            pass
        return False

def main():
    global _main_window
    port = find_free_port()
    t = threading.Thread(target=start_server, args=(port,), daemon=True)
    t.start()
    start_mcp_control_server()

    url = f"http://127.0.0.1:{port}/index.html"
    
    # Try icon
    icon_path = os.path.join(base_path, 'logo.ico')
    if not os.path.exists(icon_path):
        icon_path = None

    api = DesktopApi()
    window = webview.create_window(
        title='2T Draw — Editor Gráfico Vetorial Profissional',
        url=url,
        width=1320,
        height=860,
        min_size=(900, 600),
        background_color='#121316',
        text_select=True,
        js_api=api
    )
    _main_window = window
    
    webview.start(gui='edgechromium', debug=False, icon=icon_path)

if __name__ == '__main__':
    main()
