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
    return new Promise((resolve) => this.socket.close(() => resolve()))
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
