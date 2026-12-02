const { app, BrowserWindow } = require('electron')
const { mkdtempSync, mkdirSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const assert = require('node:assert/strict')
const Database = require('better-sqlite3')

const EXPECTED_SHA256 = '67036ee49ee8f591fe8107e060bc63a9491d75e7a725285cc37fee46bff29d6b'
const EXPECTED_BYTES = 62394
const EXPECTED_NATURAL_WIDTH = 1200
const EXPECTED_NATURAL_HEIGHT = 800
const EXPECTED_ASPECT_RATIO = EXPECTED_NATURAL_WIDTH / EXPECTED_NATURAL_HEIGHT

// Run the real Electron host with a disposable database and song fixture.
const root = process.env.KARAOKE_PROJECT_ROOT
const fixture = mkdtempSync(join(tmpdir(), 'karaoke-champion-'))
mkdirSync(join(fixture, 'resources'))
mkdirSync(join(fixture, 'songs'))
app.setPath('userData', join(fixture, 'electron-data'))

const source = new Database(join(root, 'resources/db.sqlite'), { readonly: true })
const db = new Database(join(fixture, 'resources/db.sqlite'))
for (const { sql } of source
  .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
  .all()) {
  db.exec(sql)
}
source.close()
db.prepare('INSERT INTO config (key, value) VALUES (?, ?)').run('song_folder', join(fixture, 'songs'))
db.close()

writeFileSync(
  join(fixture, 'songs/Champion Fixture.txt'),
  'Champion Fixture\nTest Artist\nC\ntest\n\n# Couplet 1\nC       G\nLa la la\n'
)

process.chdir(fixture)
require(join(root, 'out/server/main.js'))

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const evaluate = (win, code) => win.webContents.executeJavaScript(code, true)

async function waitFor(win, expression, timeout = 15000) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    if (await evaluate(win, expression)) return
    await delay(75)
  }
  throw new Error(
    `Timed out waiting for: ${expression}; screen: ${await evaluate(win, 'document.body.innerText.slice(0, 1500)')}`
  )
}

async function settleDialogs(win) {
  await evaluate(
    win,
    'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))'
  )
  await evaluate(
    win,
    `Promise.all(document.getAnimations().filter(a => a.effect?.getComputedTiming().endTime < 1000).map(a => a.finished.catch(() => {})))`
  )
}

async function key(win, keyCode) {
  if (keyCode !== 'Escape') await evaluate(win, 'document.activeElement?.blur()')
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode })
  win.webContents.sendInputEvent({ type: 'keyUp', keyCode })
  await delay(80)
  await settleDialogs(win)
}

async function clickText(win, text) {
  await settleDialogs(win)
  await evaluate(
    win,
    `(() => {
      const el = [...document.querySelectorAll('button,a,[cmdk-item]')].find(
        el => el.textContent.replace(/^[^\\p{L}\\p{N}]+/u, '').trim() === ${JSON.stringify(text)}
      );
      if (!el) throw new Error('Missing control: ' + ${JSON.stringify(text)});
      el.click();
    })()`
  )
}

async function fill(win, selector, value) {
  await evaluate(
    win,
    `(() => {
      const input = document.querySelector(${JSON.stringify(selector)});
      if (!input) throw new Error('Missing input: ' + ${JSON.stringify(selector)});
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)});
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`
  )
}

