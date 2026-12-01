// Syntax check, and a guard that every script the page loads is also cached for offline use and deployed.
const fs = require('fs'), path = require('path'), assert = require('assert'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
const scripts = [...read('index.html').matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
const src = fs.readdirSync(path.join(root, 'src')).map(f => 'src/' + f);
for (const f of [...src, 'i18n.js', 'voice.js', 'sw.js', 'config.js']) execFileSync(process.execPath, ['--check', path.join(root, f)], { stdio: 'inherit' });
const self = { addEventListener() {} };
const shell = new Function('self', read('sw.js') + '; return SHELL;')(self);
assert.deepStrictEqual(src.filter(f => !scripts.includes(f)), [], 'every file in src/ is loaded by index.html');
assert.deepStrictEqual(scripts.filter(f => !shell.includes(f)), [], 'every script is cached by the service worker');
assert.deepStrictEqual(shell.filter(f => f !== './' && !fs.existsSync(path.join(root, f))), [], 'every cached file exists');
const deploy = read('.github/workflows/ci.yml').match(/cp -r ([\s\S]*?)_site\//)[1].split(/[\s\\]+/).filter(Boolean);
assert.deepStrictEqual(shell.filter(f => f !== './' && f !== 'config.js' && !deploy.includes(f.split('/')[0])), [], 'every cached file is deployed');
for (const page of ['about.html', 'privacy.html', 'pages.css']) assert(deploy.includes(page) && fs.existsSync(path.join(root, page)), page + ' exists and is deployed');
for (const page of ['index.html', 'about.html']) assert(/<meta name="google-site-verification" content="[\w-]{20,}" \/>/.test(read(page).split('</head>')[0]), page + ' keeps the Google ownership tag: removing it undoes the verification');
console.log(`check passed: ${scripts.length} scripts, ${shell.length} cached files`);
