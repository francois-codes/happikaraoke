import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useDispatch } from '@/store'
import { socket } from '@/utils/socket'
import { fetchMixerSettings, updateMixerSettingsEndpoint } from '@shared/endpoints/mixer'
import { mixerStateChanged } from '@shared/messages/mixer'
import type { MixerConnection, MixerSettings as Settings } from '@shared/types/mixer'
import { useCallback, useEffect, useState, type ReactElement } from 'react'
import { SettingEmoji } from '../Settings/SettingEmoji'

const CONNECTION_TEXT: Record<MixerConnection, string> = {
  off: 'Arrêtée',
  searching: 'Recherche de la table sur le réseau…',
  connected: 'connectée',
  lost: 'Table perdue, nouvelle tentative…'
}

function adminId(): number | undefined {
  const id = Number(window.localStorage.getItem('userId'))
  return Number.isFinite(id) && id > 0 ? id : undefined
}

function isSettings(value: unknown): value is Settings {
  return typeof value === 'object' && value !== null && 'code' in value
}

/** Admin settings block "Retours musiciens": nothing reaches the musicians until it is switched on. */
export function MixerSettings(): ReactElement {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [ipDraft, setIpDraft] = useState('')
  const [editingIp, setEditingIp] = useState(false)
  const dispatch = useDispatch()

  const load = useCallback(async (): Promise<void> => {
    const userId = adminId()
    if (userId === undefined) return
    try {
      const data = await fetchMixerSettings.call({ userId })
      if (isSettings(data)) setSettings(data)
    } catch {
      /* not admin / offline */
    }
  }, [])

  useEffect(() => {
    void load()
    // the connection status changes on its own (searching -> connected): keep it fresh while visible
    const t = setInterval(() => void load(), 3000)
    return () => clearInterval(t)
  }, [load])

  mixerStateChanged.client.useMessage(socket, () => void load(), [load])

  async function update(patch: { enabled?: boolean; ip?: string; buses?: number[]; newCode?: boolean }): Promise<void> {
    const userId = adminId()
    if (userId === undefined) return
    const data = await updateMixerSettingsEndpoint.call({ userId, ...patch })
    if (isSettings(data)) {
      setSettings(data)
      dispatch(data.enabled ? { mixerEnabled: true } : { mixerEnabled: false, mixerOpen: false })
    }
  }

  if (!settings) return <p className="text-sm text-muted-foreground">Retours musiciens…</p>

  const connected = settings.connection === 'connected'
  return (
    <div className="grid gap-3" data-testid="mixer-settings">
      <div className="flex items-center space-x-2">
        <Switch id="mixer-enabled" checked={settings.enabled} onClick={() => void update({ enabled: !settings.enabled })} />
        <SettingEmoji emoji="🎧" />
        <Label htmlFor="mixer-enabled">Retours musiciens</Label>
      </div>
      {!settings.enabled ? (
        <p className="text-xs text-muted-foreground">Désactivés : les musiciens ne voient aucun bouton 🎧.</p>
      ) : (
        <>
          <div className="rounded-md bg-muted p-2 text-xs" data-testid="mixer-connection">
            <span className={connected ? 'text-green-600 dark:text-green-400' : 'text-muted-foreground'}>●</span>{' '}
            {connected ? (
              <>
                <b>{settings.model || 'Table'}</b> {CONNECTION_TEXT.connected} · {settings.connectedIp}
              </>
            ) : (
              CONNECTION_TEXT[settings.connection]
            )}
            <div className="mt-1">
              {editingIp ? (
                <form
                  className="flex gap-1"
                  onSubmit={(e) => {
                    e.preventDefault()
                    setEditingIp(false)
                    void update({ ip: ipDraft })
                  }}
                >
                  <Input className="h-8 text-base" value={ipDraft} placeholder="Auto (laisser vide)" onChange={(e) => setIpDraft(e.target.value)} aria-label="IP de la table" />
                  <Button size="sm" type="submit">OK</Button>
                </form>
              ) : (
                <button data-testid="mixer-ip" className="text-primary underline-offset-2 hover:underline" onClick={() => { setIpDraft(settings.ip); setEditingIp(true) }}>
                  {settings.ip ? `IP saisie : ${settings.ip} (changer)` : 'Trouvée automatiquement · saisir l’IP'}
                </button>
              )}
            </div>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm">
              Code : <b className="tracking-widest text-lg" data-testid="mixer-admin-code">{settings.code}</b>
            </span>
            <Button size="sm" variant="outline" onClick={() => void update({ newCode: true })}>Nouveau code</Button>
          </div>
          <div>
            <p className="mb-1 text-xs text-muted-foreground">Retours proposés aux musiciens</p>
            <div className="flex flex-wrap gap-1">
              {(settings.allBuses.length ? settings.allBuses : [1, 2, 3, 4, 5, 6].map((n) => ({ n, name: `Bus ${n}`, color: '#6b7280' }))).map((b) => {
                const on = settings.buses.includes(b.n)
                return (
                  <button
                    key={b.n}
                    aria-pressed={on}
                    onClick={() => void update({ buses: on ? settings.buses.filter((x) => x !== b.n) : [...settings.buses, b.n] })}
                    className={`flex items-center gap-1 rounded-md border px-2 py-1 text-xs ${on ? 'border-primary bg-primary/20 font-semibold' : 'opacity-60'}`}
                  >
                    <span className="inline-block h-2 w-2 rounded-full" style={{ background: b.color }} />
                    {b.n} · {b.name}
                  </button>
                )
              })}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Jamais modifiables : façade, mutes, EQ, effets, scènes.</p>
          </div>
        </>
      )}
    </div>
  )
}
