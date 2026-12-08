import dgram from 'node:dgram'
import { networkInterfaces } from 'node:os'
import type { MixerDriver, MixerDriverEvent, MixerSnapshot } from '@shared/lib/mixer/driver'
import { METER_FLOOR_DB, XR18_BUS_COUNT, XR18_SOURCE_IDS } from '@shared/lib/mixer/driver'
import { decodeOsc, encodeOsc, oscFloat, oscString, type OscArg, type OscMessage } from '@shared/lib/mixer/osc'
import { clampFader } from '@shared/lib/mixer/faderLaw'
import type { MixerBus, MixerConnection, MixerFaderKey, MixerMeters, MixerSource } from '@shared/types/mixer'

/**
 * /meters/1 on an X Air: 40 levels = 16 channels, 5 stereo returns (aux, fx1…fx4, L then R), 6 aux buses,
 * 4 FX sends, main L/R, monitor L/R. Each is a little-endian int16 in 1/256 dB, after an int32 count.
 */
const METERS_PATH = '/meters/1'
const METER_BUS_OFFSET = 26

export function decodeXAirMeters(blob: Buffer): MixerMeters | null {
  if (blob.length < 4) return null
  const count = Math.min(blob.readInt32LE(0), Math.floor((blob.length - 4) / 2))
  if (count < METER_BUS_OFFSET + XR18_BUS_COUNT) return null
  const db = (i: number): number => Math.max(METER_FLOOR_DB, Math.round(blob.readInt16LE(4 + i * 2) / 256))
  const sources = Array.from({ length: 16 }, (_, i) => db(i))
  for (let r = 0; r < 5; r++) sources.push(Math.max(db(16 + r * 2), db(17 + r * 2)))
  const buses = Array.from({ length: XR18_BUS_COUNT }, (_, i) => db(METER_BUS_OFFSET + i))
  return { sources, buses }
}

/** X Air colour index (0-7, 8-15 = same colours inverted) -> CSS colour. */
const COLORS = ['#6b7280', '#e5383b', '#41d64a', '#f2d400', '#3d7fe0', '#e0508f', '#22c3d6', '#ffffff']
const colorOf = (index: number): string => COLORS[((index % 8) + 8) % 8]

export interface XAirDriverOptions {
  /** Port the mixer listens on (10024 for X Air; tests use a fake mixer on another port). */
  port?: number
  /** Where to look for a mixer when no IP is given. */
  broadcastAddress?: string
  /** Timings, shortened in tests. */
  discoverEveryMs?: number
  keepAliveEveryMs?: number
  lostAfterMs?: number
}

/** Directed broadcast address of each IPv4 network the computer is on (e.g. 192.168.1.255). */
function localBroadcasts(): string[] {
  const out = new Set<string>()
  for (const list of Object.values(networkInterfaces())) {
    for (const net of list ?? []) {
      if (net.family !== 'IPv4' || net.internal) continue
      const ip = net.address.split('.').map(Number)
      const mask = net.netmask.split('.').map(Number)
      out.add(ip.map((b, i) => (b | (~mask[i] & 255)) & 255).join('.'))
    }
  }
  return [...out]
}

/** OSC path of a source: ch01 -> /ch/01, aux -> /rtn/aux, fx2 -> /rtn/2 */
function sourcePath(id: string): string {
  if (id.startsWith('ch')) return `/ch/${id.slice(2)}`
  if (id === 'aux') return '/rtn/aux'
  return `/rtn/${id.slice(2)}`
}

const SOURCE_RE = /^\/(?:ch\/(\d\d)|rtn\/(aux|[1-4]))\/(config\/name|config\/color|mix\/on|mix\/(\d\d)\/level)$/
const BUS_RE = /^\/bus\/(\d)\/(config\/name|config\/color|mix\/fader)$/

/**
 * Behringer X Air (XR12/XR16/XR18) driver over OSC/UDP: finds the mixer (/xinfo), reads names, colours,
 * mutes, aux sends and bus masters, keeps a /xremote subscription so changes made elsewhere (X-AIR-Edit,
 * MX-Q, the mixer) come back, and only ever writes aux send levels and aux bus masters.
 */
export class XAirDriver implements MixerDriver {
  private socket: dgram.Socket | null = null
  private target: { address: string; port: number } | null = null
  private manualIp = ''
  private connection: MixerConnection = 'off'
  private model = ''
  private lastHeard = 0
  private timers: NodeJS.Timeout[] = []
  private listeners: ((event: MixerDriverEvent) => void)[] = []
  private sources = new Map<string, MixerSource>()
  private buses = new Map<number, MixerBus>()
  private sends: Record<number, Record<string, number>> = {}
  private busLevels: Record<number, number> = {}
  private readonly port: number
  private readonly broadcastAddress: string
  private readonly discoverEveryMs: number
  private readonly keepAliveEveryMs: number
  private readonly lostAfterMs: number

