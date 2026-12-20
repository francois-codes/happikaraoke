// Default imports: the shared folder is also bundled for the browser, where Vite only stubs a default export.
import childProcess from 'child_process'
import os from 'os'

/**
 * How guests reach this computer on the local network, computed when asked (never frozen at start-up):
 * the Wi-Fi can come up after the app, or change during a live (router → phone hotspot).
 */
export interface NetworkAddress {
  /** Bonjour name, e.g. "Louiss-MacBook-Pro.local": same on every network, resolved by iOS/macOS without setup. */
  localName: string | null
  /** IPv4 address on the local network, preferring Wi-Fi; null when there is no network. */
  ip: string | null
  port: number
}

export interface InterfaceAddress {
  name: string
  address: string
  family: string | number
  internal: boolean
}

/** Virtual interfaces (VPN, Docker, VMs, AirDrop…) never carry the guests. */
const VIRTUAL = /^(utun|awdl|llw|bridge|vmnet|vboxnet|docker|veth|tun|tap|ham|zt|tailscale|wg)/i

function isPrivate(ip: string): boolean {
  return /^10\./.test(ip) || /^192\.168\./.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip)
}

function score(entry: InterfaceAddress): number {
  let s = 0
  if (entry.name === 'en0') s += 4 // Wi-Fi on a Mac (or the built-in Ethernet on older ones)
  else if (/^(en|eth|wlan|wl)/i.test(entry.name)) s += 2
  if (isPrivate(entry.address)) s += 2
  return s
}

/** Picks the guests' IPv4: never 127.0.0.1 nor a self-assigned 169.254.x.x; Wi-Fi first. Null when offline. */
export function pickLocalIp(entries: InterfaceAddress[]): string | null {
  const candidates = entries.filter(
    (e) =>
      (e.family === 'IPv4' || e.family === 4) &&
      !e.internal &&
      !e.address.startsWith('127.') &&
      !e.address.startsWith('169.254.') &&
      !VIRTUAL.test(e.name)
  )
  candidates.sort((a, b) => score(b) - score(a))
  return candidates[0]?.address ?? null
}

/** Turns a host name into a usable Bonjour name ("Louiss-MBP" → "Louiss-MBP.local"); null when unusable. */
export function toLocalName(hostName: string | null | undefined): string | null {
  const name = (hostName ?? '').trim().replace(/\.$/, '')
  if (!name || name.toLowerCase() === 'localhost') return null
  const base = name.toLowerCase().endsWith('.local') ? name.slice(0, -'.local'.length) : name
  // A DNS label: letters, digits and hyphens only (macOS LocalHostName already is one).
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(base)) return null
  return `${base}.local`
}

let cachedName: { value: string | null; at: number } | null = null
const NAME_CACHE_MS = 30_000

/** The computer's Bonjour name. macOS: the "Local hostname" of System Settings → Sharing. */
function localName(): string | null {
  if (cachedName && Date.now() - cachedName.at < NAME_CACHE_MS) return cachedName.value
  let value: string | null = null
  if (process.platform === 'darwin') {
    try {
      value = toLocalName(childProcess.execFileSync('scutil', ['--get', 'LocalHostName'], { encoding: 'utf8', timeout: 2000 }))
    } catch {
      value = null
    }
  }
  value ??= toLocalName(os.hostname())
  cachedName = { value, at: Date.now() }
  return value
}

function interfaceAddresses(): InterfaceAddress[] {
  return Object.entries(os.networkInterfaces()).flatMap(([name, list]) =>
    (list ?? []).map((e) => ({ name, address: e.address, family: e.family, internal: e.internal }))
  )
}

export function getNetworkAddress(port: number): NetworkAddress {
  const ip = pickLocalIp(interfaceAddresses())
  // Without a network the name leads nowhere either: report "no network" rather than a dead address.
  return { localName: ip ? localName() : null, ip, port }
}

/** Base URL guests should open: the Bonjour name when known, else the IP; null when offline. */
export function guestBaseUrl(address: NetworkAddress): string | null {
  const host = address.localName ?? address.ip
  return host ? `http://${host}:${address.port}` : null
}
