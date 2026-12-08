import type { MixerBus, MixerConnection, MixerFaderKey, MixerLevelChange, MixerMeters, MixerSource } from '@shared/types/mixer'

/** Everything the mixer told us, for all its aux buses. */
export interface MixerSnapshot {
  connection: MixerConnection
  model: string
  /** IP in use, "" when not connected. */
  ip: string
  sources: MixerSource[]
  buses: MixerBus[]
  sends: Record<number, Record<string, number>>
  busLevels: Record<number, number>
}

export type MixerDriverEvent = { kind: 'level'; change: MixerLevelChange } | { kind: 'state' } | { kind: 'meters'; meters: MixerMeters }

/**
 * Talks to one mixer. Implemented server-side (UDP) in src/server/mixer and injected at startup with
 * `setMixerDriver`, so nothing network-related ends up in the client bundle.
 */
export interface MixerDriver {
  /** Connects to `ip`, or looks for the mixer on the network when `ip` is "". */
  start(ip: string): void
  stop(): void
  snapshot(): MixerSnapshot
  setLevel(bus: number, key: MixerFaderKey, value: number): void
  onEvent(listener: (event: MixerDriverEvent) => void): void
  /** Asks the mixer for signal levels (only while someone looks at them: it is a lot of traffic). */
  setMetersWanted(wanted: boolean): void
}

/** Source ids of an XR18, in mixer order. */
export const XR18_SOURCE_IDS: string[] = [
  ...Array.from({ length: 16 }, (_, i) => `ch${String(i + 1).padStart(2, '0')}`),
  'aux',
  'fx1',
  'fx2',
  'fx3',
  'fx4'
]
export const XR18_BUS_COUNT = 6

/** Silence, in dB. */
export const METER_FLOOR_DB = -90
