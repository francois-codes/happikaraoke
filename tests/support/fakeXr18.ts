import dgram from 'node:dgram'
import { decodeOsc, encodeOsc, type OscArg, type OscMessage } from '../../src/shared/lib/mixer/osc'

/** Louis's XR18 (X-AIR-Edit capture of 2026-12-07): channel names, colour indexes and mutes. */
const CHANNELS: [string, number, boolean][] = [
  ['basse', 4, true], ['piano', 1, true], ['', 0, true], ['ch Louis', 1, true],
  ['ch 1', 1, true], ['ch2', 1, true], ['ch3', 1, true], ['violon', 7, true],
  ['', 0, false], ['', 0, false], ['', 0, true], ['', 0, true], ['', 0, false],
  ['Charley', 3, false], ['OH-L', 3, true], ['OH-R', 3, true]
]
const BUSES: [string, number][] = [['1-Louis', 6], ['2-Lead', 1], ['3-Elec', 2], ['4-bass', 5], ['5-drum', 3], ['6-Thib', 4]]

/**
 * A fake Behringer XR18 speaking OSC over UDP, for tests and for running the app without the real mixer
 * (`node scripts/fake-xr18.mjs`). Answers /xinfo and value queries, stores what it is sent and, like the
 * real mixer, pushes changes to every /xremote subscriber except the one that made them.
 */
export class FakeXr18 {
  readonly values = new Map<string, OscArg>()
  readonly received: OscMessage[] = []
  private socket = dgram.createSocket('udp4')
  private subscribers = new Map<string, dgram.RemoteInfo>()
  /** /meters/1 subscribers and when their 10 s subscription ends. */
  private meterSubscribers = new Map<string, { to: dgram.RemoteInfo; until: number }>()
  private meterTimer: NodeJS.Timeout | null = null
  /** Fixed levels (dB) by /meters/1 index, overriding the moving fake signal. */
  readonly fixedMeters = new Map<number, number>()
  port = 0

  constructor() {
    const f = (value: number): OscArg => ({ type: 'f', value })
    const i = (value: number): OscArg => ({ type: 'i', value })
    const s = (value: string): OscArg => ({ type: 's', value })
    CHANNELS.forEach(([name, color, on], idx) => {
      const p = `/ch/${String(idx + 1).padStart(2, '0')}`
      this.values.set(`${p}/config/name`, s(name))
      this.values.set(`${p}/config/color`, i(color))
      this.values.set(`${p}/mix/on`, i(on ? 1 : 0))
      for (let b = 1; b <= 6; b++) this.values.set(`${p}/mix/0${b}/level`, f(name ? 0.5 : 0))
    })
    for (const [p, name, color] of [['/rtn/aux', 'Aux', 1], ['/rtn/1', 'FX 1', 2], ['/rtn/2', 'FX 2', 2], ['/rtn/3', 'FX 3', 2], ['/rtn/4', 'FX 4', 2]] as const) {
      this.values.set(`${p}/config/name`, s(name))
      this.values.set(`${p}/config/color`, i(color))
      this.values.set(`${p}/mix/on`, i(1))
      for (let b = 1; b <= 6; b++) this.values.set(`${p}/mix/0${b}/level`, f(0.4))
    }
    BUSES.forEach(([name, color], idx) => {
      this.values.set(`/bus/${idx + 1}/config/name`, s(name))
      this.values.set(`/bus/${idx + 1}/config/color`, i(color))
      this.values.set(`/bus/${idx + 1}/mix/fader`, f(0.75))
    })
    this.values.set('/ch/04/mix/01/level', f(0.8))
    this.values.set('/ch/02/mix/01/level', f(0.78))
  }

  async start(port = 0, address = '127.0.0.1'): Promise<number> {
    this.socket.on('message', (buf, rinfo) => this.receive(buf, rinfo))
    await new Promise<void>((resolve) => this.socket.bind(port, address, resolve))
    this.port = this.socket.address().port
    return this.port
  }

