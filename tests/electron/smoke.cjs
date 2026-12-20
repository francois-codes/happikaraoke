const { app, BrowserWindow } = require('electron')
const { copyFileSync, existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const assert = require('node:assert/strict')
const Database = require('better-sqlite3')

// Run the real main process and React screens with a disposable database and songs.
const root = process.env.KARAOKE_PROJECT_ROOT
const fixture = mkdtempSync(join(tmpdir(), 'karaoke-electron-'))
mkdirSync(join(fixture, 'resources'))
mkdirSync(join(fixture, 'songs'))
app.setPath('userData', join(fixture, 'electron-data'))
const source = new Database(join(root, 'resources/db.sqlite'), { readonly: true })
const db = new Database(join(fixture, 'resources/db.sqlite'))
for (const { sql } of source.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()) {
  db.exec(sql)
}
source.close()
db.prepare('INSERT INTO config (key, value) VALUES (?, ?)').run('song_folder', join(fixture, 'songs'))
for (const [id, date, songs] of [[1, '2026-01-01T12:00:00Z', 6], [2, '2026-02-01T12:00:00Z', 6], [3, '2026-03-01T12:00:00Z', 3]]) {
  db.prepare('INSERT INTO session (id, sessionDate, closed) VALUES (?, ?, 1)').run(id, date)
  for (let i = 0; i < songs; i++) {
    db.prepare('INSERT INTO session_log (song, timestamp, sessionId) VALUES (?, ?, ?)').run(`Song ${i}`, date, id)
  }
}
const sections = Array.from({ length: 12 }, (_, i) =>
  `# Section ${i + 1}\n` + Array.from({ length: 12 }, (_, j) => `C       G       Am\nSing this line ${j + 1} in section ${i + 1}`).join('\n')
).join('\n\n')
writeFileSync(join(fixture, 'songs/Smoke Song.txt'), `Smoke Song\nTest Artist\nC\ntest\n\n${sections}`)
writeFileSync(join(fixture, 'songs/Second Song.txt'), `Second Song\nTest Artist\nC\ntest\n\n${sections.replaceAll('Section', 'Verse')}`)
// Cover images: 1x1 PNGs, listed in Finder order (b-red, Image 2 green); a text file is ignored.
mkdirSync(join(fixture, 'songs/images'))
const png = (hex) => Buffer.from(hex, 'hex')
writeFileSync(join(fixture, 'songs/images/b-red.png'), png('89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c63b82327070002f2011973440bcb0000000049454e44ae426082'))
writeFileSync(join(fixture, 'songs/images/Image 2.png'), png('89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c63905b60030001da00fb5c11a2170000000049454e44ae426082'))
writeFileSync(join(fixture, 'songs/images/notes.txt'), 'not an image')
const stanza = (n) => Array.from({ length: 3 }, (_, j) => `C       G       Am\nColour line ${j + 1} of block ${n}`).join('\n')
writeFileSync(join(fixture, 'songs/Colour Song.txt'), `Colour Song\nTest Artist\nC\ntest\n\n` + [
  `# Intro\n| C | G | Am | F |`,
  `# Couplet 1\n${stanza(1)}\nC                  G\n(Backing vocals) lead line answers\n\n${stanza(2)}`,
  `# Pre-Chorus\n${stanza(3)}`,
  `[Refrain]\n${stanza(4)}\nC       G\n(Everybody sings this whole line)`,
  `# Mystery part\n${stanza(5)}`,
  `# Pont\n${stanza(6)}`,
  `# Solo\n| C | G | Am | F |`,
  `# Outro\n${stanza(7)}`
].join('\n\n'))
// Mesure à cheval: `->` carries on to the next part, `(Eb)` is a held chord (not played again).
writeFileSync(join(fixture, 'songs/Cheval Song.txt'), `Cheval Song\nTest Artist\nEb\ntest\n\n` + [
  `# Couplet 1\n| Cm               | Ab\nOn enchaine sur la suite\n                | Eb  ->\n  Vous comprenez`,
  `[Interlude]\n  (Eb) Bb/Eb   | Ab/Eb   Eb   |\n\n| Eb   Bb/Eb   | Ab/Eb   Eb   |`,
  `# Fin cheval\n| Eb |`
].join('\n\n'))
const realSong = join(root, 'songs-library/David Bowie - Space Oddity.txt')
if (existsSync(realSong)) copyFileSync(realSong, join(fixture, 'songs/David Bowie - Space Oddity.txt'))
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
  throw new Error(`Timed out: ${expression}; screen: ${await evaluate(win, 'document.body.innerText.slice(0, 1500)')}`)
}
async function key(win, keyCode) {
  if (keyCode !== 'Escape') await evaluate(win, 'document.activeElement?.blur()')
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode })
  win.webContents.sendInputEvent({ type: 'keyUp', keyCode })
  await delay(80)
  await settleDialogs(win)
}
async function settleDialogs(win) {
  await evaluate(win, `new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`)
  await evaluate(win, `Promise.all(document.getAnimations().filter(animation =>
    animation.effect?.getComputedTiming().endTime < 1000
  ).map(animation => animation.finished.catch(() => {})))`)
}
async function openSettings(win, marker = 'Scroll musicien') {
  if (!await evaluate(win, `document.body.innerText.includes(${JSON.stringify(marker)})`)) {
    await key(win, 's')
  }
  await waitFor(win, `document.body.innerText.includes(${JSON.stringify(marker)})`)
}
async function clickText(win, text) {
  await settleDialogs(win)
  await evaluate(win, `(() => {
    const el = [...document.querySelectorAll('button,a,[cmdk-item]')].find(el => el.textContent.replace(/^[^\\p{L}\\p{N}]+/u, '').trim() === ${JSON.stringify(text)});   // ignore a leading emoji
    if (!el) throw new Error('Missing control: ' + ${JSON.stringify(text)});
    el.click();
  })()`)
}
async function fill(win, selector, value) {
  await evaluate(win, `(() => {
    const input = document.querySelector(${JSON.stringify(selector)});
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`)
}
async function recordScroll(win, duration = 650) {
  return evaluate(win, `new Promise(resolve => {
    const values = []; const start = performance.now();
    function sample() {
      values.push(document.getElementById('scroll-container').scrollTop);
      if (performance.now() - start < ${duration}) requestAnimationFrame(sample);
      else resolve(values);
    }
    sample();
  })`)
}

