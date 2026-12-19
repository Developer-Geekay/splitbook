// Tiny static server for local dev and tests: `node tests/serve.js [port]`
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
exports.start = (port = 0, dir = root) => new Promise(res => {
  const s = http.createServer((q, r) => {
    let p = path.normalize(decodeURIComponent(q.url.split('?')[0])).replace(/^(\.\.[/\\])+/, '');
    if (p.endsWith('/') || p.endsWith(path.sep)) p += 'index.html';   // normalize() turns "/" into "\" on Windows
    const f = path.join(dir, p);
    const secret = path.relative(dir, f).split(path.sep).some(x => x.startsWith('.') || x.toLowerCase() === 'sample_data');   // the server is reachable on the local network
    if (secret || !f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end('not found'); }
    r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
  }).listen(port, () => res(s));
});
if (require.main === module) exports.start(+process.argv[2] || 8080).then(s => console.log('http://localhost:' + s.address().port));