  constructor(options: XAirDriverOptions = {}) {
    this.port = options.port ?? 10024
    this.broadcastAddress = options.broadcastAddress ?? '255.255.255.255'
    this.discoverEveryMs = options.discoverEveryMs ?? 2000
    this.keepAliveEveryMs = options.keepAliveEveryMs ?? 8000
    this.lostAfterMs = options.lostAfterMs ?? 20000
    this.reset()
  }

  onEvent(listener: (event: MixerDriverEvent) => void): void {
    this.listeners.push(listener)
  }

  start(ip: string): void {
    this.stop()
    this.manualIp = ip.trim()
    this.setConnection('searching')
    const socket = dgram.createSocket('udp4')
    this.socket = socket
    socket.on('error', () => {
      /* network unreachable while offline, etc.: keep trying */
    })
    socket.on('message', (buf, rinfo) => this.receive(buf, rinfo))
    socket.bind(0, () => {
      try {
        socket.setBroadcast(true)
      } catch {
        /* not allowed on this interface */
      }
      this.discover()
    })
    this.timers.push(setInterval(() => this.tick(), Math.min(this.discoverEveryMs, this.keepAliveEveryMs)))
  }

  stop(): void {
    for (const t of this.timers) clearInterval(t)
    this.timers = []
    if (this.socket) {
      try {
        this.socket.close()
      } catch {
        /* already closed */
      }
    }
    this.socket = null
    this.target = null
    this.reset()
    this.setConnection('off')
  }

  snapshot(): MixerSnapshot {
    return {
      connection: this.connection,
      model: this.model,
      ip: this.connection === 'connected' && this.target ? this.target.address : '',
      sources: XR18_SOURCE_IDS.map((id) => this.sources.get(id)!).map((s) => ({ ...s })),
      buses: Array.from({ length: XR18_BUS_COUNT }, (_, i) => ({ ...this.buses.get(i + 1)! })),
      sends: Object.fromEntries(Object.entries(this.sends).map(([b, v]) => [b, { ...v }])),
      busLevels: { ...this.busLevels }
    }
  }

  setLevel(bus: number, key: MixerFaderKey, value: number): void {
    if (bus < 1 || bus > XR18_BUS_COUNT) return
    const v = clampFader(value)
    if (key === 'master') {
      this.busLevels[bus] = v
      this.send(`/bus/${bus}/mix/fader`, v)
    } else {
      if (!this.sources.has(key)) return
      this.sends[bus][key] = v
      this.send(`${sourcePath(key)}/mix/${String(bus).padStart(2, '0')}/level`, v)
    }
    this.emit({ kind: 'level', change: { bus, key, value: v } })
  }

  private reset(): void {
    this.model = ''
    for (const id of XR18_SOURCE_IDS) this.sources.set(id, { id, name: '', color: COLORS[0], muted: false })
    for (let b = 1; b <= XR18_BUS_COUNT; b++) {
      this.buses.set(b, { n: b, name: `Bus ${b}`, color: COLORS[0] })
      this.sends[b] = Object.fromEntries(XR18_SOURCE_IDS.map((id) => [id, 0]))
      this.busLevels[b] = 0
    }
  }

  private emit(event: MixerDriverEvent): void {
    for (const l of this.listeners) l(event)
  }

  private setConnection(next: MixerConnection): void {
    if (this.connection === next) return
    this.connection = next
    this.emit({ kind: 'state' })
  }

  private sendTo(address: string, port: number, path: string, value?: number): void {
    if (!this.socket) return
    const buf = encodeOsc(path, value === undefined ? [] : [oscFloat(value)])
    this.socket.send(buf, port, address, () => {
      /* errors land on the 'error' handler */
    })
  }

  private send(path: string, value?: number): void {
    if (this.target) this.sendTo(this.target.address, this.target.port, path, value)
  }

  private sendArgs(path: string, args: OscArg[]): void {
    if (this.socket && this.target) this.socket.send(encodeOsc(path, args), this.target.port, this.target.address, () => {})
  }

  private discover(): void {
    if (this.target) {
      this.send('/xinfo')
      return
    }
    if (this.manualIp) {
      this.sendTo(this.manualIp, this.port, '/xinfo')
      return
    }
    this.sendTo(this.broadcastAddress, this.port, '/xinfo')
    // some Macs only send the generic broadcast on one interface: also ask each local network directly
    if (this.broadcastAddress === '255.255.255.255') for (const address of localBroadcasts()) this.sendTo(address, this.port, '/xinfo')
  }

