// Zero-dependency build: concat src modules into single offline dist/index.html
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const ORDER = ['config', 'rng', 'collide', 'save', 'spawn', 'logic',
               'particles', 'audio', 'render', 'main'];

let js = '"use strict";\n';
for (const name of ORDER) {
  const file = path.join(root, 'src', name + '.js');
  const code = fs.readFileSync(file, 'utf8');
  new vm.Script(code, { filename: name + '.js' }); // syntax check
  js += '\n/* ===== ' + name + '.js ===== */\n' + code + '\n';
}
new vm.Script(js, { filename: 'bundle.js' });

const template = fs.readFileSync(path.join(root, 'src', 'index.html'), 'utf8');
if (!template.includes('/*__BARAAT_JS__*/')) throw new Error('template placeholder missing');
const html = template.replace('/*__BARAAT_JS__*/', () => js);

const external = html.match(/(?:src|href)\s*=\s*["']https?:\/\/[^"']+|url\(\s*https?:\/\//gi);
if (external) throw new Error('external references found: ' + external.join(', '));

const bytes = Buffer.byteLength(html, 'utf8');
const kb = (bytes / 1024).toFixed(1);
if (bytes > 200 * 1024) throw new Error('bundle too big: ' + kb + 'KB > 200KB');

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
const out = path.join(root, 'dist', 'index.html');
fs.writeFileSync(out, html);
console.log('built ' + out + ' — ' + kb + 'KB, self-contained, no external refs');
