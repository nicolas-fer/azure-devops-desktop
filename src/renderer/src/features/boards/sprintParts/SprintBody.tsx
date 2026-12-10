// Corpo do sprint: carrega os itens e mostra a aba escolhida (Taskboard, Backlog, Capacidade ou Analytics).
import { useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useMe, isMe } from '@/lib/context'
import type { Zone } from '@/lib/zones'
import { ErrorBox, QueryView, SidePanel } from '@/components/ui'
import { asIdentity, patchWorkItem, useBacklogConfig, useStateZones, wiKey, type TeamIteration, type WorkItem } from '../lib'
import { WorkItemForm } from '../WorkItemForm'
import { AnalyticsTab } from './Analytics'
import { CapacityTab } from './CapacityTab'
import { errMsg, useSprintItems, useTeamMembers } from './common'
import { SprintBacklog } from './SprintBacklog'
import { Taskboard } from './Taskboard'

export type Tab = 'taskboard' | 'backlog' | 'capacidade' | 'analytics'

export function SprintBody({ org, project, team, sprint, tab, iterations }: { org: string; project: string; team: string; sprint: TeamIteration; tab: Tab; iterations: TeamIteration[] }) {
  const qc = useQueryClient()
  const me = useMe(org)
  const [openId, setOpenId] = useState<number | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const items = useSprintItems(org, project, sprint)
  const all: WorkItem[] = useMemo(() => items.data ?? [], [items.data])
  const members = useTeamMembers(org, project, team)
  // Tipos do nível de tarefas vêm do time (com bugs "como tarefas", Bug entra junto com Task)
  const backlog = useBacklogConfig(org, project, team)
  const taskTypes = backlog.data?.taskTypes ?? ['Task']
  const requirementTypes = backlog.data?.requirementTypes ?? []
  const types = useMemo(() => [...new Set(all.map((w) => w.fields['System.WorkItemType']))], [all])
  const zones = useStateZones(org, project, [...types, ...taskTypes])
  // Colunas = união dos estados dos tipos de tarefa, na ordem do primeiro tipo
  const taskStates = [...new Map(taskTypes.flatMap((t) => zones.states(t)).map((s) => [s.name, s] as const)).values()]
  const isMineW = (w: WorkItem) => isMe(me.data, asIdentity(w.fields['System.AssignedTo']))
  const zoneOf = (w: WorkItem): Zone => zones.zone(w.fields['System.WorkItemType'], w.fields['System.State'])
  const invalidate = () => qc.invalidateQueries({ queryKey: wiKey(org, project) })

  const setState = useMutation({
    mutationFn: ({ w, state }: { w: WorkItem; state: string }) => patchWorkItem(org, project, w.id, [{ op: 'add', path: '/fields/System.State', value: state }]),
    onSuccess: () => {
      setErr(null)
      invalidate()
    },
    onError: (e) => setErr(errMsg(e))
  })

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <QueryView query={items} emptyTitle="Nenhum item neste sprint" empty={() => false}>
        {() =>
          tab === 'taskboard' ? (
            <Taskboard
              org={org}
              project={project}
              team={team}
              sprint={sprint}
              items={all}
              taskTypes={taskTypes}
              requirementTypes={requirementTypes}
              states={taskStates.filter((s) => s.category !== 'Removed')}
              zone={zoneOf}
              stateZone={(s) => zones.zone(taskTypes.find((t) => zones.states(t).some((x) => x.name === s)) ?? taskTypes[0], s)}
              mine={isMineW}
              members={members.data ?? []}
              iterations={iterations}
              onOpen={setOpenId}
              onMove={(w, s) => setState.mutate({ w, state: s })}
            />
          ) : tab === 'backlog' ? (
            <SprintBacklog org={org} project={project} sprint={sprint} items={all} iterations={iterations} zone={zoneOf} mine={isMineW} openId={openId} onOpen={setOpenId} />
          ) : tab === 'capacidade' ? (
            <CapacityTab org={org} project={project} team={team} sprint={sprint} iterations={iterations} />
          ) : (
            <AnalyticsTab org={org} project={project} team={team} sprint={sprint} taskItems={all.filter((w) => taskTypes.includes(w.fields['System.WorkItemType']))} taskTypes={taskTypes} requirementTypes={requirementTypes} />
          )
        }
      </QueryView>
      {err && <ErrorBox error={err} onRetry={() => setErr(null)} />}
      <SidePanel open={openId !== null} onClose={() => setOpenId(null)} title={openId ? `#${openId}` : ''}>
        {openId !== null && <WorkItemForm org={org} project={project} id={openId} onOpen={setOpenId} onDeleted={() => setOpenId(null)} />}
      </SidePanel>
    </div>
  )
}
