// Zero-dependency build: concat src modules into single offline dist/index.html
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const ORDER = ['config', 'rng', 'collide', 'save', 'meta', 'spawn', 'logic',
               'particles', 'dholloop', 'audio', 'render', 'main'];

// Bundle diet tokenizer: drops comments, blank lines, indentation and
// spaces around {}()[];, while preserving strings and regex literals
// verbatim. Newlines are kept (ASI safety). The concatenated bundle is
// syntax-checked with vm.Script before writing, so a tokenizer mistake
// fails the build instead of shipping broken code.
function slim(code) {
  let out = '';
  let i = 0;
  let prev = ''; // last significant emitted char (normal context)
  // NOTE: ']' and '}' deliberately absent — division after arr[i] or a
  // block/object must not be misread as a regex literal (pass-3 finding).
  const regexAfter = '(=,:;!&|?{[(+-*%<>^~';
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
        /(?:^|[^A-Za-z0-9_$])(?:return|typeof|case|in|of|new|delete|void|instanceof)$/.test(out))) {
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
      // Drop space around operators too, except where merging would
      // change meaning: ++/--, // or /*, digit-dot (1 .toString).
      var ops = '{}()[];,=<>!&|?:.+-*/%';
      var danger = (before === after && '+-'.includes(before)) ||
        (before === '/' && '/*'.includes(after)) ||
        (/[0-9]/.test(before) && after === '.') ||
        (before === '.' && /[0-9]/.test(after));
      if (before && before !== '\n' && after && after !== '\n' && !danger &&
          !ops.includes(before) && !ops.includes(after)) out += ' ';
      i = j;
      continue;
    }
    if (c === '\n') {
      if (out && !out.endsWith('\n')) out += '\n';
      i++;
      continue;
    }
    if (/[A-Za-z_$]/.test(c)) { // identifier: bundle-only shorthands
      let j = i + 1;
      while (j < code.length && /[A-Za-z0-9_$]/.test(code[j])) j++;
      const word = code.slice(i, j);
      // globalThis.BR -> __BR (alias declared in bundle header; a plain
      // BR alias would break render.js, which declares its own var BR).
      if (word === 'globalThis' && code.startsWith('.BR', j) &&
          !/[A-Za-z0-9_$]/.test(code[j + 3] || '')) {
        out += '__BR'; prev = 'R'; i = j + 3; continue;
      }
      const SHORT = { true: '!0', false: '!1', undefined: 'void 0' };
      if (SHORT[word] && prev !== '.') {
        // Skip object keys/labels (next ':'), shorthand/destructuring
        // bindings ({undefined}, {undefined=1}) and declarations.
        let k = j;
        while (k < code.length && (code[k] === ' ' || code[k] === '\t')) k++;
        const after = code[k] || '';
        const decl = /(?:^|[^A-Za-z0-9_$])(?:var|let|const|function|class|catch) ?$/.test(out.slice(-12));
        const binding = (prev === '{' || prev === ',') &&
          (after === '}' || after === ',' ||
           (after === '=' && code[k + 1] !== '=' && code[k + 1] !== '>'));
        if (!decl && !binding && after !== ':') {
          out += SHORT[word]; prev = '0'; i = j; continue;
        }
      }
      out += word; prev = word[word.length - 1]; i = j; continue;
    }
    out += c;
    prev = c;
    i++;
  }
  // Join lines where ASI cannot bite: previous line ends with a
  // statement/continuation punctuation, or next line plainly continues
  // the expression. Everything else keeps its newline.
  const lines = out.split('\n').filter((ln) => ln.trim());
  let joined = lines[0] || '';
  for (let n = 1; n < lines.length; n++) {
    const prevLn = lines[n - 1], ln = lines[n];
    const lastCh = prevLn[prevLn.length - 1], firstCh = ln[0];
    const safe = ';{,(['.includes(lastCh) ||
      ('].}),;:'.includes(firstCh) && !prevLn.endsWith('++') && !prevLn.endsWith('--'));
    joined += (safe ? '' : '\n') + ln;
  }
  return joined;
}

let js = '"use strict";var __BR=globalThis.BR=globalThis.BR||{};\n';
const sizes = [];
for (const name of ORDER) {
  const file = path.join(root, 'src', name + '.js');
  const code = fs.readFileSync(file, 'utf8');
  new vm.Script(code, { filename: name + '.js' }); // syntax check
  // Browser bundle: drop the Node module.exports guard (tests load src
  // directly) and inner 'use strict' directives (bundle is strict).
  const part = slim(code)
    .replace(/if\(typeof module!==['"]undefined['"]&&module\.exports\)module\.exports=[A-Za-z_$][\w$]*;/g, '')
    .replace(/(^|[;{])['"]use strict['"];/g, '$1');
  sizes.push(name + ' ' + (Buffer.byteLength(part) / 1024).toFixed(1) + 'KB');
  js += part + '\n';
}
if (process.argv.includes('--sizes')) console.log('modules: ' + sizes.join(' · '));
new vm.Script(js, { filename: 'bundle.js' });

const template = fs.readFileSync(path.join(root, 'src', 'index.html'), 'utf8');
if (!template.includes('/*__BARAAT_JS__*/')) throw new Error('template placeholder missing');
const slimTemplate = template
  .replace(/<style>([\s\S]*?)<\/style>/, (m, css) =>
    '<style>' + css.replace(/\s+/g, ' ').replace(/ ?([{}:;,]) ?/g, '$1').trim() + '</style>')
  .replace(/>\s+</g, '><');
const html = slimTemplate.replace('/*__BARAAT_JS__*/', () => js);

const external = html.match(/(?:src|href)\s*=\s*["']https?:\/\/[^"']+|url\(\s*https?:\/\//gi);
if (external) throw new Error('external references found: ' + external.join(', '));

const bytes = Buffer.byteLength(html, 'utf8');
const kb = (bytes / 1024).toFixed(1);
if (bytes > 450 * 1024) throw new Error('bundle too big: ' + kb + 'KB > 450KB');

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
const out = path.join(root, 'dist', 'index.html');
fs.writeFileSync(out, html);
console.log('built ' + out + ' — ' + kb + 'KB, self-contained, no external refs');