async function run() {
  await app.whenReady()
  while (!BrowserWindow.getAllWindows().length) await delay(20)
  const admin = BrowserWindow.getAllWindows()[0]
  admin.webContents.setBackgroundThrottling(false)
  admin.webContents.on('console-message', (_, level, message) => {
    if (level >= 3) console.error('Renderer:', message)
  })

  // 1. Open admin session and launch a song
  await waitFor(admin, `!!document.querySelector('a[href="/new"]')`)
  await clickText(admin, 'Ouvrir une session')
  await waitFor(admin, `!!document.querySelector('input[name="password"]')`)
  await fill(admin, 'input[name="password"]', 'Ab=G#')
  await clickText(admin, 'Ouvrir une session')
  await waitFor(admin, `location.pathname === '/session' && !!document.querySelector('[cmdk-item]')`)
  await clickText(admin, 'Test Artist - Champion Fixture')
  await clickText(admin, 'Lancer la chanson (⏎)')
  await waitFor(admin, `!!document.getElementById('scroll-container')`)

  // 2. Open Settings popover and click the FlexModal trigger
  await key(admin, 's')
  await waitFor(admin, `document.body.innerText.includes('Scroll musicien')`)
  await evaluate(
    admin,
    `(() => {
      const btn = [...document.querySelectorAll('button')].find(
        el => /Catalogue.*chansons|^Stats$/i.test(el.textContent.replace(/^[^\\p{L}\\p{N}]+/u, '').trim())
      );
      if (!btn) throw new Error('Missing FlexModal trigger button in SettingsPanel');
      const rect = btn.getBoundingClientRect();
      if (rect.width < 20 || rect.height < 15) {
        throw new Error('FlexModal trigger button is collapsed: ' + JSON.stringify({ width: rect.width, height: rect.height }));
      }
      btn.click();
    })()`
  )

  // 3. Wait for the modal and image to render and finish animations
  await waitFor(admin, `!!document.querySelector('[role="dialog"] img[alt="#flex"]')`)
  await waitFor(
    admin,
    `(() => {
      const img = document.querySelector('[role="dialog"] img[alt="#flex"]');
      return !!img && img.complete && img.naturalWidth > 0;
    })()`
  )
  await settleDialogs(admin)
  await delay(200)

  // 4. Inspect rendered DOM, served bytes, styles, geometry, and occlusion
  const report = await evaluate(
    admin,
    `(async () => {
      const imgs = [...document.querySelectorAll('[role="dialog"] img[alt="#flex"]')];
      if (imgs.length !== 1) throw new Error('Expected exactly 1 img[alt="#flex"], found ' + imgs.length);
      const img = imgs[0];
      const rect = img.getBoundingClientRect();

      // Hash the exact bytes served to the browser
      const response = await fetch(img.currentSrc || img.src);
      if (!response.ok) throw new Error('Failed to fetch img src: ' + response.status);
      const buffer = await response.arrayBuffer();
      const digest = await crypto.subtle.digest('SHA-256', buffer);
      const sha256 = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');

      // Check computed styles on <img> and every ancestor
      const imgStyle = getComputedStyle(img);
      const ancestors = [];
      for (let el = img.parentElement; el; el = el.parentElement) {
        const s = getComputedStyle(el);
        ancestors.push({
          tag: el.tagName,
          display: s.display,
          visibility: s.visibility,
          opacity: Number(s.opacity),
          filter: s.filter,
          clipPath: s.clipPath,
          mixBlendMode: s.mixBlendMode
        });
      }

      // Hit-test 5 interior points to confirm nothing covers or occludes the image
      const points = [
        [0.5, 0.5],
        [0.25, 0.25],
        [0.75, 0.25],
        [0.25, 0.75],
        [0.75, 0.75]
      ];
      const hitResults = points.map(([px, py]) => {
        const x = rect.left + rect.width * px;
        const y = rect.top + rect.height * py;
        const topEl = document.elementFromPoint(x, y);
        return { x: Math.round(x), y: Math.round(y), hitImg: topEl === img, tag: topEl?.tagName ?? null };
      });

      return {
        bytes: buffer.byteLength,
        sha256,
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight,
        rect: {
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height
        },
        viewport: { width: window.innerWidth, height: window.innerHeight },
        imgStyle: {
          display: imgStyle.display,
          visibility: imgStyle.visibility,
          opacity: Number(imgStyle.opacity),
          filter: imgStyle.filter,
          clipPath: imgStyle.clipPath,
          transform: imgStyle.transform,
          mixBlendMode: imgStyle.mixBlendMode,
          objectFit: imgStyle.objectFit
        },
        ancestors,
        hitResults
      };
    })()`
  )

  // Assert exact served asset identity
  assert.equal(report.bytes, EXPECTED_BYTES, 'Served le_champion.webp byte length changed')
  assert.equal(report.sha256, EXPECTED_SHA256, 'Served le_champion.webp SHA-256 changed')
  assert.equal(report.naturalWidth, EXPECTED_NATURAL_WIDTH, 'naturalWidth changed')
  assert.equal(report.naturalHeight, EXPECTED_NATURAL_HEIGHT, 'naturalHeight changed')

  // Assert rendered size and aspect ratio
  assert.ok(report.rect.width > 100, `Rendered width must be > 100px, got ${report.rect.width}`)
  assert.ok(report.rect.height > 100, `Rendered height must be > 100px, got ${report.rect.height}`)
  const minExpectedWidth = Math.max(200, report.viewport.width * 0.45)
  assert.ok(
    report.rect.width >= minExpectedWidth && report.rect.height >= 130,
    `Rendered size shrank unexpectedly: ${Math.round(report.rect.width)}x${Math.round(report.rect.height)} (expected width >= ${Math.round(minExpectedWidth)})`
  )
  const renderedRatio = report.rect.width / report.rect.height
  assert.ok(
    Math.abs(renderedRatio - EXPECTED_ASPECT_RATIO) <= 0.08,
    `Rendered aspect ratio distorted: expected ~${EXPECTED_ASPECT_RATIO}, got ${renderedRatio.toFixed(3)}`
  )

  // Assert on-screen placement inside viewport
  assert.ok(report.rect.left >= 0 && report.rect.top >= 0, `Image positioned off-screen: ${JSON.stringify(report.rect)}`)
  assert.ok(
    report.rect.right <= report.viewport.width && report.rect.bottom <= report.viewport.height,
    `Image overflows viewport: rect=${JSON.stringify(report.rect)}, viewport=${JSON.stringify(report.viewport)}`
  )

  // Assert unobstructed CSS styles on <img>
  assert.notEqual(report.imgStyle.display, 'none', 'img display is none')
  assert.equal(report.imgStyle.visibility, 'visible', 'img visibility is not visible')
  assert.equal(report.imgStyle.opacity, 1, 'img opacity is not 1')
  assert.equal(report.imgStyle.filter, 'none', 'img has a CSS filter applied')
  assert.equal(report.imgStyle.clipPath, 'none', 'img has a clip-path applied')
  assert.equal(report.imgStyle.transform, 'none', 'img has a CSS transform applied')
  assert.equal(report.imgStyle.mixBlendMode, 'normal', 'img has a non-normal mix-blend-mode')

  // Assert unobstructed CSS styles on all ancestors
  for (const anc of report.ancestors) {
    assert.notEqual(anc.display, 'none', `Ancestor ${anc.tag} has display: none`)
    assert.equal(anc.visibility, 'visible', `Ancestor ${anc.tag} is not visible`)
    assert.equal(anc.opacity, 1, `Ancestor ${anc.tag} has opacity ${anc.opacity}`)
    assert.equal(anc.filter, 'none', `Ancestor ${anc.tag} has filter ${anc.filter}`)
    assert.equal(anc.clipPath, 'none', `Ancestor ${anc.tag} has clip-path ${anc.clipPath}`)
    assert.equal(anc.mixBlendMode, 'normal', `Ancestor ${anc.tag} has mix-blend-mode ${anc.mixBlendMode}`)
  }

  // Assert no element covers or occludes the image
  for (const hit of report.hitResults) {
    assert.equal(
      hit.hitImg,
      true,
      `Image occluded at (${hit.x}, ${hit.y}) by <${hit.tag}>`
    )
  }

  // Assert actual composited pixels on screen are non-uniform (not blanked/painted over)
  const capture = await admin.webContents.capturePage({
    x: Math.round(report.rect.left),
    y: Math.round(report.rect.top),
    width: Math.round(report.rect.width),
    height: Math.round(report.rect.height)
  })
  const bitmap = capture.toBitmap()
  assert.ok(bitmap.length > 0, 'Captured image bitmap is empty')
  const distinctSamples = new Set()
  const step = Math.max(4, Math.floor(bitmap.length / 4 / 2000) * 4)
  for (let i = 0; i < bitmap.length - 3; i += step) {
    distinctSamples.add(`${bitmap[i] >> 4},${bitmap[i + 1] >> 4},${bitmap[i + 2] >> 4}`)
  }
  assert.ok(
    distinctSamples.size >= 20,
    `Captured pixels look flat/blank (only ${distinctSamples.size} distinct color buckets)`
  )

  console.log(
    `✅ PASS Electron runtime le_champion.webp check (${Math.round(report.rect.width)}x${Math.round(report.rect.height)}px, ${distinctSamples.size} color buckets, SHA-256 verified)`
  )
}

run()
  .then(() => app.exit(0))
  .catch((error) => {
    console.error('❌ Electron runtime le_champion.webp check FAILED:', error)
    app.exit(1)
  })
