/**
 * "Mon retour": musicians set their own monitor mix (an aux bus of the mixer) from their device.
 * Fader values are positions 0..1, as the X Air / X32 OSC protocol sends them (see faderLaw.ts).
 */

/** Sources that can be sent to a monitor bus: `ch01`…`ch16`, `aux` (aux in) and `fx1`…`fx4` (FX returns). */
export type MixerSourceId = string

/** What a fader controls inside one bus: a source's send level, or the bus master ("master"). */
export type MixerFaderKey = MixerSourceId | 'master'

export type MixerConnection = 'off' | 'searching' | 'connected' | 'lost'

export interface MixerSource {
  id: MixerSourceId
  /** Name set on the mixer ("" when unnamed: hidden on the devices). */
  name: string
  /** CSS colour from the mixer's colour index. */
  color: string
  /** Channel switched off on the mixer: its sends are silent. */
  muted: boolean
}

export interface MixerBus {
  /** Aux bus number on the mixer (1…6 on an XR18). */
  n: number
  name: string
  color: string
}

/** Everything a device needs to draw "Mon retour". Only the buses the admin offers are included. */
export interface MixerState {
  enabled: boolean
  connection: MixerConnection
  /** e.g. "XR18" */
  model: string
  sources: MixerSource[]
  buses: MixerBus[]
  /** sends[bus][sourceId] = fader position 0..1 */
  sends: Record<number, Record<MixerSourceId, number>>
  /** Bus master fader 0..1, per bus. */
  busLevels: Record<number, number>
}

/** One fader moved (on a device, in X-AIR-Edit, on the mixer…). */
export interface MixerLevelChange {
  bus: number
  key: MixerFaderKey
  value: number
}

/** Admin view of the settings. */
export interface MixerSettings {
  enabled: boolean
  /** 4-digit access code, kept from one session to the next until the admin asks for a new one. */
  code: string
  /** Manual mixer IP; "" = found automatically on the network. */
  ip: string
  /** Buses offered to musicians. */
  buses: number[]
  connection: MixerConnection
  model: string
  /** IP actually in use (found or manual), "" when not connected. */
  connectedIp: string
  /** All aux buses of the mixer with their names, to choose which ones to offer. */
  allBuses: MixerBus[]
}

/** Who is asking: the admin (user id) or a musician (access code). */
export interface MixerAuth {
  userId?: number
  code?: string
}

/**
 * Signal levels in dB (−90 = silence, 0 = full scale), sent ~10 times a second while a "Mon retour" panel
 * is open. `sources` follows the mixer's source order (ch01…ch16, aux, fx1…fx4; stereo returns = louder
 * side), `buses` the aux buses 1…6 (bus output).
 */
export interface MixerMeters {
  sources: number[]
  buses: number[]
}
