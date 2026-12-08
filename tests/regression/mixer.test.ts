import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { sqlite } from '../support/database'
import { FakeXr18 } from '../support/fakeXr18'
import { XAirDriver, decodeXAirMeters } from '../../src/server/mixer/xair'
import { decodeOsc, encodeOsc } from '@shared/lib/mixer/osc'
import { dbToFader, faderToDb, formatDb, UNITY } from '@shared/lib/mixer/faderLaw'
import { applyGroupMove, defaultGroups, toggleInGroup } from '@shared/lib/mixer/groups'
import { clearMixerDriver, resetMixerSettingsCache, setMixerDriver } from '@shared/lib/mixer/controller'
import {
  fetchMixerSettings,
  fetchMixerState,
  fetchMixerStatus,
  setMixerLevelEndpoint,
  updateMixerSettingsEndpoint,
  watchMixerMetersEndpoint
} from '@shared/endpoints/mixer'
import { loginUser } from '@shared/endpoints/user'
import { config } from '@shared/config'
import { socketEmitter } from '@shared/server/socketEmitter'
import type { MixerDriverEvent } from '@shared/lib/mixer/driver'

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
async function until(check: () => boolean | Promise<boolean>, ms = 2000): Promise<void> {
  const end = Date.now() + ms
  while (!(await check())) {
    if (Date.now() > end) throw new Error('timeout')
    await wait(10)
  }
}

// ---------- pure helpers ----------

test('OSC: encode/decode round trip (address, int, float, string)', () => {
  const buf = encodeOsc('/ch/04/mix/01/level', [{ type: 'f', value: 0.5 }, { type: 'i', value: 3 }, { type: 's', value: 'ch Louis' }])
  assert.equal(buf.length % 4, 0)
  const msg = decodeOsc(buf)
  assert.equal(msg?.address, '/ch/04/mix/01/level')
  assert.deepEqual(msg?.args.map((a) => a.value), [0.5, 3, 'ch Louis'])
  assert.deepEqual(decodeOsc(encodeOsc('/xinfo'))?.args, [])
  assert.equal(decodeOsc(Buffer.from('garbage')), null)
})

test('fader law: 0.75 = 0 dB, 1 = +10 dB, 0 = -∞, round trip', () => {
  assert.equal(faderToDb(UNITY), 0)
  assert.equal(faderToDb(1), 10)
  assert.equal(faderToDb(0), -Infinity)
  for (const p of [0.03, 0.1, 0.3, 0.6, 0.9]) assert.ok(Math.abs(dbToFader(faderToDb(p)) - p) < 1e-9)
  assert.equal(formatDb(0.8), '+2.0 dB')
  assert.equal(formatDb(0), '−∞')
})

test('groups: moving a group fader moves every member by the same dB, keeps -∞, caps at +10', () => {
  const members = { a: dbToFader(-10), b: dbToFader(2), c: 0, d: dbToFader(8) }
  const changed = applyGroupMove(UNITY, dbToFader(4), members)
  assert.ok(Math.abs(faderToDb(changed.a) - -6) < 1e-9)
  assert.ok(Math.abs(faderToDb(changed.b) - 6) < 1e-9)
  assert.equal(changed.c, undefined)
  assert.equal(changed.d, 1)
})

test('groups: a source is in one group only; defaults from the mixer names', () => {
  const g = defaultGroups([
    { id: 'ch01', name: 'basse' }, { id: 'ch02', name: 'piano' }, { id: 'ch04', name: 'ch Louis' },
    { id: 'ch06', name: 'ch2' }, { id: 'ch14', name: 'Charley' }, { id: 'ch15', name: 'OH-L' }, { id: 'fx1', name: 'FX 1' }
  ])
  assert.deepEqual(g.map((x) => x.ids), [['ch04', 'ch06'], ['ch01', 'ch14', 'ch15'], ['ch02'], ['fx1']])
  const moved = toggleInGroup(g, 2, 'ch04')
  assert.deepEqual(moved[0].ids, ['ch06'])
  assert.deepEqual(moved[2].ids, ['ch02', 'ch04'])
  assert.deepEqual(toggleInGroup(moved, 2, 'ch04')[2].ids, ['ch02'])
})

