import { Modal } from '@/components/Modal'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { KEYS } from '@/lib/consts'
import { useKeyboardShortcut } from '@/lib/useKeyboardShortcut'
import { useStore } from '@/store'
import { addSongNoteEndpoint, removeSongNoteEndpoint } from '@shared/endpoints/songNotes'
import type { SongNote } from '@shared/lib/data/songNotes'
import { type FormEvent, type ReactElement, useEffect, useRef, useState } from 'react'
import { IoCreateOutline } from 'react-icons/io5'

const MESSAGE_MS = 6000

interface Feedback {
  text: string
  /** Set when the note was saved: the "Annuler" button removes it. */
  noteId?: string
}

/** True while the admin types somewhere else (settings note, search…): N then is a letter, not the shortcut. */
function typingInAField(): boolean {
  const el = document.activeElement
  if (!(el instanceof HTMLElement)) return false
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)
}

function isNote(value: unknown): value is SongNote {
  return typeof value === 'object' && value !== null && typeof (value as { id?: unknown }).id === 'string'
}

/**
 * Admin "Noter un morceau" (N key or header button): jot down a song asked for during a live that is not in the
 * library, as typed. Saved in the songs folder; Tabmania shows it to fix the title and validate it.
 * The admin's song, scroll and the guests are untouched.
 */
export function SongNoteButton(): ReactElement | null {
  const { isAdmin, currentSong, searchOpen, transpoOpen, aiSearchOpen, aiPreviewOpen, openAIKeyModalOpen, qrCodeOpen } =
    useStore()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const timer = useRef<number | null>(null)

  useEffect(() => () => {
    if (timer.current != null) window.clearTimeout(timer.current)
  }, [])

  function show(next: Feedback): void {
    setFeedback(next)
    if (timer.current != null) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setFeedback(null), MESSAGE_MS)
  }

  useKeyboardShortcut(
    {
      key: [KEYS.n],
      preventDefault: true,
      disable: () =>
        !isAdmin || open || typingInAField() || searchOpen || transpoOpen || aiSearchOpen || aiPreviewOpen || openAIKeyModalOpen || qrCodeOpen,
      handler: () => setOpen(true)
    },
    [isAdmin, open, searchOpen, transpoOpen, aiSearchOpen, aiPreviewOpen, openAIKeyModalOpen, qrCodeOpen]
  )

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    const value = text.trim()
    if (!value || saving) return
    setSaving(true)
    try {
      const userId = Number(window.localStorage.getItem('userId'))
      const result: unknown = await addSongNoteEndpoint.call({ userId, text: value, playing: currentSong ?? null })
      if (!isNote(result)) throw new Error('Note non enregistrée')
      setText('')
      setOpen(false)
      show({ text: `Noté : « ${result.text} »`, noteId: result.id })
    } catch {
      show({ text: 'Impossible de noter le morceau' })
    } finally {
      setSaving(false)
    }
  }

  async function undo(noteId: string): Promise<void> {
    try {
      const userId = Number(window.localStorage.getItem('userId'))
      await removeSongNoteEndpoint.call({ userId, id: noteId })
      show({ text: 'Note supprimée' })
    } catch {
      show({ text: 'Impossible de supprimer la note' })
    }
  }

  /**
   * Typing in the field must not reach the app's single-key shortcuts (P, S, R, T, arrows…), which listen on document
   * and window. Stopped at the start of the capture phase: the letter is still typed and Enter still submits the form
   * (default actions); Escape goes on so the dialog closes.
   */
  useEffect(() => {
    if (!open) return
    const keepKeysInField = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape') return
      if (event.target instanceof HTMLElement && event.target.matches('[data-song-note-input]')) event.stopPropagation()
    }
    window.addEventListener('keydown', keepKeysInField, true)
    return () => window.removeEventListener('keydown', keepKeysInField, true)
  }, [open])

  if (!isAdmin) return null

  return (
    <>
      <Modal
        open={open}
        onOpenChange={setOpen}
        trigger={
          <Button
            // Wide screens only: the header must still fit an iPad-wide window; the N key works everywhere.
            className="hidden xl:inline-flex"
            title="Noter un morceau à ajouter (N)"
            aria-label="Noter un morceau à ajouter"
            data-song-note-button
          >
            <IoCreateOutline size={24} />
          </Button>
        }
        title="Noter un morceau à ajouter"
        desc="Écris comme ça vient : tu corrigeras le titre dans Tabmania."
      >
        <form onSubmit={(e) => void save(e)} className="flex flex-col gap-3">
          <Input
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Titre, artiste, un bout des paroles…"
            maxLength={300}
            data-song-note-input
          />
          <Button type="submit" disabled={!text.trim() || saving}>
            Noter (Entrée)
          </Button>
        </form>
      </Modal>
      {feedback && (
        <div
          role="status"
          data-song-note-message
          className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-md bg-stone-800 px-4 py-2 text-sm text-white shadow-lg dark:bg-stone-200 dark:text-stone-900"
        >
          <span>{feedback.text}</span>
          {feedback.noteId && (
            <button type="button" className="underline" onClick={() => void undo(feedback.noteId as string)}>
              Annuler
            </button>
          )}
        </div>
      )}
    </>
  )
}