async function run() {
  await app.whenReady()
  while (!BrowserWindow.getAllWindows().length) await delay(20)
  const admin = BrowserWindow.getAllWindows()[0]
  admin.webContents.setBackgroundThrottling(false)
  admin.webContents.on('console-message', (_, level, message) => {
    if (level >= 3) console.error('Renderer:', message)
  })
  await waitFor(admin, `!!document.querySelector('a[href="/new"]')`)
  await evaluate(admin, `(() => {
    localStorage.setItem('karaoke:debugScrollAnchors', '1');
    localStorage.setItem('happikaraoke.scrollDiagnostics.enabled', 'true');
    localStorage.setItem('happikaraoke.scrollDiagnostics.verbose', 'true');
  })()`)
  await clickText(admin, 'Ouvrir une session')
  await waitFor(admin, `!!document.querySelector('input[name="password"]')`)
  await fill(admin, 'input[name="password"]', 'Ab=G#')
  await clickText(admin, 'Ouvrir une session')
  await waitFor(admin, `location.pathname === '/session' && !!document.querySelector('[cmdk-item]')`)
  await clickText(admin, 'Test Artist - Smoke Song')
  await clickText(admin, 'Lancer la chanson (⏎)')
  await waitFor(admin, `!!document.getElementById('scroll-container') && document.body.innerText.includes('Section 12')`)
  await openSettings(admin)
  await waitFor(admin, `!!document.getElementById('scroll-master')`)
  assert.equal(await evaluate(admin, `document.getElementById('scroll-master').getAttribute('aria-checked')`), 'true')
  console.log('PASS Electron session creation enables scroll master')
  const diagnosticSwitches = ['debug-scroll-anchors', 'scroll-diag-enabled', 'scroll-diag-verbose']
  for (const id of diagnosticSwitches) {
    assert.equal(await evaluate(admin, `document.getElementById(${JSON.stringify(id)}).getAttribute('aria-checked')`), 'false')
    await evaluate(admin, `document.getElementById(${JSON.stringify(id)}).click()`)
    await waitFor(admin, `document.getElementById(${JSON.stringify(id)}).getAttribute('aria-checked') === 'true'`)
  }
  admin.webContents.reload()
  await waitFor(admin, `!!document.getElementById('scroll-container') && document.body.innerText.includes('Section 12')`)
  await openSettings(admin)
  for (const id of diagnosticSwitches) {
    assert.equal(await evaluate(admin, `document.getElementById(${JSON.stringify(id)}).getAttribute('aria-checked')`), 'false')
  }
  console.log('PASS Electron diagnostics start off despite saved preferences, support opt-in, and reset on reopening')
  await key(admin, 'Escape')

  const follower = new BrowserWindow({ width: 820, height: 1120, show: true,
    webPreferences: { partition: 'smoke-follower', backgroundThrottling: false } })
  await follower.loadURL('http://localhost:18081/join')
  await waitFor(follower, `!!document.querySelector('input[name="userName"]')`)
  // The iPad follower plays in the band: Musicien profile (guests are Chanteur by default).
  await evaluate(follower, `localStorage.setItem('karaoke:guestRole', 'musicien')`)
  await fill(follower, 'input[name="userName"]', 'iPad musician')
  await clickText(follower, 'Rejoindre la session')
  await waitFor(follower, `!!document.getElementById('scroll-container') && document.body.innerText.includes('Section 12')`)
  const a = recordScroll(admin)
  const f = recordScroll(follower)
  await key(admin, 'Down')
  const [hostSamples, followerSamples] = await Promise.all([a, f])
  console.log('Section animation:', JSON.stringify({
    hostPositions: new Set(hostSamples.map(Math.round)).size,
    followerPositions: new Set(followerSamples.map(Math.round)).size,
    hostFinal: hostSamples.at(-1), followerFinal: followerSamples.at(-1)
  }))
  assert.ok(new Set(hostSamples.map(Math.round)).size > 3, 'host animates through intermediate positions')
  assert.ok(new Set(followerSamples.map(Math.round)).size > 3, 'follower animates through intermediate positions')
  assert.ok(Math.abs(hostSamples.at(-1) - followerSamples.at(-1)) <= 2, 'matching windows finish aligned')
  console.log('PASS Electron host and follower section transitions')

  const top = await evaluate(admin, `document.getElementById('scroll-container').scrollTop`)
  await key(admin, 'a')
  await key(admin, 'a')
  assert.ok(Math.abs(await evaluate(admin, `document.getElementById('scroll-container').scrollTop`) - top) <= 2,
    'chord toggles do not reset scrolling')

  async function assertAnimatedJump(direction, description) {
    const recording = recordScroll(follower)
    await key(admin, direction)
    const samples = await recording
    assert.ok(new Set(samples.map(Math.round)).size > 3, `${description} has intermediate frames`)
    console.log(`PASS ${description}`)
    return samples
  }
  await assertAnimatedJump('Up', 'reverse section transition')
  await openSettings(follower)
  await waitFor(follower, `document.body.innerText.includes('Scroll musicien')`)
  await evaluate(follower, `[...document.querySelectorAll('label')].find(el => el.textContent === 'Scroll musicien').parentElement.querySelector('button').click()`)
  await key(follower, 'Escape')
  await assertAnimatedJump('Down', 'musician forward step')
  await assertAnimatedJump('Up', 'musician backward step')

  await openSettings(follower)
  await waitFor(follower, `document.body.innerText.includes('Scroll musicien')`)
  await evaluate(follower, `[...document.querySelectorAll('label')].find(el => el.textContent === 'Scroll musicien').parentElement.querySelector('button').click()`)
  await key(follower, 'Escape')
  const rapid = recordScroll(admin, 900)
  await key(admin, 'Down')
  await key(admin, 'Down')
  await key(admin, 'Down')
  const rapidSamples = await rapid
  assert.ok(rapidSamples.at(-1) > top * 2, 'rapid presses reach later sections')
  assert.ok(Math.abs(rapidSamples.at(-1) - await evaluate(follower, `document.getElementById('scroll-container').scrollTop`)) <= 2)
  console.log('PASS rapid navigation and chord toggle stability')

  await key(admin, 'Space')
  const auto = recordScroll(admin, 800)
  await key(admin, 'Down')
  const autoSamples = await auto
  assert.ok(autoSamples.at(-1) > autoSamples.at(-10), 'auto-scroll resumes after transition')
  assert.ok(autoSamples.every((value, i) => i === 0 || value >= autoSamples[i - 1] - 2),
    'auto-scroll never jumps back to its previous internal position')
  await key(admin, 'Space')
  console.log('PASS auto-scroll resumes without snapping backwards')

  await openSettings(admin)
  await waitFor(admin, `document.body.innerText.includes('Scroll musicien')`)
  const modeJump = recordScroll(admin, 650)
  await evaluate(admin, `(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    setTimeout(() => [...document.querySelectorAll('label')].find(el => el.textContent === 'Scroll musicien').parentElement.querySelector('button').click(), 50);
  })()`)
  const modeSamples = await modeJump
  assert.ok(Math.abs(modeSamples.at(-1) - await evaluate(follower, `document.getElementById('scroll-container').scrollTop`)) <= 2,
    'changing musician preference during a host transition keeps viewers aligned')
  await evaluate(admin, `[...document.querySelectorAll('label')].find(el => el.textContent === 'Scroll musicien').parentElement.querySelector('button').click()`)
  await key(admin, 'Escape')
  console.log('PASS changing musician preference during a host transition')

  async function displaySong(title, lastSection) {
    await evaluate(admin, `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true }))`)
    await waitFor(admin, `!!document.querySelector('[cmdk-item]')`)
    await clickText(admin, title.includes(' - ') ? title : `Test Artist - ${title}`)
    await clickText(admin, 'Lancer la chanson (⏎)')
    for (const win of [admin, follower]) {
      await waitFor(win, `document.getElementById('song-lines')?.innerText.includes(${JSON.stringify(lastSection)})`)
    }
  }
  async function assertEveryoneAtTop(description) {
    for (const win of [admin, follower]) {
      const samples = await recordScroll(win, 350)
      if (samples.some(top => top > 1)) {
        console.log('Song reset failure:', win === admin ? 'host' : 'follower', samples,
          await evaluate(win, `fetch('/fetch-session').then(response => response.json()).then(config => config.scrollSnapshot)`))
      }
      assert.ok(samples.every(top => top <= 1), `${description}: expected top, got ${samples.at(-1)}`)
    }
    console.log(`PASS ${description}`)
  }

  await openSettings(admin)
  await evaluate(admin, `document.getElementById('scroll-master').click()`)
  await waitFor(admin, `document.getElementById('scroll-master').getAttribute('aria-checked') === 'false'`)
  await key(admin, 'Escape')
  for (const win of [admin, follower]) {
    await evaluate(win, `document.getElementById('scroll-container').scrollTop = 900`)
    await waitFor(win, `document.getElementById('scroll-container').scrollTop >= 899`)
  }
  await displaySong('Second Song', 'Verse 12')
  await assertEveryoneAtTop('song change resets everyone with scroll master disabled')

  await openSettings(follower)
  await evaluate(follower, `[...document.querySelectorAll('label')].find(el => el.textContent === 'Scroll musicien').parentElement.querySelector('button').click()`)
  await key(follower, 'Escape')
  for (const win of [admin, follower]) {
    await evaluate(win, `document.getElementById('scroll-container').scrollTop = 1100`)
  }
  await displaySong('Smoke Song', 'Section 12')
  await assertEveryoneAtTop('song change resets musician followers without a scroll master')

  await openSettings(follower)
  await evaluate(follower, `[...document.querySelectorAll('label')].find(el => el.textContent === 'Scroll musicien').parentElement.querySelector('button').click()`)
  await key(follower, 'Escape')
  await openSettings(admin)
  await evaluate(admin, `document.getElementById('scroll-master').click()`)
  await waitFor(admin, `document.getElementById('scroll-master').getAttribute('aria-checked') === 'true'`)
  await key(admin, 'Escape')
  await key(admin, 'Down')
  await delay(250)
  await key(admin, 'Space')
  await displaySong('Second Song', 'Verse 12')
  await assertEveryoneAtTop('song change stops auto-scroll and resets host and follower')

  await key(admin, 'Down')
  await delay(300)
  const beforeReload = await evaluate(follower, `document.getElementById('scroll-container').scrollTop`)
  assert.ok(beforeReload > 100)
  follower.webContents.reload()
  await waitFor(follower, `document.getElementById('song-lines')?.innerText.includes('Verse 12')`)
  await waitFor(follower, `Math.abs(document.getElementById('scroll-container').scrollTop - ${beforeReload}) <= 2`)
  console.log('PASS reopening mid-song restores the master position')

  await openSettings(admin)
  // The old CSV history now sits under « Plus » in the admin menu.
  await evaluate(admin, `[...document.querySelectorAll('details')].forEach(d => { d.open = true })`)
  await waitFor(admin, `document.body.innerText.includes('Historique des sessions')`)
  await clickText(admin, 'Historique des sessions')
  await waitFor(admin, `document.body.innerText.includes('Date: 2026-02-01')`)
  assert.deepEqual(await evaluate(admin, `[...document.querySelectorAll('p')].map(el => el.textContent).filter(text => text.startsWith('Date:'))`),
    ['Date: 2026-02-01', 'Date: 2026-01-01'], 'sessions with fewer than 5 songs are hidden')
  const trash = await evaluate(admin, `(() => {
    const button = document.querySelector('[aria-label="Supprimer les logs de cette session"]');
    const download = button.previousElementSibling;
    return { trash: getComputedStyle(button).backgroundColor, download: getComputedStyle(download).backgroundColor };
  })()`)
  const [r, g, b] = trash.trash.match(/\d+/g).map(Number)
  assert.ok(Math.max(r, g, b) - Math.min(r, g, b) <= 12, `delete button is grey, got ${trash.trash}`)
  assert.notEqual(trash.trash, trash.download, 'delete button differs from download button')
  mkdirSync(join(root, 'out/electron-smoke'), { recursive: true })
  writeFileSync(join(root, 'out/electron-smoke/session-logs.png'), (await admin.webContents.capturePage()).toPNG())
  console.log('PASS Electron session history is newest first, hides short sessions, grey delete button')
  await key(admin, 'Escape')
  await key(admin, 'Escape')

  // Cover images: ⌘Y / ⌘U / ⌘I cover every guest screen with image 1 / 2 / 3; admins only see a banner.
  async function metaKey(win, keyCode) {
    await evaluate(win, 'document.activeElement?.blur()')
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers: ['meta'] })
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers: ['meta'] })
    await delay(120)
  }
  const coverSrc = (win) => evaluate(win, `document.querySelector('[data-cover-overlay] img')?.getAttribute('src') ?? null`)
  await metaKey(admin, 'y')
  await waitFor(follower, `document.querySelector('[data-cover-overlay] img')?.complete && document.querySelector('[data-cover-overlay] img').naturalWidth === 1`)
  assert.match(await coverSrc(follower), /index=1/)
  assert.equal(await evaluate(admin, `!!document.querySelector('[data-cover-overlay]')`), false, 'the admin is never covered')
  await waitFor(admin, `document.querySelector('[data-cover-admin-banner]')?.textContent.startsWith('Couverture 1')`)
  assert.equal(await evaluate(follower, `(() => { const r = document.querySelector('[data-cover-overlay]').getBoundingClientRect(); return r.width === innerWidth && r.height === innerHeight })()`), true,
    'the cover fills the guest window')
  writeFileSync(join(root, 'out/electron-smoke/cover-follower.png'), (await follower.webContents.capturePage()).toPNG())
  writeFileSync(join(root, 'out/electron-smoke/cover-admin.png'), (await admin.webContents.capturePage()).toPNG())
  follower.webContents.reload()
  await waitFor(follower, `document.querySelector('[data-cover-overlay] img')?.getAttribute('src')?.includes('index=1')`)
  console.log('PASS cover: guest covered (also after joining again), admin sees a banner')
  await metaKey(admin, 'u')
  await waitFor(follower, `document.querySelector('[data-cover-overlay] img')?.getAttribute('src')?.includes('index=2')`)
  await metaKey(admin, 'u')
  await waitFor(follower, `!document.querySelector('[data-cover-overlay]')`)
  await waitFor(admin, `!document.querySelector('[data-cover-admin-banner]')`)
  await metaKey(admin, 'i')
  await waitFor(admin, `document.querySelector('[data-cover-admin-banner]')?.textContent.includes("Pas d'image n°3")`)
  await delay(200)
  assert.equal(await evaluate(follower, `!!document.querySelector('[data-cover-overlay]')`), false, 'a missing image covers nobody')
  await metaKey(admin, 'y')
  await waitFor(follower, `!!document.querySelector('[data-cover-overlay]')`)
  await key(admin, 'Escape')
  await waitFor(follower, `!document.querySelector('[data-cover-overlay]')`)
  await metaKey(follower, 'y')
  await delay(300)
  assert.equal(await evaluate(follower, `!!document.querySelector('[data-cover-overlay]')`), false, 'guests cannot show a cover')
  assert.equal(await evaluate(admin, `document.querySelector('[data-cover-admin-banner]')?.textContent.startsWith('Couverture') ?? false`), false)
  assert.ok(!(await evaluate(admin, `fetch('/songs').then(r => r.json()).then(d => d.songs.some(s => s.filename === 'images'))`)),
    'the images folder is not listed as a song')
  console.log('PASS cover: ⌘U switches, same key or Escape removes, missing image refused, guest keys ignored')
  // "Grilles à corriger": P flags the current song (admin only), a second P within 5 s undoes,
  // and editing the grid file removes it from the list.
  const flagsPath = join(fixture, 'songs/.grilles-a-corriger.json')
  const readFlags = () => existsSync(flagsPath) ? JSON.parse(readFileSync(flagsPath, 'utf8')).flags : []
  await key(follower, 'p')
  await delay(300)
  assert.equal(readFlags().length, 0, 'a guest cannot flag a grid')
  await key(admin, 'Down')
  await delay(400)
  await key(admin, 'p')
  await waitFor(admin, `document.querySelector('[data-grid-flag-message]')?.textContent.startsWith('Grille marquée')`)
  let flags = readFlags()
  assert.equal(flags.length, 1)
  assert.equal(flags[0].file, 'Second Song.txt')
  assert.match(flags[0].sections[0].name, /^Verse \d+/, 'the section being played is recorded')
  assert.equal(await evaluate(admin, `fetch('/grid-flags').then(r => r.json()).then(list => list.length)`), 1)
  await key(admin, 'p')
  await waitFor(admin, `document.querySelector('[data-grid-flag-message]')?.textContent === 'Marque annulée'`)
  assert.equal(readFlags().length, 0, 'a second P within 5 s undoes the mark')
  await key(admin, 'p')
  await waitFor(admin, `document.querySelector('[data-grid-flag-message]')?.textContent.startsWith('Grille marquée')`)
  await openSettings(admin)
  await clickText(admin, 'Grilles à corriger')
  await waitFor(admin, `!!document.querySelector('[data-grid-flag="Second Song.txt"]')`)
  mkdirSync(join(root, 'out/electron-smoke'), { recursive: true })
  writeFileSync(join(root, 'out/electron-smoke/grid-flags.png'), (await admin.webContents.capturePage()).toPNG())
  await key(admin, 'Escape')
  await key(admin, 'Escape')
  const songPath = join(fixture, 'songs/Second Song.txt')
  writeFileSync(songPath, readFileSync(songPath, 'utf8') + '\n')
  await waitFor(admin, `fetch('/grid-flags').then(r => r.json()).then(list => list.length === 0)`)
  assert.equal(readFlags().length, 0, 'editing the grid removes the flag from the shared file')
  assert.ok(!(await evaluate(admin, `fetch('/songs').then(r => r.json()).then(d => d.songs.some(s => s.filename.startsWith('.grilles')))`)),
    'the shared flags file is not listed as a song')
  console.log('PASS grid flags: admin P marks with section, undo, guest refused, list, cleared on edit')

  mkdirSync(join(root, 'out/electron-smoke'), { recursive: true })
  await displaySong('Colour Song', 'Mystery part')
  const readBars = (win) => evaluate(win, `new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => {
    const scroller = document.getElementById('scroll-container').getBoundingClientRect();
    resolve([...document.querySelectorAll('.section-color-bar')].map(bar => {
      const box = bar.getBoundingClientRect();
      return { kind: bar.dataset.sectionKind, color: getComputedStyle(bar).backgroundColor,
        height: Math.round(box.height), visible: box.left >= scroller.left && box.width > 0 };
    }));
  })))`)
  const rowLayout = (win) => evaluate(win, `[...document.getElementById('song-lines').children]
    .filter(el => !el.querySelector('.section-color-bar') && !el.classList.contains('section-color-bar'))
    .map(el => { const r = el.getBoundingClientRect(); return [Math.round(r.top * 10), Math.round(r.left * 10), Math.round(r.width * 10), Math.round(r.height * 10)].join(',') })`)
  const expectedKinds = ['intro', 'verse', 'prechorus', 'chorus', 'bridge', 'solo', 'outro']
  for (const win of [admin, follower]) {
    const bars = await readBars(win)
    assert.deepEqual(bars.map(bar => bar.kind), expectedKinds, 'one bar per known section; unknown title gets none')
    assert.ok(bars.every(bar => bar.visible && bar.height > 0), 'bars are visible inside the scroll area')
    assert.equal(new Set(bars.filter(bar => bar.kind !== 'intro' && bar.kind !== 'outro').map(bar => bar.color)).size, 5,
      'each family has its own colour')
    const verse = bars.find(bar => bar.kind === 'verse')
    const prechorus = bars.find(bar => bar.kind === 'prechorus')
    assert.ok(verse.height > prechorus.height * 1.5, 'an untitled stanza continues the current section bar')
    assert.notEqual(await evaluate(win, `getComputedStyle(document.querySelector('.song-section[data-section-kind="chorus"] strong')).backgroundColor`),
      'rgba(0, 0, 0, 0)', 'section title is tinted in chords mode')
    const replies = await evaluate(win, `[...document.querySelectorAll('#song-lines .voice-reply')].map(el => [el.textContent, getComputedStyle(el).fontStyle])`)
    // A chord inside a reply splits it into several spans: compare the text, every span italic.
    assert.equal(replies.map(([text]) => text).join(''), '(Backing vocals)(Everybody sings this whole line)',
      'backing vocals painted, even a line all in parentheses')
    assert.ok(replies.every(([, style]) => style === 'italic'), 'backing vocals in grey italic')
    const replyEdge = () => evaluate(win, `Math.round(document.querySelector('#song-lines .voice-reply').getBoundingClientRect().right * 10)`)
    const replyRight = await replyEdge()
    const before = await rowLayout(win)
    await evaluate(win, `(() => { const style = document.createElement('style'); style.id = 'no-colours';
      style.textContent = '.section-color-bar{display:none!important} .song-section strong{background:none!important;box-shadow:none!important} .voice-reply{font-style:normal!important;color:inherit!important}';
      document.head.append(style) })()`)
    assert.deepEqual(await rowLayout(win), before, 'section colours do not move any line')
    assert.equal(await replyEdge(), replyRight, 'italic backing vocals keep every character in its column')
    await evaluate(win, `document.getElementById('no-colours').remove()`)
  }
  writeFileSync(join(root, 'out/electron-smoke/section-colours-admin.png'), (await admin.webContents.capturePage()).toPNG())
  writeFileSync(join(root, 'out/electron-smoke/section-colours-follower.png'), (await follower.webContents.capturePage()).toPNG())
  const chordsOnTop = await evaluate(admin, `document.getElementById('scroll-container').scrollTop`)
  await key(admin, 'a')
  await waitFor(admin, `document.getElementById('song-lines').classList.contains('song-lines--lyrics-only')`)
  assert.equal((await readBars(admin)).length, 0, 'no bars in lyrics-only mode')
  assert.equal(await evaluate(admin, `getComputedStyle(document.querySelector('.song-section[data-section-kind="chorus"] strong')).backgroundColor`),
    'rgba(0, 0, 0, 0)', 'no title tint in lyrics-only mode')
  assert.equal((await readBars(follower)).length, 7, 'chord display is per device: follower keeps its colours')
  writeFileSync(join(root, 'out/electron-smoke/section-colours-lyrics-only.png'), (await admin.webContents.capturePage()).toPNG())
  await key(admin, 'a')
  await waitFor(admin, `document.getElementById('song-lines').classList.contains('song-lines--chords-on')`)
  assert.ok(Math.abs(await evaluate(admin, `document.getElementById('scroll-container').scrollTop`) - chordsOnTop) <= 2)
  await key(admin, 'd')
  await waitFor(admin, `document.documentElement.classList.contains('dark')`)
  writeFileSync(join(root, 'out/electron-smoke/section-colours-dark.png'), (await admin.webContents.capturePage()).toPNG())
  await key(admin, 'd')
  if (existsSync(realSong)) {
    await displaySong('David Bowie - Space Oddity', 'Fmaj7')
    writeFileSync(join(root, 'out/electron-smoke/section-colours-space-oddity.png'), (await admin.webContents.capturePage()).toPNG())
  }
  console.log('PASS section colours: chords mode only, per family, no layout change, admin and follower')

  // Mesure à cheval: held chord `(X)` dimmed and transposed, `->` drawn like a bar line (never a chord chip).
  await displaySong('Cheval Song', 'Fin cheval')
  const readCheval = (win) => evaluate(win, `({
    held: [...document.querySelectorAll('#song-lines .chord-held')].map(el => el.textContent),
    arrowChips: [...document.querySelectorAll('#song-lines [class*="bg-primary/40"]')].filter(el => el.textContent.includes('->')).length,
    arrows: (document.getElementById('song-lines').innerText.match(/->/g) || []).length,
    heldBg: getComputedStyle(document.querySelector('#song-lines .chord-held')).backgroundColor,
    chipBg: getComputedStyle(document.querySelector('#song-lines [class*="bg-primary/40"]')).backgroundColor
  })`)
  for (const win of [admin, follower]) {
    const cheval = await readCheval(win)
    assert.deepEqual(cheval.held, ['(Eb)'], 'held chord keeps its parentheses')
    assert.equal(cheval.arrowChips, 0, 'the arrow is never highlighted as a chord')
    assert.equal(cheval.arrows, 1, 'the arrow is still shown')
    assert.notEqual(cheval.heldBg, cheval.chipBg, 'held chord has its own dimmed colour')
  }
  writeFileSync(join(root, 'out/electron-smoke/cheval-admin.png'), (await admin.webContents.capturePage()).toPNG())
  await evaluate(admin, `fetch('/set-transpo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ transpo: 2 }) })`)
  for (const win of [admin, follower]) {
    await waitFor(win, `[...document.querySelectorAll('#song-lines .chord-held')].map(el => el.textContent).join() === '(F)'`)
  }
  writeFileSync(join(root, 'out/electron-smoke/cheval-follower-transpo.png'), (await follower.webContents.capturePage()).toPNG())
  await key(admin, 'd')
  await waitFor(admin, `document.documentElement.classList.contains('dark')`)
  writeFileSync(join(root, 'out/electron-smoke/cheval-dark-transpo.png'), (await admin.webContents.capturePage()).toPNG())
  await key(admin, 'd')
  await evaluate(admin, `fetch('/set-transpo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ transpo: 0 }) })`)
  for (const win of [admin, follower]) {
    await waitFor(win, `[...document.querySelectorAll('#song-lines .chord-held')].map(el => el.textContent).join() === '(Eb)'`)
  }
  console.log('PASS mesure à cheval: held chord dimmed and transposed, arrow like a bar line, admin and follower')

  // Structure bar: one segment per titled section, a frame for the visible part, tap-to-jump for the scroll master only.
  await displaySong('Colour Song', 'Mystery part')
  const titledCount = await evaluate(admin, `[...document.querySelectorAll('#song-lines > .song-section')].filter(h => h.textContent.trim()).length`)
  const readStructure = (win) => evaluate(win, `new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => {
    const bar = document.querySelector('[data-structure-bar]');
    const view = document.querySelector('[data-structure-bar-view]');
    resolve(bar ? { segments: bar.querySelectorAll('[data-structure-segment]').length, buttons: bar.querySelectorAll('button').length,
      viewHeight: Math.round(view.getBoundingClientRect().height) } : null);
  })))`)
  if (await evaluate(admin, `document.getElementById('scroll-master').getAttribute('aria-checked')`) !== 'true') {
    await evaluate(admin, `document.getElementById('scroll-master').click()`)
    await waitFor(admin, `document.getElementById('scroll-master').getAttribute('aria-checked') === 'true'`)
  }
  const adminBar = await readStructure(admin)
  const followerBar = await readStructure(follower)
  assert.ok(adminBar && followerBar, 'structure bar shown on admin and follower')
  assert.equal(adminBar.segments, titledCount, 'one segment per titled section')
  assert.equal(followerBar.segments, titledCount)
  assert.equal(adminBar.buttons, titledCount, 'the scroll master can jump to any section')
  assert.equal(followerBar.buttons, 0, 'followers only see the bar')
  assert.ok(adminBar.viewHeight > 0, 'the visible part is framed')
  const followerBefore = await evaluate(follower, `document.getElementById('scroll-container').scrollTop`)
  await evaluate(admin, `[...document.querySelectorAll('[data-structure-bar] button')].at(-1).click()`)
  await waitFor(follower, `document.getElementById('scroll-container').scrollTop > ${followerBefore} + 50`)
  await waitFor(admin, `document.querySelector('[data-structure-segment][data-current]')?.dataset.structureSegment === 'Outro'`)
  writeFileSync(join(root, 'out/electron-smoke/structure-bar-admin.png'), (await admin.webContents.capturePage()).toPNG())
  writeFileSync(join(root, 'out/electron-smoke/structure-bar-follower.png'), (await follower.webContents.capturePage()).toPNG())
  await openSettings(follower)
  await evaluate(follower, `document.getElementById('structure-bar').click()`)
  await waitFor(follower, `!document.querySelector('[data-structure-bar]')`)
  assert.ok(await evaluate(admin, `!!document.querySelector('[data-structure-bar]')`), 'hiding the bar is per device')
  await evaluate(follower, `document.getElementById('structure-bar').click()`)
  await waitFor(follower, `!!document.querySelector('[data-structure-bar]')`)
  await key(follower, 'Escape')
  // Opening the app on a song that is already playing: the bar must appear by itself (it used to give up
  // when the lyrics were not rendered yet, until the setting was toggled).
  follower.webContents.reload()
  await waitFor(follower, `document.querySelectorAll('[data-structure-segment]').length === ${titledCount}`)
  console.log('PASS structure bar: segments, visible frame, master jump followed by guests, per-device toggle, shown after reload')
  writeFileSync(join(root, 'out/electron-smoke/admin.png'), (await admin.webContents.capturePage()).toPNG())

  await key(admin, 'd')
  await waitFor(admin, `document.documentElement.classList.contains('dark')`)
  await key(admin, 'q')
  await waitFor(admin, `document.body.innerText.includes('Rejoindre la session') && !!document.querySelector('[role="dialog"] svg[height="256"]')`)
  writeFileSync(join(root, 'out/electron-smoke/qr-dark.png'), (await admin.webContents.capturePage()).toPNG())
  const quietZone = await evaluate(admin, `(() => {
    const svg = document.querySelector('[role="dialog"] svg[height="256"]');
    const style = getComputedStyle(svg.parentElement);
    return { background: style.backgroundColor, padding: parseFloat(style.paddingLeft),
      moduleSize: svg.getBoundingClientRect().width / svg.viewBox.baseVal.width,
      colors: [...svg.querySelectorAll('path')].map(path => path.getAttribute('fill')) };
  })()`)
  assert.equal(quietZone.background, 'rgb(255, 255, 255)')
  assert.ok(quietZone.padding >= quietZone.moduleSize * 4, 'white quiet zone spans at least four QR modules')
  assert.deepEqual(quietZone.colors.map(color => color.toLowerCase()).sort(), ['#000000', '#ffffff'])
  admin.setSize(380, 850)
  await delay(100)
  assert.ok(await evaluate(admin, `(() => {
    const box = document.querySelector('[role="dialog"] svg[height="256"]').parentElement.getBoundingClientRect();
    return box.left >= 0 && box.right <= innerWidth;
  })()`), 'QR fits a narrow Electron window')
  writeFileSync(join(root, 'out/electron-smoke/qr-dark-narrow.png'), (await admin.webContents.capturePage()).toPNG())
  await key(admin, 'Escape')
  await key(admin, 'd')
  await key(admin, 'q')
  await waitFor(admin, `!!document.querySelector('[role="dialog"] svg[height="256"]')`)
  assert.equal(await evaluate(admin, `getComputedStyle(document.querySelector('[role="dialog"] svg[height="256"]').parentElement).backgroundColor`), 'rgb(255, 255, 255)')
  await key(admin, 'Escape')
  admin.setSize(820, 1120)
  console.log('PASS Electron QR quiet zone in dark/light themes and a narrow window')

  await openSettings(admin)
  await waitFor(admin, `document.body.innerText.includes('Lives')`)
  assert.equal(await evaluate(admin, `document.body.innerText.includes('Terminer la session')`), false,
    'the manual end-of-session button is gone: a session now means a live (▶/■)')
  await key(admin, 'Escape')
  const liveFile = join(fixture, 'HappiKaraoke lives/.live-en-cours.json')
  await evaluate(admin, `document.querySelector('[aria-label="Démarrer le live"]').click()`)
  await waitFor(admin, `!!document.querySelector('[aria-label="Terminer le live"]')`)
  assert.ok(existsSync(liveFile), '▶ records the live start next to the songs folder')
  await evaluate(admin, `document.querySelector('[aria-label="Terminer le live"]').click()`)
  await waitFor(admin, `document.body.innerText.includes('Fin du live')`)
  await delay(300)
  writeFileSync(join(root, 'out/electron-smoke/live-stop.png'), (await admin.webContents.capturePage()).toPNG())
  await clickText(admin, 'Continuer')
  console.log('PASS Electron live button replaces the end-of-session button')

  // Lives window: Data Karaoké wording, publication status per live, link to the live's page.
  const livesDir = join(fixture, 'HappiKaraoke lives')
  const savedLive = (id, title, kind) => ({ version: 1, id, title, notes: '', kind,
    startedAt: `${id.slice(0, 10)}T20:00:00+01:00`, stoppedAt: `${id.slice(0, 10)}T23:00:00+01:00`,
    songs: [{ start: `${id.slice(0, 10)}T20:10:00+01:00`, song: 'Queen - Bohemian Rhapsody', artist: 'Queen', title: 'Bohemian Rhapsody', played: true }] })
  writeFileSync(join(livesDir, '2026-11-20_2000.json'), JSON.stringify(savedLive('2026-11-20_2000', 'Soirée publiée', 'live')))
  writeFileSync(join(livesDir, '2026-11-21_2000.json'), JSON.stringify(savedLive('2026-11-21_2000', 'Répète du jeudi', 'repete')))
  writeFileSync(join(livesDir, '.data-karaoke-publie.json'),
    JSON.stringify({ publishedAt: new Date(Date.now() + 60000).toISOString(), hash: 'smoke', lives: ['2026-11-20_2000'] }))
  await openSettings(admin)
  await clickText(admin, 'Lives')
  await waitFor(admin, `document.body.innerText.includes('Soirée publiée')`)
  const livesText = await evaluate(admin, `[...document.querySelectorAll('[role="dialog"]')].map(d => d.innerText).join('\\n')`)
  assert.ok(livesText.includes('sont publiés sur Data Karaoké'), `the Lives window talks about Data Karaoké, not official stats: ${livesText.slice(0, 300)}`)
  assert.ok(!livesText.includes('stats officielles') && !livesText.includes('hors stats'), 'no more "stats officielles" wording')
  assert.ok(await evaluate(admin, `[...document.querySelectorAll('[role="dialog"] li button')].find(b => b.textContent.includes('Soirée publiée')).querySelector('[aria-label="En ligne sur Data Karaoké"]') !== null`),
    'a published live has a green check after its title')
  assert.ok(livesText.includes('Non publié'), 'a rehearsal is never published')
  writeFileSync(join(root, 'out/electron-smoke/lives-data-karaoke.png'), (await admin.webContents.capturePage()).toPNG())
  await evaluate(admin, `[...document.querySelectorAll('[role="dialog"] li button')].find(b => b.textContent.includes('Soirée publiée')).click()`)
  await waitFor(admin, `!!document.querySelector('[role="dialog"] a[href*="claude.ai/artifact"]')`)
  assert.equal(await evaluate(admin, `document.querySelector('[role="dialog"] a[href*="claude.ai/artifact"]').getAttribute('href')`),
    'https://claude.ai/artifact/XLE5g6FyfxzzeiPaZSydNz#live-2026-11-20-2000')
  writeFileSync(join(root, 'out/electron-smoke/lives-data-karaoke-detail.png'), (await admin.webContents.capturePage()).toPNG())
  await key(admin, 'Escape')
  console.log('PASS Lives window: Data Karaoké wording, check for online lives, not published status, link to the live page')

  // New menu: blocks for the admin, Chanteur / Musicien for guests, crown in the header.
  await openSettings(admin)
  const adminMenu = (await evaluate(admin, `document.querySelector('[data-radix-popper-content-wrapper]').innerText`)).toLowerCase()
  for (const label of ['Réglages', 'Lives', 'Bibliothèque', 'Catalogue', 'Grilles à corriger', 'Mode guitariste', 'Mode batteur'])
    assert.ok(adminMenu.includes(label.toLowerCase()), `admin menu shows ${label}`)
  for (const label of ['Perplexity', 'Ajouter une chanson avec IA', 'Scroll master'])
    assert.ok(!adminMenu.includes(label.toLowerCase()), `admin menu no longer shows ${label}`)
  assert.ok(await evaluate(admin, `(() => { const r = document.querySelector('header [aria-label="Scroll master"]').parentElement.getBoundingClientRect(); return r.right <= innerWidth })()`),
    'header buttons fit an iPad-wide window')
  writeFileSync(join(root, 'out/electron-smoke/menu-admin.png'), (await admin.webContents.capturePage()).toPNG())
  await key(admin, 'Escape')
  assert.ok(await evaluate(admin, `!!document.querySelector('header #scroll-master')`), 'scroll master is in the header')

  const singer = new BrowserWindow({ width: 420, height: 900, show: true,
    webPreferences: { partition: 'smoke-singer', backgroundThrottling: false } })
  await singer.loadURL('http://localhost:18081/join')
  await waitFor(singer, `!!document.querySelector('input[name="userName"]')`)
  await fill(singer, 'input[name="userName"]', 'Chanteuse')
  await clickText(singer, 'Rejoindre la session')
  await waitFor(singer, `(document.getElementById('song-lines')?.innerText.length ?? 0) > 20`)
  assert.equal(await evaluate(singer, `!!document.querySelector('#song-lines .chord-font')`), false,
    'a singer sees lyrics without chords')
  await openSettings(singer, 'Chanteur')
  await delay(400)
  const singerMenu = await evaluate(singer, `document.querySelector('[data-radix-popper-content-wrapper]').innerText`)
  assert.ok(singerMenu.includes('Chanteur') && singerMenu.includes('Musicien'), 'guests choose Chanteur / Musicien')
  assert.ok(!singerMenu.includes('Scroll musicien'), 'a singer has no musician scroll')
  assert.equal(await evaluate(singer, `document.getElementById('airplane-mode').getAttribute('aria-checked')`), 'false',
    'a singer starts without chords')
  writeFileSync(join(root, 'out/electron-smoke/menu-chanteur.png'), (await singer.webContents.capturePage()).toPNG())
  await clickText(singer, 'Musicien')
  await waitFor(singer, `document.body.innerText.includes('Scroll musicien')`)
  await delay(400)
  assert.equal(await evaluate(singer, `document.getElementById('airplane-mode').getAttribute('aria-checked')`), 'true',
    'Musicien turns the chords on')
  writeFileSync(join(root, 'out/electron-smoke/menu-musicien.png'), (await singer.webContents.capturePage()).toPNG())
  singer.close()
  console.log('PASS menu: admin blocks, crown in the header, guests Chanteur by default then Musicien')

  // "Objection votre honneur": a musician flags the grid in one tap; the image on musicians' iPads only,
  // a short message for the admin, the grid in « Grilles à corriger » with the musician's name.
  const joinAs = async (name, role, partition) => {
    const w = new BrowserWindow({ width: 820, height: 1120, show: true, webPreferences: { partition, backgroundThrottling: false } })
    await w.loadURL('http://localhost:18081/join')
    await waitFor(w, `!!document.querySelector('input[name="userName"]')`)
    await evaluate(w, `localStorage.setItem('karaoke:guestRole', ${JSON.stringify(role)})`)
    await fill(w, 'input[name="userName"]', name)
    await clickText(w, 'Rejoindre la session')
    await waitFor(w, `(document.getElementById('song-lines')?.innerText.length ?? 0) > 20`)
    return w
  }
  const paul = await joinAs('Paul', 'musicien', 'smoke-objection-paul')
  const julie = await joinAs('Julie', 'musicien', 'smoke-objection-julie')
  const chanteur = await joinAs('Chanteur', 'chanteur', 'smoke-objection-chanteur')
  assert.equal(await evaluate(chanteur, `!!document.querySelector('[data-objection-button]')`), false, 'no Objection button for a singer')
  assert.equal(await evaluate(admin, `!!document.querySelector('[data-objection-button]')`), false, 'no Objection button for the admin')
  assert.ok(await evaluate(paul, `(() => { const b = document.querySelector('header [data-objection-button]'); const last = document.querySelector('header').lastElementChild.getBoundingClientRect();
    return !!b && getComputedStyle(b).backgroundColor === 'rgb(30, 58, 138)' && last.right <= innerWidth })()`),
    'dark blue Objection button in the header, which still fits an iPad-wide window')
  await evaluate(paul, `document.querySelector('[data-objection-button]').click()`)
  await waitFor(paul, `!!document.querySelector('[data-objection-image] img')`)
  await waitFor(julie, `document.querySelector('[data-objection-image]')?.textContent.includes('Objection de Paul')`)
  await waitFor(admin, `document.querySelector('[data-objection-admin]')?.innerText.includes('Objection ! Paul')`)
  await delay(1000)
  writeFileSync(join(root, 'out/electron-smoke/objection-musicien.png'), (await julie.webContents.capturePage()).toPNG())
  assert.ok(await evaluate(julie, `(() => { const b = document.querySelector('[data-objection-button]'); return b.getBoundingClientRect().height < 50 })()`),
    'the Objection label stays on one line')
  writeFileSync(join(root, 'out/electron-smoke/objection-admin.png'), (await admin.webContents.capturePage()).toPNG())
  assert.equal(await evaluate(chanteur, `!!document.querySelector('[data-objection-image]')`), false, 'a singer sees nothing')
  assert.equal(await evaluate(paul, `document.querySelector('[data-objection-button]').disabled`), true, 'the button rests (no burst)')
  const objected = await evaluate(admin, `fetch('/grid-flags').then(r => r.json())`)
  const bySection = objected.flatMap((f) => f.sections).find((s) => s.by === 'Paul')
  assert.ok(bySection, `the grid is in « Grilles à corriger » with Paul's name: ${JSON.stringify(objected)}`)
  await waitFor(paul, `!document.querySelector('[data-objection-image]')`, 5000)
  await evaluate(paul, `document.querySelector('[data-objection-undo]').click()`)
  await waitFor(admin, `fetch('/grid-flags').then(r => r.json()).then(fs => !fs.some(f => f.sections.some(s => s.by === 'Paul')))`)
  for (const w of [paul, julie, chanteur]) w.close()
  console.log('PASS objection: dark blue button for musicians, image on musicians only, admin message, flagged with the name, undo')

  // "Mon retour" against a fake XR18: nothing until the admin switches it on, code once per device,
  // only aux sends written, changes made on the mixer come back, the grid is never resized.
  const { FakeXr18 } = require(join(root, 'node_modules/.cache/karaoke-fake-xr18/fake-xr18.cjs'))
  const fake = new FakeXr18()
  await fake.start(Number(process.env.MIXER_PORT), '127.0.0.1')
  fake.fixedMeters.set(3, -6) // ch Louis at −6 dB on the meters
  const band = new BrowserWindow({ width: 1180, height: 820, show: true,
    webPreferences: { partition: 'smoke-band', backgroundThrottling: false } })
  await band.loadURL('http://localhost:18081/join')
  await waitFor(band, `!!document.querySelector('input[name="userName"]')`)
  await evaluate(band, `localStorage.setItem('karaoke:guestRole', 'musicien')`)
  await fill(band, 'input[name="userName"]', 'Guitariste')
  await clickText(band, 'Rejoindre la session')
  await waitFor(band, `(document.getElementById('song-lines')?.innerText.length ?? 0) > 20`)
  await delay(500)
  assert.equal(await evaluate(band, `!!document.querySelector('[data-testid="mixer-button"]')`), false,
    'no 🎧 button while the admin has not switched the retours on')

  await openSettings(admin, 'Retours musiciens')
  await waitFor(admin, `!!document.getElementById('mixer-enabled')`)
  await evaluate(admin, `document.getElementById('mixer-enabled').click()`)
  await waitFor(admin, `/^\\d{4}$/.test(document.querySelector('[data-testid="mixer-admin-code"]')?.textContent ?? '')`)
  const code = await evaluate(admin, `document.querySelector('[data-testid="mixer-admin-code"]').textContent`)
  await evaluate(admin, `document.querySelector('[data-testid="mixer-ip"]').click()`)
  await waitFor(admin, `!!document.querySelector('input[aria-label="IP de la table"]')`)
  await fill(admin, 'input[aria-label="IP de la table"]', '127.0.0.1')
  await evaluate(admin, `document.querySelector('[data-testid="mixer-settings"] form button[type="submit"]').click()`)
  await waitFor(admin, `document.querySelector('[data-testid="mixer-connection"]')?.innerText.includes('XR18 connectée')`)
  await waitFor(admin, `document.querySelector('[data-testid="mixer-settings"]').innerText.includes('3 · 3-Elec')`)
  writeFileSync(join(root, 'out/electron-smoke/mixer-admin.png'), (await admin.webContents.capturePage()).toPNG())
  await key(admin, 'Escape')
  console.log('PASS Mon retour: admin switches on, code shown, fake XR18 connected with bus names')

  await waitFor(band, `!!document.querySelector('[data-testid="mixer-button"]')`)
  const gridBefore = await evaluate(band, `(() => { const c = document.getElementById('scroll-container'); return [c.clientWidth, c.scrollTop, document.getElementById('song-lines').getBoundingClientRect().width] })()`)
  await evaluate(band, `document.querySelector('[data-testid="mixer-button"]').click()`)
  await waitFor(band, `!!document.querySelector('[data-testid="mixer-code"]')`)
  const press = (digits) => evaluate(band, `(async () => { for (const d of ${JSON.stringify(digits)}) {
    [...document.querySelectorAll('[data-testid="mixer-code"] button')].find(b => b.textContent === d).click();
    await new Promise(r => setTimeout(r, 30)) } })()`)
  await press(code === '1111' ? '2222' : '1111')
  await waitFor(band, `document.querySelector('[data-testid="mixer-code"]')?.innerText.includes('pas le bon code')`)
  await press(code)
  await waitFor(band, `!!document.querySelector('[data-testid="mixer-bus-picker"]')`)
  await evaluate(band, `[...document.querySelectorAll('[data-testid="mixer-bus-picker"] button')].find(b => b.textContent.includes('3-Elec')).click()`)
  await waitFor(band, `!!document.querySelector('[data-testid="mixer-source-ch04"]')`)
  const sourcesText = await evaluate(band, `document.querySelector('[data-testid="mixer-sources"]').innerText`)
  assert.ok(sourcesText.includes('ch Louis') && sourcesText.includes('OH-R') && sourcesText.includes('FX 4'), 'channel names from the mixer')
  assert.equal(await evaluate(band, `document.querySelectorAll('[data-testid^="mixer-source-"]').length`), 15, 'unnamed channels hidden (16 + aux + 4 fx - 6 unnamed)')
  const gridAfter = await evaluate(band, `(() => { const c = document.getElementById('scroll-container'); return [c.clientWidth, c.scrollTop, document.getElementById('song-lines').getBoundingClientRect().width] })()`)
  assert.deepEqual(gridAfter, gridBefore, 'the panel opens over the grid without resizing or scrolling it')

  // drag ch Louis up with real mouse events
  const fr = await evaluate(band, `(() => { const r = document.querySelector('[data-testid="mixer-source-ch04"] [role="slider"]').getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), top: Math.round(r.y), h: Math.round(r.height) } })()`)
  band.webContents.sendInputEvent({ type: 'mouseDown', x: fr.x, y: fr.top + Math.round(fr.h * 0.6), button: 'left', clickCount: 1 })
  await delay(100)
  for (const f of [0.55, 0.45, 0.35, 0.3]) {
    band.webContents.sendInputEvent({ type: 'mouseMove', x: fr.x, y: fr.top + Math.round(fr.h * f), button: 'left', modifiers: ['leftButtonDown'] })
    await delay(40)
  }
  band.webContents.sendInputEvent({ type: 'mouseUp', x: fr.x, y: fr.top + Math.round(fr.h * 0.3), button: 'left', clickCount: 1 })
  const writtenEnd = Date.now() + 5000
  while (!(fake.lastWritten('/ch/04/mix/03/level')?.value > 0.6) && Date.now() < writtenEnd) await delay(50)
  const written = fake.lastWritten('/ch/04/mix/03/level')
  assert.ok(written && written.value > 0.6, `the fake XR18 received the send of ch Louis to bus 3 (${written?.value})`)
  // (/meters only asks for the signal levels: it changes nothing on the mixer)
  const writes = fake.received.filter((m) => m.args.length > 0 && m.address !== '/meters').map((m) => m.address)
  assert.ok(writes.every((a) => /\/mix\/0\d\/level$|^\/bus\/\d\/mix\/fader$/.test(a)), `only aux sends / bus masters written: ${writes.join(', ')}`)

  console.log('  mon retour: send written')
  // someone moves the bass in X-AIR-Edit: the iPad follows
  fake.change('/ch/01/mix/03/level', { type: 'f', value: 0.1 })
  await waitFor(band, `document.querySelector('[data-testid="mixer-source-ch01"] [role="slider"]')?.getAttribute('aria-valuenow') === '0.1'`)
  console.log('  mon retour: mixer change followed')
  // meters: the panel asked for them, ch Louis shows −6 dB, the bus master its output
  assert.ok(fake.metersSubscribed, 'the open panel subscribed to the meters')
  await waitFor(band, `document.querySelector('[data-testid="mixer-source-ch04-meter"]')?.dataset.db === '-6'`)
  await waitFor(band, `!!document.querySelector('[data-testid="mixer-master-meter"]')`)
  console.log('  mon retour: meters shown')
  // groups: default groups from the names, editor opens and closes
  assert.ok((await evaluate(band, `document.querySelector('[data-testid="mixer-groups-zone"]')?.innerText ?? ''`)).includes('Voix'), 'default groups')
  await evaluate(band, `document.querySelector('[data-testid="mixer-groups-button"]').click()`)
  await waitFor(band, `!!document.querySelector('[data-testid="mixer-groups"]')`)
  await delay(300)
  writeFileSync(join(root, 'out/electron-smoke/mixer-groups.png'), (await band.webContents.capturePage()).toPNG())
  await clickText(band, 'Terminé')
  await waitFor(band, `!document.querySelector('[data-testid="mixer-groups"]')`)
  await delay(300)
  writeFileSync(join(root, 'out/electron-smoke/mixer-band.png'), (await band.webContents.capturePage()).toPNG())

  console.log('  mon retour: groups editor')
  // the code is remembered: closing and reopening goes straight to the faders
  await evaluate(band, `[...document.querySelectorAll('[data-testid="mixer-panel"] button')].find(b => b.textContent.includes('Grille')).click()`)
  await waitFor(band, `!document.querySelector('[data-testid="mixer-panel"]')`)
  await evaluate(band, `document.querySelector('[data-testid="mixer-button"]').click()`)
  await waitFor(band, `!!document.querySelector('[data-testid="mixer-source-ch04"]')`)
  console.log('PASS Mon retour: code once, bus from the mixer, send written, mixer changes followed, meters shown, grid untouched')

  // admin switches the retours off: the panel closes and the button disappears
  await openSettings(admin, 'Retours musiciens')
  await waitFor(admin, `!!document.getElementById('mixer-enabled')`)
  await evaluate(admin, `document.getElementById('mixer-enabled').click()`)
  await waitFor(band, `!document.querySelector('[data-testid="mixer-panel"]') && !document.querySelector('[data-testid="mixer-button"]')`)
  await key(admin, 'Escape')
  band.close()
  await fake.stop()
  console.log('PASS Mon retour: switching off closes the panel and hides the button')
  console.log('Electron smoke fixture:', fixture)
}

const timeout = setTimeout(() => { console.error('Electron smoke timed out'); app.exit(1) }, 220000)
run().then(() => {
  clearTimeout(timeout)
  db.close()
  app.exit(0)
}).catch((error) => {
  console.error(error)
  clearTimeout(timeout)
  db.close()
  app.exit(1)
})
