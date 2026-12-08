import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { toggleInGroup, type MixerGroup } from '@shared/lib/mixer/groups'
import type { MixerSource } from '@shared/types/mixer'
import { useState, type ReactElement } from 'react'
import { GROUP_COLORS } from './groupColors'

interface MixerGroupsEditorProps {
  open: boolean
  busLabel: string
  groups: MixerGroup[]
  sources: MixerSource[]
  onChange: (groups: MixerGroup[]) => void
  onClose: () => void
}

/** "Mes groupes": the preparation (once, at soundcheck). Choose a group, touch the channels to put in it. */
export function MixerGroupsEditor({ open, busLabel, groups, sources, onChange, onClose }: MixerGroupsEditorProps): ReactElement {
  const [current, setCurrent] = useState(0)
  const group = groups[current]

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[760px]" data-testid="mixer-groups">
        <div className="flex items-center gap-3">
          <DialogTitle>Mes groupes</DialogTitle>
          <span className="text-sm text-muted-foreground">{busLabel} · sur cet appareil</span>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {groups.map((g, i) => (
            <button
              key={i}
              onClick={() => setCurrent(i)}
              className="flex h-11 items-center justify-center gap-2 rounded-lg border font-bold"
              style={i === current ? { borderColor: GROUP_COLORS[i], boxShadow: `inset 0 -4px 0 ${GROUP_COLORS[i]}` } : undefined}
            >
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: GROUP_COLORS[i] }} />
              {g.name}
            </button>
          ))}
        </div>
        <input
          className="h-11 rounded-lg border bg-muted px-3 text-base font-semibold"
          aria-label="Nom du groupe"
          value={group?.name ?? ''}
          onChange={(e) => onChange(groups.map((g, i) => (i === current ? { ...g, name: e.target.value } : g)))}
          onBlur={() => {
            if (!group?.name.trim()) onChange(groups.map((g, i) => (i === current ? { ...g, name: `Groupe ${i + 1}` } : g)))
          }}
        />
        <div className="grid max-h-[50vh] grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-5">
          {sources.map((s) => {
            const owner = groups.findIndex((g) => g.ids.includes(s.id))
            const inside = owner === current
            return (
              <button
                key={s.id}
                onClick={() => onChange(toggleInGroup(groups, current, s.id))}
                className="flex h-16 flex-col justify-between rounded-lg border p-2 text-left"
                style={inside ? { borderColor: GROUP_COLORS[current], background: `${GROUP_COLORS[current]}33` } : undefined}
                aria-pressed={inside}
              >
                <span className="flex items-center gap-1 font-bold">
                  <span className="inline-block h-2 w-2 flex-none rounded-full" style={{ background: s.color }} />
                  <span className="truncate">{s.name}</span>
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {inside ? `✓ dans ${group.name}` : owner >= 0 ? `dans ${groups[owner].name}` : 'aucun groupe'}
                </span>
              </button>
            )
          })}
        </div>
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>Touche une voie pour la mettre dans « {group?.name} » (ou l’en retirer).</span>
          <Button onClick={onClose}>Terminé</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
