import { useDispatch, useStore } from '@/store'
import { socket } from '@/utils/socket'
import {
  isVisibleSource,
  readMixerBus,
  readMixerCode,
  readMixerGroups,
  saveMixerBus,
  saveMixerCode,
  saveMixerGroups
} from '@/lib/mixerLocal'
import { fetchMixerState, setMixerLevelEndpoint, watchMixerMetersEndpoint } from '@shared/endpoints/mixer'
import { mixerLevelChanged, mixerMetersChanged, mixerStateChanged } from '@shared/messages/mixer'
import { METER_FLOOR_DB, XR18_SOURCE_IDS } from '@shared/lib/mixer/driver'
import { GROUP_MIN, UNITY_POSITIONS, applyGroupMove, type MixerGroup } from '@shared/lib/mixer/groups'
import type { MixerAuth, MixerFaderKey, MixerMeters, MixerState } from '@shared/types/mixer'
import { AxiosError } from 'axios'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { MixerCodePrompt } from './MixerCodePrompt'
import { MixerFader } from './MixerFader'
import { MixerGroupsEditor } from './MixerGroupsEditor'
import { GROUP_COLORS } from './groupColors'

type Access = 'checking' | 'code' | 'ok'

function errorReason(error: unknown): string | undefined {
  if (error instanceof AxiosError) {
    const data: unknown = error.response?.data
    if (typeof data === 'object' && data !== null && 'reason' in data) return String((data as { reason: unknown }).reason)
  }
  return undefined
}

function isMixerState(value: unknown): value is MixerState {
  return typeof value === 'object' && value !== null && 'sources' in value && 'buses' in value
}

/** How often an open panel tells the server it still wants the signal levels. */
const METERS_WATCH_EVERY_MS = 5000

function adminId(): number | undefined {
  const id = Number(window.localStorage.getItem('userId'))
  return Number.isFinite(id) && id > 0 ? id : undefined
}

/**
 * "Mon retour": opened beside the grid, over its right part, without resizing it (the grid keeps its
 * layout and keeps following the scroll). Master + 4 groups stay on the left, channels scroll on the right.
 */
