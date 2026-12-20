import type { AddGridFlagResult, GridFlag } from '@shared/lib/data/gridFlags'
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

export const flagSong = createEndpoint<AdminBody & { title: string; section: string | null }, AddGridFlagResult | ErrorBody>({
  method: 'post',
  url: '/grid-flags/flag',
  handler: async (req, res) => {
    const { addGridFlag } = await import('@shared/lib/data/gridFlags')
    const { userId, title, section } = req.body
    await asAdmin(userId, res, (folder) => addGridFlag(folder, title, section))
  }
})

export const undoFlagSong = createEndpoint<AdminBody & { file: string; markedAt: string }, { ok: true } | ErrorBody>({
  method: 'post',
  url: '/grid-flags/undo',
  handler: async (req, res) => {
    const { undoGridFlag } = await import('@shared/lib/data/gridFlags')
    const { userId, file, markedAt } = req.body
    await asAdmin(userId, res, (folder) => {
      undoGridFlag(folder, file, markedAt)
      return { ok: true as const }
    })
  }
})

export const unflagSong = createEndpoint<AdminBody & { file: string }, { ok: true } | ErrorBody>({
  method: 'post',
  url: '/grid-flags/remove',
  handler: async (req, res) => {
    const { removeGridFlag } = await import('@shared/lib/data/gridFlags')
    const { userId, file } = req.body
    await asAdmin(userId, res, (folder) => {
      removeGridFlag(folder, file)
      return { ok: true as const }
    })
  }
})

export const setGridFlagNoteEndpoint = createEndpoint<AdminBody & { file: string; note: string }, { ok: true } | ErrorBody>({
  method: 'post',
  url: '/grid-flags/note',
  handler: async (req, res) => {
    const { setGridFlagNote } = await import('@shared/lib/data/gridFlags')
    const { userId, file, note } = req.body
    await asAdmin(userId, res, (folder) => {
      setGridFlagNote(folder, file, note)
      return { ok: true as const }
    })
  }
})

/** Current flags, after dropping those whose grid was edited since. */
export const fetchGridFlags = createEndpoint<unknown, GridFlag[]>({
  method: 'get',
  url: '/grid-flags',
  handler: async (_, res) => {
    const { pruneGridFlags } = await import('@shared/lib/data/gridFlags')
    const { getSessionConfig } = await import('@shared/lib/session')
    try {
      res.status(200).json(pruneGridFlags(getSessionConfig().songsFolder))
    } catch {
      res.status(200).json([])
    }
  }
})

/** Name of a user of the open session (guest or admin), or null. */
async function sessionUserName(userId: number): Promise<string | null> {
  const { getUser } = await import('@shared/lib/users')
  const user = await getUser(Number(userId))
  return user?.name ?? null
}

interface ObjectionBody {
  userId: number
  title: string
  section: string | null
}

/**
 * "Objection votre honneur": a musician flags the current grid from their iPad, while playing.
 * Same list as the admin's P key, with the musician's name; every screen is told (musicians show the image).
 */
export const raiseGridObjection = createEndpoint<ObjectionBody, AddGridFlagResult | ErrorBody>({
  method: 'post',
  url: '/grid-flags/objection',
  handler: async (req, res) => {
    const { addGridFlag } = await import('@shared/lib/data/gridFlags')
    const { getSessionConfig } = await import('@shared/lib/session')
    const { gridObjection } = await import('@shared/messages/gridFlags')
    const { userId, title, section } = req.body
    const name = await sessionUserName(userId)
    if (!name) {
      res.status(403).json({ message: 'Pas dans cette session' })
      return
    }
    try {
      const result = addGridFlag(getSessionConfig().songsFolder, title, section, new Date(), name)
      gridObjection.server.emit({ userId: Number(userId), name, title, section })
      res.status(200).json(result)
    } catch (e) {
      res.status(400).json({ message: e instanceof Error ? e.message : String(e) })
    }
  }
})

/** Undoes one's own objection (the « Annuler » shown to the musician for a few seconds). */
export const undoGridObjectionEndpoint = createEndpoint<{ userId: number; file: string; markedAt: string }, { ok: true } | ErrorBody>({
  method: 'post',
  url: '/grid-flags/objection-undo',
  handler: async (req, res) => {
    const { undoGridObjection } = await import('@shared/lib/data/gridFlags')
    const { getSessionConfig } = await import('@shared/lib/session')
    const { userId, file, markedAt } = req.body
    const name = await sessionUserName(userId)
    if (!name) {
      res.status(403).json({ message: 'Pas dans cette session' })
      return
    }
    undoGridObjection(getSessionConfig().songsFolder, file, markedAt, name)
    res.status(200).json({ ok: true })
  }
})