// ---------- driver against a fake XR18 ----------

let fake: FakeXr18
before(async () => {
  fake = new FakeXr18()
  await fake.start()
})
after(async () => {
  clearMixerDriver()
  await fake.stop()
})

function newDriver(): XAirDriver {
  return new XAirDriver({ port: fake.port, broadcastAddress: '127.0.0.1', discoverEveryMs: 50, keepAliveEveryMs: 200, lostAfterMs: 1000 })
}

test('driver: finds the mixer, reads names, colours, mutes, sends and bus names', async () => {
  const driver = newDriver()
  driver.start('')
  try {
    await until(() => driver.snapshot().connection === 'connected')
    await until(() => driver.snapshot().buses[5].name === '6-Thib')
    await wait(50)
    const snap = driver.snapshot()
    assert.equal(snap.model, 'XR18')
    assert.equal(snap.ip, '127.0.0.1')
    const louis = snap.sources.find((s) => s.id === 'ch04')
    assert.equal(louis?.name, 'ch Louis')
    assert.equal(louis?.color, '#e5383b')
    assert.equal(snap.sources.find((s) => s.id === 'ch14')?.muted, true)
    assert.equal(snap.sources.find((s) => s.id === 'fx2')?.name, 'FX 2')
    assert.ok(Math.abs(snap.sends[1].ch04 - 0.8) < 1e-6)
    assert.equal(snap.buses[0].name, '1-Louis')
  } finally {
    driver.stop()
  }
})

test('driver: writes only the aux send / bus master, and follows changes made on the mixer', async () => {
  const driver = newDriver()
  const events: MixerDriverEvent[] = []
  driver.onEvent((e) => events.push(e))
  driver.start('127.0.0.1')
  try {
    await until(() => driver.snapshot().connection === 'connected')
    await until(() => fake.received.some((m) => m.address === '/xremote'))
    driver.setLevel(3, 'ch06', 0.6)
    driver.setLevel(3, 'master', 0.7)
    await until(() => fake.lastWritten('/bus/3/mix/fader') !== undefined)
    assert.ok(Math.abs(Number(fake.lastWritten('/ch/06/mix/03/level')?.value) - 0.6) < 1e-6)
    assert.ok(Math.abs(Number(fake.lastWritten('/bus/3/mix/fader')?.value) - 0.7) < 1e-6)
    const written = fake.received.filter((m) => m.args.length > 0).map((m) => m.address)
    assert.ok(written.every((a) => /\/mix\/0\d\/level$|^\/bus\/\d\/mix\/fader$/.test(a)), written.join(', '))

    // someone moves it in X-AIR-Edit: the change comes back through /xremote
    await until(() => driver.snapshot().buses[5].name === '6-Thib') // initial read finished
    fake.change('/ch/01/mix/03/level', { type: 'f', value: 0.25 })
    await until(() => events.some((e) => e.kind === 'level' && e.change.key === 'ch01' && e.change.bus === 3 && e.change.value === 0.25))
    assert.equal(driver.snapshot().sends[3].ch01, 0.25)
  } finally {
    driver.stop()
  }
})

test('meters: /meters/1 blob decoded (int16 LE in 1/256 dB), stereo returns = louder side', () => {
  const levels = Array.from({ length: 40 }, () => -90)
  levels[3] = -6.2 // ch04
  levels[18] = -40 // fx1 L
  levels[19] = -20 // fx1 R
  levels[26 + 2] = -3 // bus 3
  const blob = Buffer.alloc(4 + 80)
  blob.writeInt32LE(40, 0)
  levels.forEach((db, i) => blob.writeInt16LE(Math.round(db * 256), 4 + i * 2))
  const m = decodeXAirMeters(blob)
  assert.ok(m)
  assert.equal(m.sources.length, 21)
  assert.equal(m.sources[3], -6)
  assert.equal(m.sources[17], -20)
  assert.equal(m.buses[2], -3)
  assert.equal(m.sources[0], -90)
  assert.equal(decodeXAirMeters(Buffer.alloc(10)), null)
})

