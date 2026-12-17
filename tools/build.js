// Zero-dependency build: concat src modules into single offline dist/index.html
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const ORDER = ['config', 'rng', 'collide', 'save', 'spawn', 'logic',
               'particles', 'audio', 'render', 'main'];

// Bundle diet tokenizer: drops comments, blank lines, indentation and
// spaces around {}()[];, while preserving strings and regex literals
// verbatim. Newlines are kept (ASI safety). The concatenated bundle is
// syntax-checked with vm.Script before writing, so a tokenizer mistake
// fails the build instead of shipping broken code.
function slim(code) {
  let out = '';
  let i = 0;
  let prev = ''; // last significant emitted char (normal context)
  const regexAfter = '(=,:;!&|?{}[]+-*%<>^~';
  while (i < code.length) {
    const c = code[i];
    const next = code[i + 1] || '';
    if (c === '/' && next === '/') { // line comment
      while (i < code.length && code[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && next === '*') { // block comment
      i += 2;
      while (i < code.length && !(code[i] === '*' && code[i + 1] === '/')) i++;
      i += 2;
      if (out && !/[\s({[;,]$/.test(out)) out += ' ';
      continue;
    }
    if (c === "'" || c === '"' || c === '`') { // string verbatim
      let j = i + 1;
      while (j < code.length) {
        if (code[j] === '\\') { j += 2; continue; }
        if (code[j] === c) { j++; break; }
        j++;
      }
      out += code.slice(i, j);
      prev = c;
      i = j;
      continue;
    }
    if (c === '/' && (prev === '' || regexAfter.includes(prev) ||
        /(?:return|typeof|case|in|of|new|delete|void|instanceof)$/.test(out))) {
      // regex literal verbatim (handle escapes + character classes)
      let j = i + 1;
      let inClass = false;
      while (j < code.length) {
        const ch = code[j];
        if (ch === '\\') { j += 2; continue; }
        if (ch === '[') inClass = true;
        else if (ch === ']') inClass = false;
        else if (ch === '/' && !inClass) { j++; break; }
        else if (ch === '\n') break;
        j++;
      }
      while (j < code.length && /[a-z]/i.test(code[j])) j++; // flags
      out += code.slice(i, j);
      prev = '/';
      i = j;
      continue;
    }
    if (c === ' ' || c === '\t' || c === '\r') {
      // collapse runs; drop spaces around {}()[];,
      let j = i;
      while (j < code.length && (code[j] === ' ' || code[j] === '\t' || code[j] === '\r')) j++;
      const after = code[j] || '';
      const before = out[out.length - 1] || '';
      if (before && before !== '\n' && after && after !== '\n' &&
          !'{}()[];,'.includes(before) && !'{}()[];,'.includes(after)) out += ' ';
      i = j;
      continue;
    }
    if (c === '\n') {
      if (out && !out.endsWith('\n')) out += '\n';
      i++;
      continue;
    }
    out += c;
    prev = c;
    i++;
  }
  return out.split('\n').filter((ln) => ln.trim()).join('\n');
}

let js = '"use strict";\n';
for (const name of ORDER) {
  const file = path.join(root, 'src', name + '.js');
  const code = fs.readFileSync(file, 'utf8');
  new vm.Script(code, { filename: name + '.js' }); // syntax check
  js += '\n/* ===== ' + name + '.js ===== */\n' + slim(code) + '\n';
}
new vm.Script(js, { filename: 'bundle.js' });

const template = fs.readFileSync(path.join(root, 'src', 'index.html'), 'utf8');
if (!template.includes('/*__BARAAT_JS__*/')) throw new Error('template placeholder missing');
const html = template.replace('/*__BARAAT_JS__*/', () => js);

const external = html.match(/(?:src|href)\s*=\s*["']https?:\/\/[^"']+|url\(\s*https?:\/\//gi);
if (external) throw new Error('external references found: ' + external.join(', '));

const bytes = Buffer.byteLength(html, 'utf8');
const kb = (bytes / 1024).toFixed(1);
if (bytes > 250 * 1024) throw new Error('bundle too big: ' + kb + 'KB > 250KB');

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
const out = path.join(root, 'dist', 'index.html');
fs.writeFileSync(out, html);
console.log('built ' + out + ' — ' + kb + 'KB, self-contained, no external refs');
