import { getCurrentSectionLabel } from '@/lib/currentSectionLabel'
import { useStore } from '@/store'
import { raiseGridObjection, undoGridObjectionEndpoint } from '@shared/endpoints/gridFlags'
import type { AddGridFlagResult } from '@shared/lib/data/gridFlags'
import { type ReactElement, useEffect, useRef, useState } from 'react'
import { FaBalanceScale } from 'react-icons/fa'
import { Button } from '../ui/button'

/** No burst of objections: the button rests for a few seconds. */
const COOLDOWN_MS = 4000
/** « Annuler » stays a little after the image is gone (image ~2.6 s). */
const UNDO_MS = 8000

interface LastObjection {
  file: string
  markedAt: string
  section: string | null
}

/**
 * "Objection votre honneur": musicians flag the current grid while playing, in one tap.
 * The grid goes to « Grilles à corriger »; the image itself is shown by `ObjectionLayer`.
 */
export function ObjectionButton(): ReactElement | null {
  const { currentSong } = useStore()
  const [resting, setResting] = useState(false)
  const [last, setLast] = useState<LastObjection | null>(null)
  const [error, setError] = useState<string | null>(null)
  const timers = useRef<number[]>([])

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), [])

  function later(ms: number, fn: () => void): void {
    timers.current.push(window.setTimeout(fn, ms))
  }

  async function object(): Promise<void> {
    if (!currentSong || resting) return
    setResting(true)
    later(COOLDOWN_MS, () => setResting(false))
    const userId = Number(window.localStorage.getItem('userId'))
    const section = getCurrentSectionLabel()
    try {
      const result = (await raiseGridObjection.call({ userId, title: currentSong, section })) as AddGridFlagResult
      const mark: LastObjection = { file: result.flag.file, markedAt: result.markedAt, section }
      setLast(mark)
      later(UNDO_MS, () => setLast((current) => (current === mark ? null : current)))
    } catch {
      setError('Objection rejetée : impossible de signaler la grille')
      later(3000, () => setError(null))
    }
  }

  async function undo(): Promise<void> {
    if (!last) return
    const userId = Number(window.localStorage.getItem('userId'))
    setLast(null)
    try {
      await undoGridObjectionEndpoint.call({ userId, file: last.file, markedAt: last.markedAt })
    } catch {
      setError('Impossible d\u2019annuler')
      later(3000, () => setError(null))
    }
  }

  if (!currentSong) return null
  return (
    <>
      <Button
        aria-label="Objection : la grille a un problème"
        data-objection-button
        disabled={resting}
        onClick={() => void object()}
        className="bg-blue-900 text-white hover:bg-blue-800 font-bold gap-1 whitespace-nowrap"
      >
        <FaBalanceScale aria-hidden className="text-white" />
        <span className="hidden sm:inline">Objection !</span>
      </Button>
      {(last || error) && (
        <div
          role="status"
          data-objection-message
          className="fixed bottom-6 left-6 z-50 flex items-center gap-3 rounded-md bg-white px-4 py-2 text-sm text-stone-900 shadow-lg"
        >
          {error ?? (
            <>
              <span>
                Grille signalée{last?.section ? <> · <b>{last.section}</b></> : null}
              </span>
              <button type="button" data-objection-undo className="font-bold text-teal-700" onClick={() => void undo()}>
                Annuler
              </button>
            </>
          )}
        </div>
      )}
    </>
  )
}
