// Server multiplayer Misi Satelit BRIN: menyajikan public/index.html dan menyiarkan posisi/skor pemain via WebSocket.
const http = require('http'), fs = require('fs'), path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000, MAX = 100;
const html = fs.readFileSync(path.join(__dirname, 'public', 'index.html'));

const server = http.createServer((req, res) => {
  if (req.url === '/healthz') { res.end('ok'); return; }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
});

const wss = new WebSocketServer({ server, maxPayload: 1024 });
let nextId = 1;
const players = new Map(), dirty = new Set(), left = [];

const num = (v, a, b, d) => (typeof v === 'number' && isFinite(v) ? Math.min(b, Math.max(a, v)) : d);
function clean(d) {
  if (!d || typeof d !== 'object') return null;
  return {
    x: Math.round(num(d.x, 0, 1600, 800)), y: Math.round(num(d.y, 0, 1000, 400)),
    f: d.f < 0 ? -1 : 1, c: num(d.c | 0, 0, 7, 0), k: num(d.k | 0, 0, 3, 0),
    n: String(d.n || '').replace(/[\u0000-\u001f<>]/g, '').slice(0, 12),
    s: num(d.s | 0, 0, 100, 0), d: num(d.d | 0, 0, 10, 0)
  };
}
function broadcast(o) {
  const s = JSON.stringify(o);
  for (const c of wss.clients) if (c.readyState === 1) c.send(s);
}

wss.on('connection', ws => {
  if (wss.clients.size > MAX) { ws.send(JSON.stringify({ t: 'full' })); ws.close(); return; }
  const id = String(nextId++);
  ws.n = 0;
  ws.send(JSON.stringify({ t: 's', id, d: Object.fromEntries(players) }));
  ws.on('message', raw => {
    if (ws.n++ > 25) return; // batas ±25 pesan/detik per pemain
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || m.t !== 'p') return;
    const p = clean(m.d); if (!p) return;
    players.set(id, p); dirty.add(id);
  });
  ws.on('close', () => { if (players.delete(id)) { dirty.delete(id); left.push(id); } });
  ws.on('error', () => {});
});

setInterval(() => { for (const c of wss.clients) c.n = 0; }, 1000);
setInterval(() => { for (const c of wss.clients) if (c.readyState === 1) c.ping(); }, 25000);
setInterval(() => {
  if (left.length) broadcast({ t: 'l', ids: left.splice(0) });
  if (dirty.size) {
    const d = {}; for (const id of dirty) d[id] = players.get(id);
    dirty.clear(); broadcast({ t: 'u', d });
  }
}, 120);

server.listen(PORT, () => console.log('Misi Satelit BRIN berjalan di port ' + PORT));
