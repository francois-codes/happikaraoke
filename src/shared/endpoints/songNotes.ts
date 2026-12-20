import type { SongNote } from '@shared/lib/data/songNotes'
import { createEndpoint } from '@shared/types/endpoints'

interface AdminBody {
  userId: number
}

interface ErrorBody {
  message: string
}

/** Runs `action` only for an admin of the open session, with the current songs folder. */
async function asAdmin<T>(
  userId: number,
  res: { status: (code: number) => { json: (body: T | ErrorBody) => unknown } },
  action: (folder: string) => T
): Promise<void> {
  const { requireAdminInOpenSession, getSessionConfig } = await import('@shared/lib/session')
  const auth = await requireAdminInOpenSession(Number(userId))
  if (!auth.ok) {
    res.status(auth.status).json({ message: auth.message })
    return
  }
  try {
    res.status(200).json(action(getSessionConfig().songsFolder))
  } catch (e) {
    res.status(400).json({ message: e instanceof Error ? e.message : String(e) })
  }
}

/** Admin "Noter un morceau": appends a free-text note to the songs folder's to-add file. */
export const addSongNoteEndpoint = createEndpoint<AdminBody & { text: string; playing: string | null }, SongNote | ErrorBody>({
  method: 'post',
  url: '/song-notes/add',
  handler: async (req, res) => {
    const { addSongNote } = await import('@shared/lib/data/songNotes')
    const { userId, text, playing } = req.body
    await asAdmin(userId, res, (folder) => addSongNote(folder, String(text ?? ''), playing ?? null))
  }
})

export const removeSongNoteEndpoint = createEndpoint<AdminBody & { id: string }, { ok: true } | ErrorBody>({
  method: 'post',
  url: '/song-notes/remove',
  handler: async (req, res) => {
    const { removeSongNote } = await import('@shared/lib/data/songNotes')
    const { userId, id } = req.body
    await asAdmin(userId, res, (folder) => {
      removeSongNote(folder, String(id ?? ''))
      return { ok: true as const }
    })
  }
})
