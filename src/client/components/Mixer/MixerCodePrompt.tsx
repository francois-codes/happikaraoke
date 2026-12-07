import { useState, type ReactElement } from 'react'

interface MixerCodePromptProps {
  /** Returns true when the code is right (then the device remembers it). */
  onSubmit: (code: string) => Promise<boolean>
  onCancel: () => void
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'cancel', '0', 'back'] as const

/** First time on a device: the 4-digit code shown on the admin's screen. */
export function MixerCodePrompt({ onSubmit, onCancel }: MixerCodePromptProps): ReactElement {
  const [typed, setTyped] = useState('')
  const [bad, setBad] = useState(false)
  const [busy, setBusy] = useState(false)

  async function press(key: (typeof KEYS)[number]): Promise<void> {
    if (busy) return
    if (key === 'cancel') return onCancel()
    setBad(false)
    if (key === 'back') return setTyped((t) => t.slice(0, -1))
    const next = (typed + key).slice(0, 4)
    setTyped(next)
    if (next.length === 4) {
      setBusy(true)
      const ok = await onSubmit(next)
      setBusy(false)
      if (!ok) {
        setBad(true)
        setTyped('')
      }
    }
  }

  return (
    <div className="mx-auto mt-8 w-[min(380px,100%)] rounded-2xl border bg-card p-6 text-center shadow-lg" data-testid="mixer-code">
      <h2 className="text-xl font-bold">🎧 Code des retours</h2>
      <p className="text-sm text-muted-foreground">Il est affiché sur l’écran de l’admin. Cet appareil s’en souviendra.</p>
      <div className="my-4 flex justify-center gap-3">
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className={`grid h-16 w-14 place-items-center rounded-xl border-2 text-3xl font-extrabold ${
              bad ? 'border-destructive' : i < typed.length ? 'border-primary' : 'border-border'
            }`}
          >
            {typed[i] ? '•' : ''}
          </span>
        ))}
      </div>
      <p className="mb-2 h-5 text-sm text-destructive">{bad ? 'Ce n’est pas le bon code.' : ''}</p>
      <div className="grid grid-cols-3 gap-2">
        {KEYS.map((k) => (
          <button
            key={k}
            onClick={() => void press(k)}
            className={`h-14 rounded-xl border bg-muted font-bold ${k === 'cancel' ? 'text-sm font-semibold text-muted-foreground' : 'text-2xl'}`}
            aria-label={k === 'back' ? 'Effacer' : k === 'cancel' ? 'Annuler' : k}
          >
            {k === 'back' ? '⌫' : k === 'cancel' ? 'Annuler' : k}
          </button>
        ))}
      </div>
    </div>
  )
}