  private tick(): void {
    const now = Date.now()
    if (this.connection === 'connected' && now - this.lastHeard > this.lostAfterMs) this.setConnection('lost')
    if (this.connection !== 'connected') {
      this.discover()
      return
    }
    // keep the subscription alive (the mixer drops it after 10 s) and check the mixer is still there
    if (now - (this.lastKeepAlive ?? 0) >= this.keepAliveEveryMs) {
      this.lastKeepAlive = now
      this.send('/xremote')
      this.send('/xinfo')
      if (this.metersWanted) this.requestMeters()
    }
  }

  private lastKeepAlive = 0
  private metersWanted = false

  setMetersWanted(wanted: boolean): void {
    if (wanted === this.metersWanted) return
    this.metersWanted = wanted
    // the mixer stops sending by itself 10 s after the last request: nothing to cancel
    if (wanted) this.requestMeters()
  }

  private requestMeters(): void {
    if (this.connection === 'connected') this.sendArgs('/meters', [oscString(METERS_PATH)])
  }

  /** Asks the mixer for every value we show, a few packets at a time. */
  private queryAll(): void {
    const paths: string[] = []
    for (const id of XR18_SOURCE_IDS) {
      const p = sourcePath(id)
      paths.push(`${p}/config/name`, `${p}/config/color`, `${p}/mix/on`)
      for (let b = 1; b <= XR18_BUS_COUNT; b++) paths.push(`${p}/mix/${String(b).padStart(2, '0')}/level`)
    }
    for (let b = 1; b <= XR18_BUS_COUNT; b++) paths.push(`/bus/${b}/config/name`, `/bus/${b}/config/color`, `/bus/${b}/mix/fader`)
    const step = (from: number): void => {
      if (!this.socket || this.connection !== 'connected') return
      for (const path of paths.slice(from, from + 20)) this.send(path)
      if (from + 20 < paths.length) setTimeout(() => step(from + 20), 5)
    }
    step(0)
  }

  private receive(buf: Buffer, rinfo: dgram.RemoteInfo): void {
    const msg = decodeOsc(buf)
    if (!msg) return
    if (msg.address === '/xinfo') {
      this.onInfo(msg, rinfo)
      return
    }
    if (!this.target || rinfo.address !== this.target.address) return
    this.lastHeard = Date.now()
    if (this.connection === 'lost') {
      this.setConnection('connected')
      this.queryAll()
      if (this.metersWanted) this.requestMeters()
    }
    if (msg.address === METERS_PATH) {
      const blob = msg.args[0]
      const meters = blob?.type === 'b' ? decodeXAirMeters(blob.value) : null
      if (meters && this.metersWanted) this.emit({ kind: 'meters', meters })
      return
    }
    this.onValue(msg)
  }

  private onInfo(msg: OscMessage, rinfo: dgram.RemoteInfo): void {
    if (this.target && rinfo.address !== this.target.address) return
    const wasConnected = this.connection === 'connected'
    this.target = { address: rinfo.address, port: rinfo.port }
    this.lastHeard = Date.now()
    const model = msg.args[2]
    if (model?.type === 's') this.model = model.value
    if (!wasConnected) {
      this.lastKeepAlive = Date.now()
      this.send('/xremote')
      this.setConnection('connected')
      this.queryAll()
      if (this.metersWanted) this.requestMeters()
    }
  }

  private onValue(msg: OscMessage): void {
    const arg = msg.args[0]
    if (!arg) return
    const s = SOURCE_RE.exec(msg.address)
    if (s) {
      const id = s[1] ? `ch${s[1]}` : s[2] === 'aux' ? 'aux' : `fx${s[2]}`
      const source = this.sources.get(id)
      if (!source) return
      if (s[3] === 'config/name' && arg.type === 's') source.name = arg.value
      else if (s[3] === 'config/color' && arg.type === 'i') source.color = colorOf(arg.value)
      else if (s[3] === 'mix/on' && arg.type === 'i') source.muted = arg.value === 0
      else if (s[4] && arg.type === 'f') {
        const bus = Number(s[4])
        if (bus < 1 || bus > XR18_BUS_COUNT) return
        this.sends[bus][id] = clampFader(arg.value)
        this.emit({ kind: 'level', change: { bus, key: id, value: this.sends[bus][id] } })
        return
      } else return
      this.emit({ kind: 'state' })
      return
    }
    const b = BUS_RE.exec(msg.address)
    if (b) {
      const bus = this.buses.get(Number(b[1]))
      if (!bus) return
      if (b[2] === 'config/name' && arg.type === 's') bus.name = arg.value || `Bus ${bus.n}`
      else if (b[2] === 'config/color' && arg.type === 'i') bus.color = colorOf(arg.value)
      else if (b[2] === 'mix/fader' && arg.type === 'f') {
        this.busLevels[bus.n] = clampFader(arg.value)
        this.emit({ kind: 'level', change: { bus: bus.n, key: 'master', value: this.busLevels[bus.n] } })
        return
      } else return
      this.emit({ kind: 'state' })
    }
  }
}
