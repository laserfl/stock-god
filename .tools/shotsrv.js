const http = require('http');
const fs = require('fs');
const path = require('path');
const OUT = process.argv[2] || path.join(__dirname, '..', 'docs', 'ui-preview-0.8.1');

http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  if (req.method === 'OPTIONS') return res.end('ok');
  let body = '';
  req.on('data', c => { body += c; });
  req.on('end', () => {
    const m = /^data:image\/png;base64,(.+)$/.exec(body);
    if (!m) { res.statusCode = 400; return res.end('bad'); }
    const name = (req.url.split('?')[1] || 'shot') .replace(/[^\w.-]/g, '') + '.png';
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, name), Buffer.from(m[1], 'base64'));
    res.end('saved ' + name);
  });
}).listen(8099, () => console.log('shot server on 8099 ->', OUT));