export function MixerPanel(): ReactElement | null {
  const { mixerOpen, mixerEnabled, isAdmin } = useStore()
  const dispatch = useDispatch()
  const [access, setAccess] = useState<Access>('checking')
  const [state, setState] = useState<MixerState | null>(null)
  const [bus, setBus] = useState<number | null>(readMixerBus())
  const [picking, setPicking] = useState(false)
  const [filter, setFilter] = useState(-1)
  const [showAll, setShowAll] = useState(false)
  const [groups, setGroups] = useState<MixerGroup[]>([])
  const [groupPos, setGroupPos] = useState<number[]>(UNITY_POSITIONS)
  const [editing, setEditing] = useState(false)
  const [notice, setNotice] = useState('')
  const [meters, setMeters] = useState<MixerMeters | null>(null)
  const dragging = useRef(new Set<string>())
  const pending = useRef(new Map<MixerFaderKey, number>())
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const auth = useCallback((): MixerAuth => (isAdmin ? { userId: adminId() } : { code: readMixerCode() }), [isAdmin])
  const close = useCallback(() => dispatch({ mixerOpen: false }), [dispatch])

  const handleError = useCallback(
    (error: unknown): void => {
      const reason = errorReason(error)
      if (reason === 'bad-code') {
        saveMixerCode(null)
        setAccess('code')
      } else if (reason === 'disabled') {
        close()
      } else if (reason === 'offline') {
        setNotice('Table non connectée : réglage non envoyé.')
      }
    },
    [close]
  )

  const load = useCallback(async (): Promise<boolean> => {
    try {
      const data = await fetchMixerState.call(auth())
      if (!isMixerState(data)) return false
      setState(data)
      setAccess('ok')
      return true
    } catch (error) {
      handleError(error)
      if (errorReason(error) === undefined) setNotice('Serveur injoignable.')
      return false
    }
  }, [auth, handleError])

  useEffect(() => {
    if (!mixerOpen) return
    setNotice('')
    if (!isAdmin && !readMixerCode()) setAccess('code')
    else {
      setAccess('checking')
      void load()
    }
  }, [mixerOpen, isAdmin, load])

  // switched off by the admin while open
  useEffect(() => {
    if (!mixerEnabled && mixerOpen) close()
  }, [mixerEnabled, mixerOpen, close])

  mixerStateChanged.client.useMessage(
    socket,
    (next) => {
      if (access === 'ok') setState(next)
    },
    [access]
  )

  mixerLevelChanged.client.useMessage(socket, (change) => {
    if (change.bus === bus && dragging.current.has(change.key)) return
    setState((s) => {
      if (!s) return s
      if (change.key === 'master') return { ...s, busLevels: { ...s.busLevels, [change.bus]: change.value } }
      return { ...s, sends: { ...s.sends, [change.bus]: { ...s.sends[change.bus], [change.key]: change.value } } }
    })
  }, [bus])

  // signal levels: only while the panel is open and unlocked
  useEffect(() => {
    if (!mixerOpen || access !== 'ok') return
    const watch = (): void => {
      watchMixerMetersEndpoint.call(auth()).catch(() => {
        /* meters are a bonus: faders keep working without them */
      })
    }
    watch()
    const id = setInterval(watch, METERS_WATCH_EVERY_MS)
    return () => {
      clearInterval(id)
      setMeters(null)
    }
  }, [mixerOpen, access, auth])

  mixerMetersChanged.client.useMessage(
    socket,
    (next) => {
      if (mixerOpen && access === 'ok') setMeters(next)
    },
    [mixerOpen, access]
  )

  const sourceMeter = (id: string): number | undefined => {
    if (!meters) return undefined
    const i = XR18_SOURCE_IDS.indexOf(id)
    return i < 0 ? undefined : (meters.sources[i] ?? METER_FLOOR_DB)
  }
  const groupMeter = (ids: string[]): number | undefined =>
    meters ? ids.reduce((m, id) => Math.max(m, sourceMeter(id) ?? METER_FLOOR_DB), METER_FLOOR_DB) : undefined

  const offeredBus = state?.buses.find((b) => b.n === bus) ?? null
  const sources = useMemo(() => (state ? state.sources.filter((s) => showAll || isVisibleSource(s)) : []), [state, showAll])
  const hiddenCount = state ? state.sources.filter((s) => !isVisibleSource(s)).length : 0

  // groups are per bus and per device
  useEffect(() => {
    if (!state || !offeredBus) return
    setGroups(readMixerGroups(offeredBus.n, state.sources))
    setGroupPos(UNITY_POSITIONS)
    setFilter(-1)
    // re-read only when the bus or the set of channels changes, not on every level
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offeredBus?.n, state?.sources.map((s) => s.name).join('|')])

  function flush(): void {
    timer.current = null
    const b = bus
    if (b === null) return
    const entries = [...pending.current.entries()]
    pending.current.clear()
    for (const [key, value] of entries) {
      setMixerLevelEndpoint.call({ ...auth(), bus: b, key, value }).catch(handleError)
    }
  }

  function setLevel(key: MixerFaderKey, value: number): void {
    if (bus === null) return
    setNotice('')
    setState((s) => {
      if (!s) return s
      if (key === 'master') return { ...s, busLevels: { ...s.busLevels, [bus]: value } }
      return { ...s, sends: { ...s.sends, [bus]: { ...s.sends[bus], [key]: value } } }
    })
    pending.current.set(key, value)
    if (!timer.current) timer.current = setTimeout(flush, 60)
  }

  function moveGroup(index: number, value: number): void {
    if (!state || bus === null) return
    const members = Object.fromEntries(groups[index].ids.map((id) => [id, state.sends[bus]?.[id] ?? 0]))
    const changed = applyGroupMove(groupPos[index], value, members)
    for (const [id, v] of Object.entries(changed)) setLevel(id, v)
    setGroupPos((p) => p.map((x, i) => (i === index ? value : x)))
  }

  function changeGroups(next: MixerGroup[]): void {
    setGroups(next)
    if (bus !== null) saveMixerGroups(bus, next)
  }

  function chooseBus(n: number): void {
    saveMixerBus(n)
    setBus(n)
    setPicking(false)
  }

  async function submitCode(code: string): Promise<boolean> {
    saveMixerCode(code)
    const ok = await load()
    if (!ok) saveMixerCode(null)
    return ok
  }

  const drag = (key: string) => (on: boolean): void => {
    if (on) dragging.current.add(key)
    else dragging.current.delete(key)
  }

  if (!mixerOpen) return null

  const shown = filter < 0 ? sources : sources.filter((s) => groups[filter]?.ids.includes(s.id))
  const needPick = access === 'ok' && state !== null && (picking || !offeredBus)

  return (
    <aside
      className="fixed bottom-0 right-0 top-16 z-40 flex w-[min(660px,100vw)] flex-col border-l bg-background shadow-2xl"
      data-testid="mixer-panel"
      aria-label="Mon retour"
    >
      <div className="flex h-14 flex-none items-center gap-2 border-b px-3">
        <button className="h-10 rounded-lg border bg-muted px-3 font-semibold" onClick={close}>‹ Grille</button>
        <span className="font-bold">🎧 Mon retour</span>
        {access === 'ok' && state && (
          <button
            className="flex h-10 items-center gap-2 rounded-full border bg-muted px-3 font-bold"
            onClick={() => setPicking((p) => !p)}
            data-testid="mixer-bus"
          >
            {offeredBus ? (
              <>
                <span className="inline-block h-2 w-2 rounded-full" style={{ background: offeredBus.color }} />
                {offeredBus.n} · {offeredBus.name} ▾
              </>
            ) : (
              'Choisir ▾'
            )}
          </button>
        )}
        {state && state.connection !== 'connected' && <span className="text-xs text-destructive">● table non connectée</span>}
        <span className="flex-1" />
        {access === 'ok' && offeredBus && (
          <button className="h-10 rounded-lg border bg-muted px-3 font-semibold" onClick={() => setEditing(true)} data-testid="mixer-groups-button">
            ✎ Groupes
          </button>
        )}
      </div>

      {access === 'code' && <MixerCodePrompt onSubmit={submitCode} onCancel={close} />}
      {access === 'checking' && <p className="p-6 text-muted-foreground">Connexion…</p>}

      {needPick && state && (
        <div className="p-4" data-testid="mixer-bus-picker">
          <p className="mb-1 text-lg font-bold">Quel est ton retour ?</p>
          <p className="mb-3 text-sm text-muted-foreground">Les noms viennent de la table. Tu pourras changer plus tard.</p>
          <div className="grid gap-2">
            {state.buses.map((b) => (
              <button
                key={b.n}
                onClick={() => chooseBus(b.n)}
                className={`flex h-14 items-center gap-3 rounded-xl border px-4 text-left ${b.n === bus ? 'border-primary ring-2 ring-primary' : ''}`}
              >
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-muted font-bold" style={{ boxShadow: `inset 0 -3px 0 ${b.color}` }}>
                  {b.n}
                </span>
                <span className="font-bold">{b.name}</span>
              </button>
            ))}
            {state.buses.length === 0 && <p className="text-sm text-muted-foreground">Aucun retour proposé pour l’instant.</p>}
          </div>
        </div>
      )}

      {access === 'ok' && state && offeredBus && !needPick && bus !== null && (
        <>
          <div className="flex flex-none gap-2 overflow-x-auto border-b px-3 py-2">
            {[-1, 0, 1, 2, 3].map((i) => (
              <button
                key={i}
                onClick={() => setFilter(i)}
                className={`flex h-9 flex-none items-center gap-2 rounded-full border px-3 text-sm ${filter === i ? 'border-primary bg-primary font-bold text-primary-foreground' : ''}`}
              >
                {i >= 0 && <span className="inline-block h-2 w-2 rounded-full" style={{ background: GROUP_COLORS[i] }} />}
                {i < 0 ? 'Tout' : groups[i]?.name}
              </button>
            ))}
          </div>
          <div className="flex flex-none border-b text-xs font-extrabold tracking-wide text-muted-foreground">
            <span className="w-[340px] flex-none bg-muted px-2 py-1 text-foreground">MES GROUPES</span>
            <span className="w-5 flex-none bg-primary" />
            <span className="flex-1 px-2 py-1">VOIES{filter >= 0 ? ` · ${groups[filter]?.name}` : ''} →</span>
            {hiddenCount > 0 && (
              <button className="px-2 py-1 font-semibold text-primary" onClick={() => setShowAll((v) => !v)}>
                {showAll ? 'Cacher les voies sans nom' : `Tout afficher (+${hiddenCount})`}
              </button>
            )}
          </div>
          <div className="flex min-h-0 flex-1">
            <div className="flex flex-none bg-muted/60" data-testid="mixer-groups-zone">
              <MixerFader
                label={offeredBus.name}
                color={offeredBus.color}
                sub="Général"
                value={state.busLevels[bus] ?? 0}
                onChange={(v) => setLevel('master', v)}
                onDragChange={drag('master')}
                meter={meters ? (meters.buses[bus - 1] ?? METER_FLOOR_DB) : undefined}
                testId="mixer-master"
              />
              {groups.map((g, i) => (
                <MixerFader
                  key={i}
                  label={g.name}
                  color={GROUP_COLORS[i]}
                  sub={`Groupe · ${g.ids.length}`}
                  value={groupPos[i]}
                  min={GROUP_MIN}
                  onChange={(v) => moveGroup(i, v)}
                  meter={groupMeter(g.ids)}
                  testId={`mixer-group-${i}`}
                />
              ))}
            </div>
            <div
              className="w-5 flex-none border-x-2 border-primary"
              style={{ background: 'repeating-linear-gradient(45deg, hsl(var(--background)) 0 6px, hsl(var(--muted)) 6px 12px)' }}
              aria-hidden
            />
            <div className="flex flex-1 overflow-x-auto overflow-y-hidden" data-testid="mixer-sources">
              {shown.map((s) => {
                const owner = groups.findIndex((g) => g.ids.includes(s.id))
                return (
                  <MixerFader
                    key={s.id}
                    label={s.name || s.id}
                    color={s.color}
                    muted={s.muted}
                    sub={
                      s.muted ? (
                        'coupée table'
                      ) : owner >= 0 ? (
                        <span>
                          <span className="mr-1 inline-block h-[7px] w-[7px] rounded-full" style={{ background: GROUP_COLORS[owner] }} />
                          {groups[owner].name}
                        </span>
                      ) : (
                        ''
                      )
                    }
                    value={state.sends[bus]?.[s.id] ?? 0}
                    onChange={(v) => setLevel(s.id, v)}
                    onDragChange={drag(s.id)}
                    meter={sourceMeter(s.id)}
                    testId={`mixer-source-${s.id}`}
                  />
                )
              })}
              {shown.length === 0 && <p className="p-4 text-sm text-muted-foreground">Aucune voie dans ce groupe : ✎ Groupes pour en ajouter.</p>}
            </div>
          </div>
          {notice && <p className="flex-none border-t px-3 py-2 text-sm text-destructive">{notice}</p>}
          <MixerGroupsEditor
            open={editing}
            busLabel={`Retour ${offeredBus.n} · ${offeredBus.name}`}
            groups={groups}
            sources={state.sources.filter(isVisibleSource)}
            onChange={changeGroups}
            onClose={() => setEditing(false)}
          />
        </>
      )}
    </aside>
  )
}