  stop(): Promise<void> {
    if (this.meterTimer) clearInterval(this.meterTimer)
    this.meterTimer = null
    return new Promise((resolve) => this.socket.close(() => resolve()))
  }

  /** Whether someone is subscribed to the meters right now. */
  get metersSubscribed(): boolean {
    const now = Date.now()
    return [...this.meterSubscribers.values()].some((s) => s.until > now)
  }

  /** The 40 levels of /meters/1 (dB): a slowly moving signal on named channels, silence elsewhere. */
  meterLevels(now = Date.now()): number[] {
    const t = now / 1000
    const wave = (i: number, base: number): number => base + 8 * Math.sin(t * (1.3 + i * 0.37) + i)
    const out: number[] = []
    CHANNELS.forEach(([name], i) => out.push(name ? wave(i, -18) : -90))
    for (let r = 0; r < 5; r++) out.push(wave(20 + r, -30), wave(20 + r, -31))
    for (let b = 0; b < 6; b++) out.push(wave(40 + b, -12))
    for (let k = 0; k < 8; k++) out.push(-90)
    for (const [i, db] of this.fixedMeters) out[i] = db
    return out
  }

  private sendMeters(): void {
    const now = Date.now()
    const levels = this.meterLevels(now)
    const blob = Buffer.alloc(4 + levels.length * 2)
    blob.writeInt32LE(levels.length, 0)
    levels.forEach((db, i) => blob.writeInt16LE(Math.max(-32768, Math.min(0, Math.round(db * 256))), 4 + i * 2))
    for (const [key, sub] of this.meterSubscribers) {
      if (sub.until < now) this.meterSubscribers.delete(key)
      else this.reply(sub.to, '/meters/1', { type: 'b', value: blob })
    }
    if (this.meterSubscribers.size === 0 && this.meterTimer) {
      clearInterval(this.meterTimer)
      this.meterTimer = null
    }
  }

  /** A change made on the mixer itself (or in X-AIR-Edit): pushed to subscribers. */
  change(path: string, arg: OscArg): void {
    this.values.set(path, arg)
    for (const sub of this.subscribers.values()) this.reply(sub, path, arg)
  }

  /** Last value written by a client to `path`, if any. */
  lastWritten(path: string): OscArg | undefined {
    for (let k = this.received.length - 1; k >= 0; k--) {
      const m = this.received[k]
      if (m.address === path && m.args.length) return m.args[0]
    }
    return undefined
  }

  private reply(to: dgram.RemoteInfo, path: string, ...args: OscArg[]): void {
    this.socket.send(encodeOsc(path, args), to.port, to.address)
  }

  private receive(buf: Buffer, rinfo: dgram.RemoteInfo): void {
    const msg = decodeOsc(buf)
    if (!msg) return
    this.received.push(msg)
    if (msg.address === '/xinfo') {
      this.reply(rinfo, '/xinfo', { type: 's', value: '127.0.0.1' }, { type: 's', value: 'XR18-FAKE' }, { type: 's', value: 'XR18' }, { type: 's', value: '1.22' })
      return
    }
    if (msg.address === '/meters') {
      // like the real mixer: levels every 50 ms for 10 s after each request
      const what = msg.args[0]
      if (what?.type === 's' && what.value === '/meters/1') {
        this.meterSubscribers.set(`${rinfo.address}:${rinfo.port}`, { to: rinfo, until: Date.now() + 10000 })
        this.meterTimer ??= setInterval(() => this.sendMeters(), 50)
      }
      return
    }
    if (msg.address === '/xremote') {
      this.subscribers.set(`${rinfo.address}:${rinfo.port}`, rinfo)
      return
    }
    if (msg.args.length === 0) {
      const v = this.values.get(msg.address)
      if (v) this.reply(rinfo, msg.address, v)
      return
    }
    this.values.set(msg.address, msg.args[0])
    for (const [key, sub] of this.subscribers) {
      if (key !== `${rinfo.address}:${rinfo.port}`) this.reply(sub, msg.address, msg.args[0])
    }
  }
}
