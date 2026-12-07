/**
 * Fader law of the Behringer X Air / X32 / Midas M Air / M32 consoles: OSC position 0..1 <-> dB.
 * 0.75 is 0 dB (unity), 1 is +10 dB, 0 is -∞.
 */
export const UNITY = 0.75

export function faderToDb(position: number): number {
  if (position <= 0) return -Infinity
  if (position >= 0.5) return position * 40 - 30
  if (position >= 0.25) return position * 80 - 50
  if (position >= 0.0625) return position * 160 - 70
  return position * 480 - 90
}

export function dbToFader(db: number): number {
  if (db === -Infinity || db <= -90) return 0
  if (db >= 10) return 1
  if (db >= -10) return (db + 30) / 40
  if (db >= -30) return (db + 50) / 80
  if (db >= -60) return (db + 70) / 160
  return (db + 90) / 480
}

/** "+1.2 dB", "−8.0 dB", "−∞" */
export function formatDb(position: number): string {
  const db = faderToDb(position)
  if (db === -Infinity) return '−∞'
  const sign = db > 0.04 ? '+' : db < -0.04 ? '−' : ''
  return `${sign}${Math.abs(db).toFixed(1)} dB`
}

export function clampFader(position: number): number {
  if (!Number.isFinite(position)) return 0
  return Math.min(1, Math.max(0, position))
}
