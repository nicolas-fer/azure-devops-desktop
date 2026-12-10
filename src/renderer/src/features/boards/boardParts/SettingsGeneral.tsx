// Configurações > Geral: Backlogs, Dias úteis e Trabalho com bugs (_apis/work/teamsettings).
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ado } from '@/lib/api'
import { ErrorBox, Loading } from '@/components/ui'
import { teamPath, useBacklogLevels } from '../lib'
import { useTeamSettings, type TeamSettings } from './boardApi'
import { errMsg, SaveBar, SectionTitle, type SettingsCtx } from './SettingsShared'

const DAYS: [string, string][] = [
  ['monday', 'Segunda-feira'],
  ['tuesday', 'Terça-feira'],
  ['wednesday', 'Quarta-feira'],
  ['thursday', 'Quinta-feira'],
  ['friday', 'Sexta-feira'],
  ['saturday', 'Sábado'],
  ['sunday', 'Domingo']
]
const BUGS: [NonNullable<TeamSettings['bugsBehavior']>, string, string][] = [
  ['asRequirements', 'Bugs aparecem com os requisitos', 'Bugs entram no backlog junto com User Stories e itens equivalentes.'],
  ['asTasks', 'Bugs aparecem com as tarefas', 'Bugs ficam como filhos dos requisitos, junto com as tarefas.'],
  ['off', 'Bugs não aparecem nos backlogs e quadros', 'Bugs são tratados fora dos backlogs do time.']
]

function useSaveSettings(ctx: SettingsCtx) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: Partial<TeamSettings>) => ado({ org: ctx.org, path: `${teamPath(ctx.project, ctx.team)}/_apis/work/teamsettings`, method: 'PATCH', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: [ctx.org, ctx.project] })
  })
}

function BacklogsEditor({ ctx, initial }: { ctx: SettingsCtx; initial: TeamSettings }) {
  const levels = useBacklogLevels(ctx.org, ctx.project, ctx.team)
  const [vis, setVis] = useState<Record<string, boolean>>(() => ({ ...(initial.backlogVisibilities ?? {}) }))
  const save = useSaveSettings(ctx)
  const list = (levels.data ?? []).filter((l) => l.type !== 'task')
  return (
    <div>
      <SectionTitle title="Backlogs" hint="Níveis de backlog que o time usa. Épicos, Features e requisitos." />
      {levels.isLoading && <Loading />}
      <div className="flex flex-col gap-1">
        {list.map((l) => (
          <label key={l.id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={vis[l.id] ?? l.type === 'requirement'} disabled={l.type === 'requirement'} onChange={(e) => setVis({ ...vis, [l.id]: e.target.checked })} />
            {l.name}
            {l.type === 'requirement' && <span className="text-[12px] text-muted">(sempre ativo)</span>}
          </label>
        ))}
      </div>
      <SaveBar onSave={() => save.mutate({ backlogVisibilities: vis })} saving={save.isPending} error={save.isError ? errMsg(save.error) : null} saved={save.isSuccess} />
    </div>
  )
}

function DaysEditor({ ctx, initial }: { ctx: SettingsCtx; initial: TeamSettings }) {
  const [days, setDays] = useState<string[]>(initial.workingDays ?? [])
  const save = useSaveSettings(ctx)
  return (
    <div>
      <SectionTitle title="Dias úteis" hint="Dias contados na capacidade e no burndown do sprint." />
      <div className="flex flex-col gap-1">
        {DAYS.map(([k, label]) => (
          <label key={k} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={days.includes(k)} onChange={(e) => setDays(e.target.checked ? [...days, k] : days.filter((d) => d !== k))} />
            {label}
          </label>
        ))}
      </div>
      <SaveBar onSave={() => save.mutate({ workingDays: days })} saving={save.isPending} error={save.isError ? errMsg(save.error) : null} saved={save.isSuccess} />
    </div>
  )
}

function BugsEditor({ ctx, initial }: { ctx: SettingsCtx; initial: TeamSettings }) {
  const [v, setV] = useState<NonNullable<TeamSettings['bugsBehavior']>>(initial.bugsBehavior ?? 'asRequirements')
  const save = useSaveSettings(ctx)
  return (
    <div>
      <SectionTitle title="Trabalho com bugs" hint="Como os bugs aparecem nos backlogs e quadros deste time." />
      <div className="flex flex-col gap-2">
        {BUGS.map(([k, label, hint]) => (
          <label key={k} className="flex items-start gap-2 text-sm">
            <input type="radio" name="bugs" className="mt-1" checked={v === k} onChange={() => setV(k)} />
            <span>
              {label}
              <span className="block text-[12px] text-muted">{hint}</span>
            </span>
          </label>
        ))}
      </div>
      <SaveBar onSave={() => save.mutate({ bugsBehavior: v })} saving={save.isPending} error={save.isError ? errMsg(save.error) : null} saved={save.isSuccess} />
    </div>
  )
}

export function GeneralSection({ ctx, kind }: { ctx: SettingsCtx; kind: 'backlogs' | 'days' | 'bugs' }) {
  const q = useTeamSettings(ctx.org, ctx.project, ctx.team)
  if (q.isLoading) return <Loading />
  if (q.isError || !q.data) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />
  return kind === 'backlogs' ? <BacklogsEditor ctx={ctx} initial={q.data} /> : kind === 'days' ? <DaysEditor ctx={ctx} initial={q.data} /> : <BugsEditor ctx={ctx} initial={q.data} />
}
