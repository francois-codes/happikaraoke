import { GROUP_COUNT, defaultGroups, type MixerGroup } from '@shared/lib/mixer/groups'
import type { MixerSource } from '@shared/types/mixer'

/** What "Mon retour" remembers on this device (never sent anywhere except the code, to the server). */
const CODE_KEY = 'karaoke:mixerCode'
const BUS_KEY = 'karaoke:mixerBus'
const GROUPS_KEY = (bus: number): string => `karaoke:mixerGroups:${bus}`

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, value)
  } catch {
    // private mode / quota: the device just asks again next time
  }
}

export const readMixerCode = (): string => read(CODE_KEY) ?? ''
export const saveMixerCode = (code: string | null): void => write(CODE_KEY, code)

export function readMixerBus(): number | null {
  const n = Number(read(BUS_KEY))
  return Number.isInteger(n) && n > 0 ? n : null
}
export const saveMixerBus = (bus: number): void => write(BUS_KEY, String(bus))

export function readMixerGroups(bus: number, sources: MixerSource[]): MixerGroup[] {
  try {
    const raw = read(GROUPS_KEY(bus))
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (Array.isArray(parsed) && parsed.length === GROUP_COUNT) {
        return parsed.map((g: unknown, i) => {
          const obj = (g ?? {}) as { name?: unknown; ids?: unknown }
          return {
            name: typeof obj.name === 'string' && obj.name.trim() ? obj.name : `Groupe ${i + 1}`,
            ids: Array.isArray(obj.ids) ? obj.ids.filter((x): x is string => typeof x === 'string') : []
          }
        })
      }
    }
  } catch {
    // unreadable: start again from the defaults
  }
  return defaultGroups(sources.filter(isVisibleSource))
}

export const saveMixerGroups = (bus: number, groups: MixerGroup[]): void => write(GROUPS_KEY(bus), JSON.stringify(groups))

/** Unnamed channels ("" or "-" on the mixer) are hidden unless "Tout afficher" is on. */
export function isVisibleSource(source: MixerSource): boolean {
  const n = source.name.trim()
  return n !== '' && n !== '-'
}
