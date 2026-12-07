import { getPersistedConfig, upsertPersistedConfig } from '@shared/lib/data/config'
import { mixerLevelChanged, mixerStateChanged, mixerStatusChanged } from '@shared/messages/mixer'
import type { MixerAuth, MixerFaderKey, MixerLevelChange, MixerSettings, MixerState } from '@shared/types/mixer'
import { UserType } from '@shared/types'
import { XR18_BUS_COUNT, type MixerDriver, type MixerSnapshot } from './driver'
import { clampFader } from './faderLaw'

const KEY_ENABLED = 'mixer_enabled'
const KEY_CODE = 'mixer_code'
const KEY_IP = 'mixer_ip'
const KEY_BUSES = 'mixer_buses'

let driver: MixerDriver | null = null
let stateTimer: ReturnType<typeof setTimeout> | null = null

/** Called once by the server at startup. */
export async function setMixerDriver(next: MixerDriver): Promise<void> {
  driver = next
  next.onEvent((event) => {
    if (event.kind === 'level') void broadcastLevel(event.change)
    else scheduleStateBroadcast()
  })
  const settings = await readSettings()
  if (settings.enabled) next.start(settings.ip)
}

/** Test helper / shutdown. */
export function clearMixerDriver(): void {
  driver?.stop()
  driver = null
}

function newCode(): string {
  return String(1000 + Math.floor(Math.random() * 9000))
}

interface StoredSettings {
  enabled: boolean
  code: string
  ip: string
  buses: number[]
}

/** Settings are read on every fader move: keep them in memory, refreshed on each update. */
let cached: StoredSettings | null = null

/** Test helper: forget the in-memory copy after writing the config table directly. */
export function resetMixerSettingsCache(): void {
  cached = null
}

async function readSettings(): Promise<StoredSettings> {
  if (cached) return cached
  cached = await loadSettings()
  return cached
}

async function loadSettings(): Promise<StoredSettings> {
  const enabled = (await getPersistedConfig(KEY_ENABLED)) === '1'
  let code = (await getPersistedConfig(KEY_CODE)) ?? ''
  if (!/^\d{4}$/.test(code)) {
    // first use: the code is created once and kept until the admin asks for a new one
    code = newCode()
    await upsertPersistedConfig(KEY_CODE, code)
  }
  const ip = (await getPersistedConfig(KEY_IP)) ?? ''
  const rawBuses = await getPersistedConfig(KEY_BUSES)
  const buses =
    rawBuses === null
      ? Array.from({ length: XR18_BUS_COUNT }, (_, i) => i + 1)
      : rawBuses
          .split(',')
          .map(Number)
          .filter((n) => Number.isInteger(n) && n >= 1 && n <= XR18_BUS_COUNT)
  return { enabled, code, ip, buses }
}

function emptySnapshot(): MixerSnapshot {
  return { connection: 'off', model: '', ip: '', sources: [], buses: [], sends: {}, busLevels: {} }
}

export async function getMixerSettings(): Promise<MixerSettings> {
  const s = await readSettings()
  const snap = driver?.snapshot() ?? emptySnapshot()
  return {
    ...s,
    connection: snap.connection,
    model: snap.model,
    connectedIp: snap.ip,
    allBuses: snap.buses
  }
}

export interface MixerSettingsPatch {
  enabled?: boolean
  ip?: string
  buses?: number[]
  newCode?: boolean
}

export async function updateMixerSettings(patch: MixerSettingsPatch): Promise<MixerSettings> {
  const before = await readSettings()
  if (patch.newCode) await upsertPersistedConfig(KEY_CODE, newCode())
  if (patch.ip !== undefined) await upsertPersistedConfig(KEY_IP, patch.ip.trim())
  if (patch.buses !== undefined) {
    const buses = [...new Set(patch.buses)].filter((n) => Number.isInteger(n) && n >= 1 && n <= XR18_BUS_COUNT).sort((a, b) => a - b)
    await upsertPersistedConfig(KEY_BUSES, buses.join(','))
  }
  if (patch.enabled !== undefined) await upsertPersistedConfig(KEY_ENABLED, patch.enabled ? '1' : '0')
  cached = null
  const after = await readSettings()

  if (driver) {
    if (after.enabled && (!before.enabled || after.ip !== before.ip)) driver.start(after.ip)
    if (!after.enabled && before.enabled) driver.stop()
  }
  if (after.enabled !== before.enabled) mixerStatusChanged.server.emit({ enabled: after.enabled })
  scheduleStateBroadcast()
  return getMixerSettings()
}

export async function isMixerEnabled(): Promise<boolean> {
  return (await readSettings()).enabled
}

async function isAdmin(userId: number | undefined): Promise<boolean> {
  if (userId === undefined || !Number.isFinite(Number(userId))) return false
  const { getUser } = await import('@shared/lib/users')
  const user = await getUser(Number(userId))
  return user?.type === UserType.ADMIN
}

export async function isMixerAdmin(userId: number | undefined): Promise<boolean> {
  return isAdmin(userId)
}

export type MixerAccess = 'ok' | 'disabled' | 'bad-code'

/** Musicians need the retours switched on and the current code; the admin only the former. */
export async function checkMixerAccess(auth: MixerAuth): Promise<MixerAccess> {
  const s = await readSettings()
  if (!s.enabled) return 'disabled'
  if (await isAdmin(auth.userId)) return 'ok'
  return auth.code === s.code ? 'ok' : 'bad-code'
}

export async function getMixerState(): Promise<MixerState> {
  const s = await readSettings()
  const snap = driver?.snapshot() ?? emptySnapshot()
  const offered = new Set(s.buses)
  return {
    enabled: s.enabled,
    connection: snap.connection,
    model: snap.model,
    sources: snap.sources,
    buses: snap.buses.filter((b) => offered.has(b.n)),
    sends: Object.fromEntries(Object.entries(snap.sends).filter(([b]) => offered.has(Number(b)))),
    busLevels: Object.fromEntries(Object.entries(snap.busLevels).filter(([b]) => offered.has(Number(b))))
  }
}

/**
 * Only aux send levels and aux bus masters of an offered bus can be changed: never the main mix,
 * mutes, EQ, dynamics, effects or scenes.
 */
export async function setMixerLevel(change: MixerLevelChange): Promise<'ok' | 'bad-request' | 'offline'> {
  const s = await readSettings()
  const bus = Number(change.bus)
  const key: MixerFaderKey = String(change.key)
  const value = Number(change.value)
  if (!s.buses.includes(bus) || !Number.isFinite(value)) return 'bad-request'
  const snap = driver?.snapshot()
  if (!driver || !snap || snap.connection !== 'connected') return 'offline'
  if (key !== 'master' && !snap.sources.some((src) => src.id === key)) return 'bad-request'
  driver.setLevel(bus, key, clampFader(value))
  return 'ok'
}

async function broadcastLevel(change: MixerLevelChange): Promise<void> {
  const s = await readSettings()
  if (s.enabled && s.buses.includes(change.bus)) mixerLevelChanged.server.emit(change)
}

/** Name/colour/mute updates arrive in bursts (e.g. when connecting): send the state once per burst. */
function scheduleStateBroadcast(): void {
  if (stateTimer) return
  stateTimer = setTimeout(() => {
    stateTimer = null
    void getMixerState().then((state) => mixerStateChanged.server.emit(state))
  }, 150)
}
