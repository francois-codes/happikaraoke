import type { MixerSettingsPatch } from '@shared/lib/mixer/controller'
import { createEndpoint } from '@shared/types/endpoints'
import type { MixerAuth, MixerLevelChange, MixerSettings, MixerState } from '@shared/types/mixer'

// Server code (database, mixer) is loaded inside the handlers so it never ends up in the client bundle.
const controller = (): Promise<typeof import('@shared/lib/mixer/controller')> => import('@shared/lib/mixer/controller')

interface MixerError {
  message: string
  reason: 'disabled' | 'bad-code' | 'forbidden' | 'bad-request' | 'offline'
}

/** Public: whether the 🎧 button should be shown at all. */
export const fetchMixerStatus = createEndpoint<Record<string, never>, { enabled: boolean }>({
  method: 'get',
  url: '/mixer/status',
  handler: async (_req, res) => {
    res.status(200).json({ enabled: await (await controller()).isMixerEnabled() })
  }
})

/** Musicians (code) and the admin: names, buses and levels to draw "Mon retour". */
export const fetchMixerState = createEndpoint<MixerAuth, MixerState | MixerError>({
  method: 'post',
  url: '/mixer/state',
  handler: async (req, res) => {
    // POST so the code never shows up in a URL
    const access = await (await controller()).checkMixerAccess({ userId: req.body.userId, code: req.body.code })
    if (access !== 'ok') {
      res.status(403).json({ message: access === 'disabled' ? 'Retours désactivés' : 'Code incorrect', reason: access })
      return
    }
    res.status(200).json(await (await controller()).getMixerState())
  }
})

export const setMixerLevelEndpoint = createEndpoint<MixerAuth & MixerLevelChange, { ok: true } | MixerError>({
  method: 'post',
  url: '/mixer/level',
  handler: async (req, res) => {
    const { userId, code, bus, key, value } = req.body
    const access = await (await controller()).checkMixerAccess({ userId, code })
    if (access !== 'ok') {
      res.status(403).json({ message: access === 'disabled' ? 'Retours désactivés' : 'Code incorrect', reason: access })
      return
    }
    const result = await (await controller()).setMixerLevel({ bus, key, value })
    if (result !== 'ok') {
      res.status(result === 'offline' ? 503 : 400).json({ message: result === 'offline' ? 'Table non connectée' : 'Réglage refusé', reason: result })
      return
    }
    res.status(200).json({ ok: true })
  }
})

/** A "Mon retour" panel is open: keep the signal levels coming (called on open, then every 5 s). */
export const watchMixerMetersEndpoint = createEndpoint<MixerAuth, { ok: true } | MixerError>({
  method: 'post',
  url: '/mixer/meters',
  handler: async (req, res) => {
    const access = await (await controller()).checkMixerAccess({ userId: req.body.userId, code: req.body.code })
    if (access !== 'ok') {
      res.status(403).json({ message: access === 'disabled' ? 'Retours désactivés' : 'Code incorrect', reason: access })
      return
    }
    await (await controller()).watchMixerMeters()
    res.status(200).json({ ok: true })
  }
})

/** Admin only. */
export const fetchMixerSettings = createEndpoint<{ userId: number }, MixerSettings | MixerError>({
  method: 'get',
  url: '/mixer/settings',
  handler: async (req, res) => {
    if (!(await (await controller()).isMixerAdmin(req.query.userId))) {
      res.status(403).json({ message: 'Réservé à l’admin', reason: 'forbidden' })
      return
    }
    res.status(200).json(await (await controller()).getMixerSettings())
  }
})

/** Admin only: switch on/off, manual IP, offered buses, new code. */
export const updateMixerSettingsEndpoint = createEndpoint<{ userId: number } & MixerSettingsPatch, MixerSettings | MixerError>({
  method: 'post',
  url: '/mixer/settings',
  handler: async (req, res) => {
    const { userId, enabled, ip, buses, newCode } = req.body
    if (!(await (await controller()).isMixerAdmin(userId))) {
      res.status(403).json({ message: 'Réservé à l’admin', reason: 'forbidden' })
      return
    }
    const patch: MixerSettingsPatch = {}
    if (typeof enabled === 'boolean') patch.enabled = enabled
    if (typeof ip === 'string') patch.ip = ip
    if (Array.isArray(buses)) patch.buses = buses.map(Number)
    if (newCode === true) patch.newCode = true
    res.status(200).json(await (await controller()).updateMixerSettings(patch))
  }
})