test('driver: meters are only asked for while wanted', async () => {
  const driver = newDriver()
  const events: MixerDriverEvent[] = []
  driver.onEvent((e) => events.push(e))
  driver.start('127.0.0.1')
  fake.fixedMeters.set(3, -6)
  try {
    await until(() => driver.snapshot().connection === 'connected')
    await wait(300)
    assert.ok(!fake.received.some((m) => m.address === '/meters'), 'no meters before anyone looks')
    assert.ok(!events.some((e) => e.kind === 'meters'))
    driver.setMetersWanted(true)
    await until(() => events.some((e) => e.kind === 'meters'))
    const last = events.filter((e) => e.kind === 'meters').at(-1)
    assert.ok(last?.kind === 'meters' && last.meters.sources[3] === -6)
    driver.setMetersWanted(false)
    await wait(100)
    const count = events.filter((e) => e.kind === 'meters').length
    await wait(200)
    assert.equal(events.filter((e) => e.kind === 'meters').length, count, 'ignored once nobody looks')
  } finally {
    fake.fixedMeters.clear()
    driver.stop()
  }
})

// ---------- endpoints: admin switch, access code, offered buses ----------

async function call<T>(
  endpoint: { register: (app: express.Express) => void },
  method: 'GET' | 'POST',
  url: string,
  body?: unknown
): Promise<{ status: number; data: T }> {
  const app = express()
  app.use(express.json())
  endpoint.register(app)
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const port = (server.address() as AddressInfo).port
    const res = await fetch(`http://127.0.0.1:${port}${url}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    })
    return { status: res.status, data: (await res.json().catch(() => null)) as T }
  } finally {
    server.closeAllConnections()
    await new Promise<void>((r) => server.close(() => r()))
  }
}

let adminId = 0
beforeEach(async () => {
  sqlite.exec('DELETE FROM queue; DELETE FROM session_log; DELETE FROM user; DELETE FROM session; DELETE FROM config;')
  resetMixerSettingsCache()
  const { data } = await call<{ user: { id: number } }>(loginUser, 'POST', '/login', { password: config.ADMIN_PASSWORD })
  adminId = data.user.id
})

test('retours: nothing until the admin switches them on; code kept until "new code"; musicians limited', async () => {
  const emitted: string[] = []
  const listener = ({ event }: { event: string }): void => {
    emitted.push(event)
  }
  socketEmitter.on('socket:emit', listener)
  await setMixerDriver(newDriver())
  try {
    assert.deepEqual((await call(fetchMixerStatus, 'GET', '/mixer/status')).data, { enabled: false })
    assert.equal((await call(fetchMixerState, 'POST', '/mixer/state', { code: '0000' })).status, 403)
    // a guest cannot switch them on
    assert.equal((await call(updateMixerSettingsEndpoint, 'POST', '/mixer/settings', { userId: 999999, enabled: true })).status, 403)

    const on = await call<{ code: string; enabled: boolean }>(updateMixerSettingsEndpoint, 'POST', '/mixer/settings', { userId: adminId, enabled: true, buses: [1, 3] })
    assert.equal(on.status, 200)
    assert.equal(on.data.enabled, true)
    assert.match(on.data.code, /^\d{4}$/)
    assert.ok(emitted.includes('mixer:status'))
    const code = on.data.code

    // same code after switching off and on again
    await call(updateMixerSettingsEndpoint, 'POST', '/mixer/settings', { userId: adminId, enabled: false })
    resetMixerSettingsCache()
    const again = await call<{ code: string }>(updateMixerSettingsEndpoint, 'POST', '/mixer/settings', { userId: adminId, enabled: true })
    assert.equal(again.data.code, code)

    assert.equal((await call(fetchMixerState, 'POST', '/mixer/state', { code: '0000' })).status, 403)
    await until(() => true)
    let state = await call<{ buses: { n: number }[]; connection: string }>(fetchMixerState, 'POST', '/mixer/state', { code })
    const end = Date.now() + 2000
    while (state.data.connection !== 'connected' && Date.now() < end) {
      await wait(30)
      state = await call(fetchMixerState, 'POST', '/mixer/state', { code })
    }
    assert.equal(state.status, 200)
    assert.deepEqual(state.data.buses.map((b) => b.n), [1, 3])
    // the admin needs no code
    assert.equal((await call(fetchMixerState, 'POST', '/mixer/state', { userId: adminId })).status, 200)

    assert.equal((await call(setMixerLevelEndpoint, 'POST', '/mixer/level', { code, bus: 3, key: 'ch04', value: 0.5 })).status, 200)
    await until(() => fake.lastWritten('/ch/04/mix/03/level')?.value === 0.5)
    // bus not offered, unknown key, wrong code
    assert.equal((await call(setMixerLevelEndpoint, 'POST', '/mixer/level', { code, bus: 2, key: 'ch04', value: 0.5 })).status, 400)
    assert.equal((await call(setMixerLevelEndpoint, 'POST', '/mixer/level', { code, bus: 1, key: 'lr', value: 0.5 })).status, 400)
    assert.equal((await call(setMixerLevelEndpoint, 'POST', '/mixer/level', { code: '1', bus: 1, key: 'ch04', value: 0.5 })).status, 403)

    // new code: the old one stops working
    const renewed = await call<{ code: string }>(updateMixerSettingsEndpoint, 'POST', '/mixer/settings', { userId: adminId, newCode: true })
    if (renewed.data.code !== code) {
      assert.equal((await call(fetchMixerState, 'POST', '/mixer/state', { code })).status, 403)
    }
    assert.equal((await call(fetchMixerState, 'POST', '/mixer/state', { code: renewed.data.code })).status, 200)

    // admin-only settings view
    assert.equal((await call(fetchMixerSettings, 'GET', `/mixer/settings?userId=${adminId}`)).status, 200)
    assert.equal((await call(fetchMixerSettings, 'GET', '/mixer/settings?userId=999999')).status, 403)

    // switching off closes everything
    await call(updateMixerSettingsEndpoint, 'POST', '/mixer/settings', { userId: adminId, enabled: false })
    assert.equal((await call(setMixerLevelEndpoint, 'POST', '/mixer/level', { code: renewed.data.code, bus: 1, key: 'ch04', value: 0.5 })).status, 403)
    assert.deepEqual((await call(fetchMixerStatus, 'GET', '/mixer/status')).data, { enabled: false })
  } finally {
    socketEmitter.off('socket:emit', listener)
    clearMixerDriver()
  }
})

test('retours: meters flow to devices only while a panel is open, ~10 per second at most', async () => {
  const meters: { sources: number[] }[] = []
  const listener = ({ event, payload }: { event: string; payload: unknown }): void => {
    if (event === 'mixer:meters') meters.push(payload as { sources: number[] })
  }
  socketEmitter.on('socket:emit', listener)
  fake.fixedMeters.set(3, -6)
  await setMixerDriver(newDriver())
  try {
    const on = await call<{ code: string }>(updateMixerSettingsEndpoint, 'POST', '/mixer/settings', { userId: adminId, enabled: true })
    const code = on.data.code
    await until(async () => (await call<{ connection: string }>(fetchMixerState, 'POST', '/mixer/state', { code })).data.connection === 'connected')
    await wait(300)
    assert.equal(meters.length, 0, 'nothing sent while no panel is open')
    assert.equal((await call(watchMixerMetersEndpoint, 'POST', '/mixer/meters', { code: '0000' })).status, 403)
    assert.equal((await call(watchMixerMetersEndpoint, 'POST', '/mixer/meters', { code })).status, 200)
    await until(() => meters.length > 0)
    assert.equal(meters[0].sources[3], -6)
    const start = meters.length
    await wait(1000)
    const perSecond = meters.length - start
    assert.ok(perSecond >= 5 && perSecond <= 11, `${perSecond} updates in 1 s`)
  } finally {
    fake.fixedMeters.clear()
    socketEmitter.off('socket:emit', listener)
    clearMixerDriver()
  }
})
