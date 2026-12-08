import { UNITY, formatDb } from '@shared/lib/mixer/faderLaw'
import { useRef, type PointerEvent, type ReactElement } from 'react'

interface MixerFaderProps {
  label: string
  /** Background colour of the label (the mixer's channel colour). */
  color: string
  /** Small line under the label: group name, "Général", "coupée table"… */
  sub?: ReactElement | string
  value: number
  muted?: boolean
  /** Lowest position the fader can go to (group faders stop at -30 dB). */
  min?: number
  onChange: (value: number) => void
  onDragChange?: (dragging: boolean) => void
  /** Signal level in dB, drawn as a thin bar beside the track; undefined = no meter. */
  meter?: number
  testId?: string
}

const PAD = 14
/** Bottom of the meter scale. */
const METER_MIN_DB = -60

/** Height (0..1) and colour of a meter bar: green, yellow from −12 dB, red from −3 dB. */
export function meterLook(db: number): { height: number; color: string } {
  const height = Math.min(1, Math.max(0, (db - METER_MIN_DB) / -METER_MIN_DB))
  const color = db >= -3 ? '#e5383b' : db >= -12 ? '#f2d400' : '#41d64a'
  return { height, color }
}

/** Vertical fader strip, dragged with a finger; 0 dB mark at the mixer's unity position. */
export function MixerFader({ label, color, sub, value, muted, min = 0, onChange, onDragChange, meter, testId }: MixerFaderProps): ReactElement {
  const look = meter === undefined ? null : meterLook(meter)
  const ref = useRef<HTMLDivElement>(null)
  /** Pointer currently dragging this fader (capture can fail, e.g. for synthetic events: don't rely on it). */
  const active = useRef<number | null>(null)

  function valueAt(clientY: number): number {
    const el = ref.current
    if (!el) return value
    const r = el.getBoundingClientRect()
    const v = 1 - (clientY - r.top - PAD) / (r.height - 2 * PAD)
    return Math.min(1, Math.max(min, v))
  }

  function down(e: PointerEvent<HTMLDivElement>): void {
    active.current = e.pointerId
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // keep following the moves over the fader
    }
    onDragChange?.(true)
    onChange(valueAt(e.clientY))
  }
  function move(e: PointerEvent<HTMLDivElement>): void {
    if (active.current !== e.pointerId) return
    if (e.pointerType === 'mouse' && e.buttons === 0) {
      // released outside the fader without capture: stop dragging
      active.current = null
      onDragChange?.(false)
      return
    }
    onChange(valueAt(e.clientY))
  }
  function up(e: PointerEvent<HTMLDivElement>): void {
    if (active.current !== e.pointerId) return
    active.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    onDragChange?.(false)
  }

  return (
    <div className={`flex w-[68px] flex-none flex-col items-center gap-1 border-r border-border px-1 py-2 ${muted ? 'opacity-45' : ''}`} data-testid={testId}>
      <div
        className="w-full truncate rounded px-1 py-1 text-center text-xs font-extrabold"
        style={{ background: color, color: '#111' }}
        title={label}
      >
        {label}
      </div>
      <div className="h-4 max-w-full truncate text-[10px] text-muted-foreground">{sub}</div>
      <div
        ref={ref}
        role="slider"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={1}
        aria-valuenow={Number(value.toFixed(3))}
        aria-valuetext={formatDb(value)}
        tabIndex={0}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp') onChange(Math.min(1, value + 0.01))
          if (e.key === 'ArrowDown') onChange(Math.max(min, value - 0.01))
        }}
        className="relative w-[52px] flex-1 cursor-ns-resize touch-none"
      >
        <div className="absolute bottom-[14px] left-1/2 top-[14px] w-2 -translate-x-1/2 overflow-hidden rounded bg-muted">
          <div className="absolute inset-x-0 bottom-0 bg-primary" style={{ height: `${value * 100}%` }} />
        </div>
        {look && (
          <div className="absolute bottom-[14px] right-0 top-[14px] w-[4px] overflow-hidden rounded-sm bg-muted" aria-hidden>
            <div
              className="absolute inset-x-0 bottom-0 transition-[height] duration-100 ease-linear"
              style={{ height: `${look.height * 100}%`, background: look.color }}
              data-testid={testId ? `${testId}-meter` : undefined}
              data-db={meter}
            />
          </div>
        )}
        <div
          className="absolute left-2 right-2 h-[2px] bg-muted-foreground/50"
          style={{ bottom: `calc(${PAD}px + ${UNITY} * (100% - ${2 * PAD}px))` }}
        />
        <div
          className="absolute left-1/2 h-6 w-11 -translate-x-1/2 -translate-y-1/2 rounded border border-neutral-500 bg-neutral-100 shadow-md after:absolute after:inset-x-1 after:top-1/2 after:h-[2px] after:-translate-y-1/2 after:bg-neutral-800"
          style={{ top: `calc(${PAD}px + ${1 - value} * (100% - ${2 * PAD}px))` }}
        />
      </div>
      <div className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">{formatDb(value)}</div>
    </div>
  )
}
