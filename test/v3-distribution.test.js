'use strict';
/* V3 contract tests (Phase 4): distribution files (PWA manifest/icon/SW,
   GitHub Pages workflow, store/reel docs) + a tutorial regression
   spot-check so the v3 work cannot silently break first-run onboarding.
   String checks only — no yaml dependency. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { BR, freshRun, stepFor } = require('./load-br');

const ROOT = path.join(__dirname, '..');
function read(rel) {
  const file = path.join(ROOT, rel);
  assert.ok(fs.existsSync(file), `${rel} missing (V3 CONTRACT distribution files)`);
  return fs.readFileSync(file, 'utf8');
}

test('v3 dist: manifest.webmanifest parses with required PWA fields, local icons', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.ok(/baraat/i.test(manifest.name || ''), 'manifest name');
  assert.ok(manifest.short_name, 'short_name');
  assert.ok(manifest.start_url, 'start_url');
  assert.ok(['standalone', 'fullscreen', 'minimal-ui'].includes(manifest.display),
    `display installable, got ${manifest.display}`);
  assert.ok(manifest.theme_color && manifest.background_color, 'theme/background colors');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 1, 'icons');
  for (const icon of manifest.icons) {
    assert.ok(!/^https?:\/\//i.test(icon.src), `icon is local: ${icon.src}`);
    assert.ok(fs.existsSync(path.join(ROOT, icon.src)),
      `icon file exists: ${icon.src}`);
  }
  assert.ok(!/https?:\/\//i.test(JSON.stringify(manifest)),
    'no external URLs anywhere in the manifest');
});

test('v3 dist: icon.svg exists, is an SVG, and references nothing external', () => {
  const svg = read('icon.svg');
  assert.ok(/<svg[\s>]/.test(svg), 'svg root element');
  assert.ok(/viewBox\s*=/.test(svg), 'viewBox for scaling/maskable use');
  // xmlns="http://www.w3.org/2000/svg" is a namespace, not a fetch; any
  // other http(s) reference (href/src/url/@import/<image>) is external.
  const stripped = svg.replace(/xmlns(?::\w+)?\s*=\s*"[^"]*"/g, '');
  assert.ok(!/https?:\/\//i.test(stripped), 'no external http(s) refs in icon');
  assert.ok(!/<image[\s>]|@import|url\s*\(/i.test(svg),
    'no embedded external image/font refs in icon');
});

test('v3 dist: sw.js is cache-first with a versioned cache and no http URLs', () => {
  const sw = read('sw.js');
  assert.ok(!/https?:\/\//i.test(sw), 'no http(s) URLs in service worker');
  assert.ok(/caches\.open\s*\(/.test(sw), 'opens a cache');
  assert.ok(/addEventListener\(\s*['"]fetch['"]/.test(sw), 'fetch handler');
  assert.ok(/caches\.match\s*\(/.test(sw), 'cache-first lookup');
  assert.ok(/addEventListener\(\s*['"]install['"]/.test(sw), 'install handler');
  assert.ok(/addEventListener\(\s*['"]activate['"]/.test(sw), 'activate handler');
  const versioned = /['"][^'"]*(?:v\d+|version)[^'"]*['"]/i.test(sw) &&
    /cache/i.test(sw);
  assert.ok(versioned, 'cache name is versioned (bumpable per release)');
  assert.ok(/index\.html/.test(sw), 'precaches the game shell');
});

test('v3 dist: pages.yml builds, copies PWA files into dist, deploys Pages', () => {
  const yml = read('.github/workflows/pages.yml');
  assert.ok(/actions\/checkout@/.test(yml), 'checkout step');
  assert.ok(/node\s+tools\/build\.js|npm\s+run\s+build/.test(yml),
    'build step runs the bundle build');
  assert.ok(/manifest\.webmanifest/.test(yml) && /icon\.svg/.test(yml) &&
    /sw\.js/.test(yml), 'PWA files named in the workflow');
  assert.ok(/(cp|copy)[^\n]*dist/.test(yml), 'PWA files copied into dist');
  assert.ok(/upload-pages-artifact@/.test(yml), 'uploads Pages artifact');
  assert.ok(/deploy-pages@/.test(yml), 'deploys to GitHub Pages');
  assert.ok(/pages:\s*write/.test(yml), 'pages write permission');
});

test('v3 dist: store listing and reel kit docs exist with substance', () => {
  for (const rel of ['docs/STORE-LISTING.md', 'docs/REEL-KIT.md']) {
    const doc = read(rel);
    assert.ok(doc.trim().length > 400, `${rel} has real content (${doc.length} chars)`);
    assert.ok(/baraat/i.test(doc), `${rel} is about Baraat Run`);
  }
});

// ---------- regression: tutorial still onboards (v3 must not break it) ----------

test('v3 regression: tutorial sim joins early and banks around 35s', (t) => {
  const { state } = freshRun({ tutorial: true });
  let joinedAt = null;
  let bankedAt = null;
  const input = (s) => {
    let best = null;
    for (const e of s.entities) {
      if (e.type === 'dancer' && !e.taken && e.y > s.player.y - 20 &&
          e.y < s.player.y + 500 && (!best || e.y < best.y)) best = e;
    }
    return { targetX: best ? best.x : BR.CONFIG.W / 2 };
  };
  stepFor(state, 50, input, (s) => {
    if (joinedAt === null && s.stats.joined >= 1) joinedAt = s.time;
    if (bankedAt === null && s.player.venues >= 1) bankedAt = s.time;
    return bankedAt !== null && s.time > bankedAt + 1;
  });
  t.diagnostic(`joinedAt=${joinedAt && joinedAt.toFixed(1)}s ` +
    `bankedAt=${bankedAt && bankedAt.toFixed(1)}s banked=${state.player.banked}`);
  assert.ok(joinedAt !== null && joinedAt <= 6,
    `first dancer joined by ${joinedAt && joinedAt.toFixed(1)}s`);
  assert.ok(bankedAt !== null && bankedAt >= 25 && bankedAt <= 45,
    `first venue banked at ${bankedAt && bankedAt.toFixed(1)}s (spec ~35s)`);
  assert.ok(state.player.banked >= 1, 'dancers banked in tutorial');
  assert.equal(state.mode, 'playing', 'cannot die during tutorial minute');
});
