// Sprints do time (hub Boards > Sprints), na ordem do portal: Taskboard, Backlog, Capacidade e Analytics.
// As partes da tela ficam em ./sprintParts.
import { useState } from 'react'
import { useScope } from '@/lib/context'
import { Empty, PageHeader, Tabs } from '@/components/ui'
import { useBacklogConfig, useCurrentTeam, useTeamIterations, type TeamIteration } from './lib'
import { range } from './sprintParts/common'
import { SprintBody, type Tab } from './sprintParts/SprintBody'
import { SprintHeaderActions } from './sprintParts/SprintHeader'

export function SprintsPage() {
  const { org, project } = useScope()
  const { teamName, teams, setTeam } = useCurrentTeam(org, project)
  const iterations = useTeamIterations(org, project, teamName)
  const backlog = useBacklogConfig(org, project, teamName)
  const [sprintId, setSprintId] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('taskboard')
  const list: TeamIteration[] = iterations.data ?? []
  const sprint: TeamIteration | undefined = list.find((i) => i.id === sprintId) ?? list.find((i) => i.attributes?.timeFrame === 'current') ?? list[0]

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <PageHeader
        title={sprint?.name ?? 'Sprints'}
        subtitle={sprint ? range(sprint.attributes?.startDate, sprint.attributes?.finishDate) : undefined}
        actions={
          <SprintHeaderActions
            org={org}
            project={project}
            team={teamName}
            teams={teams.data ?? []}
            setTeam={(t) => {
              setSprintId(null)
              setTeam(t)
            }}
            iterations={list}
            sprint={sprint}
            onSelect={setSprintId}
            onChanged={() => iterations.refetch()}
            taskTypes={backlog.data?.taskTypes ?? ['Task']}
            requirementTypes={backlog.data?.requirementTypes ?? []}
          />
        }
      >
        <Tabs
          tabs={[
            { key: 'taskboard', label: 'Taskboard' },
            { key: 'backlog', label: 'Backlog' },
            { key: 'capacidade', label: 'Capacidade' },
            { key: 'analytics', label: 'Analytics' }
          ]}
          value={tab}
          onChange={setTab}
        />
      </PageHeader>
      {!sprint ? iterations.isSuccess && <Empty title="Nenhum sprint configurado para este time" /> : <SprintBody org={org} project={project} team={teamName} sprint={sprint} tab={tab} iterations={list} />}
    </div>
  )
}
