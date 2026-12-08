import type { MixerSourceId } from '@shared/types/mixer'
import { UNITY, clampFader, dbToFader, faderToDb } from './faderLaw'

/** A musician's group (like an MCA in MX-Q): kept on the device, per bus. */
export interface MixerGroup {
  name: string
  ids: MixerSourceId[]
}

export const GROUP_COUNT = 4
/** Group faders start at 0 dB. */
export const UNITY_POSITIONS: number[] = Array.from({ length: GROUP_COUNT }, () => UNITY)
/** Lowest position of a group fader (-30 dB): below that the offset would be lost. */
export const GROUP_MIN = dbToFader(-30)

/** Default groups, from the usual channel names on the mixer; anything unmatched stays out. */
export function defaultGroups(sources: { id: MixerSourceId; name: string }[]): MixerGroup[] {
  const groups: MixerGroup[] = [
    { name: 'Voix', ids: [] },
    { name: 'Rythmique', ids: [] },
    { name: 'Instruments', ids: [] },
    { name: 'Effets', ids: [] }
  ]
  for (const s of sources) {
    const n = s.name.toLowerCase()
    if (s.id.startsWith('fx')) groups[3].ids.push(s.id)
    else if (/(bass|kick|snare|caisse|tom|^oh|over|drum|batt|^hh|charley|ride)/.test(n)) groups[1].ids.push(s.id)
    else if (/^(ch[\s\d]|ch$|chant|voix|vox|voc|ch(oe|œ)ur|lead)/.test(n)) groups[0].ids.push(s.id)
    else groups[2].ids.push(s.id)
  }
  return groups
}

/** Puts a source in `group` (removing it from any other group), or takes it out if already there. */
export function toggleInGroup(groups: MixerGroup[], group: number, id: MixerSourceId): MixerGroup[] {
  const already = groups[group]?.ids.includes(id) ?? false
  return groups.map((g, i) => {
    const ids = g.ids.filter((x) => x !== id)
    if (i === group && !already) ids.push(id)
    return { ...g, ids }
  })
}

/**
 * Moving a group fader from `from` to `to` moves every member by the same number of dB, so the balance
 * between them stays the same. Members at -∞ stay at -∞; nothing goes above +10 dB.
 * Returns the new positions of the members that changed.
 */
export function applyGroupMove(
  from: number,
  to: number,
  members: Record<MixerSourceId, number>
): Record<MixerSourceId, number> {
  const delta = faderToDb(Math.max(GROUP_MIN, to)) - faderToDb(Math.max(GROUP_MIN, from))
  const changed: Record<MixerSourceId, number> = {}
  if (delta === 0) return changed
  for (const [id, position] of Object.entries(members)) {
    if (position <= 0) continue
    const db = faderToDb(position) + delta
    const next = clampFader(db < -89.9 ? 0 : dbToFader(Math.min(10, db)))
    if (next !== position) changed[id] = next
  }
  return changed
}
