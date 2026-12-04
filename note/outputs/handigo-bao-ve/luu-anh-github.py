from http.server import BaseHTTPRequestHandler,HTTPServer
from pathlib import Path
import base64,json,re
out=Path(r'C:/Users/Dell/Desktop/FPT FA26/DATN-SEP490/Handigo-Platform/note/outputs/handigo-bao-ve/')
class Bridge(BaseHTTPRequestHandler):
 def do_GET(self):
  html='''<!doctype html><meta charset=utf-8><title>Handigo screenshots</title>
  <h1>Save GitHub screenshot</h1><label>Screenshot data<textarea id="capture"></textarea></label>
  <button id="save">Save screenshot</button><output id="status"></output>
  <script>document.querySelector('#save').onclick=async()=>{let a=document.querySelector('textarea'); const b=JSON.parse(a.value);const r=await fetch('/',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});document.querySelector('output').textContent=await r.text(); a.value='';};</script>'''
  self.send_response(200); self.send_header('Content-Type','text/html; charset=utf-8'); self.end_headers(); self.wfile.write(html.encode())
 def do_POST(self):
  try:
   assert self.headers.get('Origin')=='http://127.0.0.1:46819'
   size=int(self.headers['Content-Length']); assert 0<size<2500000
   payload=json.loads(self.rfile.read(size)); key=payload['name']
   assert key in {'repository','backend','web','mobile','backend-code','web-code','mobile-code'}
   body=base64.b64decode(payload['bytes'],validate=True); assert body[:2]==bytes.fromhex('ffd8')
   (out/f'github-{key}.jpg').write_bytes(body)
   msg=f'Saved {key}'
  except Exception as e:
   self.send_response(400); self.end_headers(); self.wfile.write(b'Invalid screenshot'); return
  self.send_response(200);self.end_headers();self.wfile.write(msg.encode())
HTTPServer(('127.0.0.1',46819),Bridge).serve_forever()
