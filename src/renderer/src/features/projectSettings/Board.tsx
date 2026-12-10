import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { seg, webUrl, type Team } from '@/lib/api'
import { useScope, useTeams } from '@/lib/context'
import { Empty, ErrorBox, ExternalButton, Loading, PageHeader, Select, Tabs } from '@/components/ui'
import { useProjectDetail } from './shared'
import { TeamAreas, TeamGeneralSettings, TeamIterations } from './TeamSettings'
import { TeamTemplates } from './geralParts/TeamTemplates'

type Tab = 'general' | 'iterations' | 'areas' | 'templates'

const VALID_TABS: Tab[] = ['general', 'iterations', 'areas', 'templates']

export function Board() {
  const { org, project } = useScope()
  const [searchParams, setSearchParams] = useSearchParams()
  const teams = useTeams(org, project)
  const detail = useProjectDetail(org, project)

  const paramTeam = searchParams.get('team') ?? ''
  const paramTab = searchParams.get('tab') as Tab | null
  const [teamId, setTeamId] = useState(paramTeam)
  const [tab, setTab] = useState<Tab>(paramTab && VALID_TABS.includes(paramTab) ? paramTab : 'general')

  useEffect(() => {
    if (paramTeam) setTeamId(paramTeam)
  }, [paramTeam])

  useEffect(() => {
    if (paramTab && VALID_TABS.includes(paramTab)) setTab(paramTab)
  }, [paramTab])

  useEffect(() => {
    if (!teamId && teams.data?.length) {
      const def = teams.data.find((t) => t.id === detail.data?.defaultTeam?.id) ?? teams.data[0]
      setTeamId(def.id)
    }
  }, [teams.data, detail.data, teamId])

  const team: Team | undefined = teams.data?.find((t) => t.id === teamId) ?? teams.data?.[0]

  const onTeamChange = (nextId: string) => {
    setTeamId(nextId)
    const next = new URLSearchParams(searchParams)
    next.set('team', nextId)
    setSearchParams(next, { replace: true })
  }

  const onTabChange = (nextTab: Tab) => {
    setTab(nextTab)
    const next = new URLSearchParams(searchParams)
    next.set('tab', nextTab)
    setSearchParams(next, { replace: true })
  }

  return (
    <>
      <PageHeader
        title="Configuração do time"
        breadcrumb={<span>Configurações do projeto · {project}</span>}
        actions={
          <div className="flex items-center gap-2">
            {teams.data && teams.data.length > 0 && (
              <Select value={team?.id ?? ''} onChange={(e) => onTeamChange(e.target.value)} className="w-60">
                {teams.data.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            )}
            <ExternalButton url={webUrl(org, `${seg(project)}/_settings/work-team`)} />
          </div>
        }
      >
        <Tabs<Tab>
          value={tab}
          onChange={onTabChange}
          tabs={[
            { key: 'general', label: 'Geral' },
            { key: 'iterations', label: 'Iterações' },
            { key: 'areas', label: 'Áreas' },
            { key: 'templates', label: 'Templates' }
          ]}
        />
      </PageHeader>
      <div className="p-6">
        {teams.isLoading && <Loading />}
        {teams.isError && <ErrorBox error={teams.error} onRetry={() => teams.refetch()} />}
        {teams.data && teams.data.length === 0 && <Empty title="Nenhum time neste projeto" />}
        {team && (
          <>
            {tab === 'general' && <TeamGeneralSettings org={org} project={project} team={team} />}
            {tab === 'iterations' && <TeamIterations org={org} project={project} team={team} />}
            {tab === 'areas' && <TeamAreas org={org} project={project} team={team} />}
            {tab === 'templates' && <TeamTemplates org={org} project={project} team={team} />}
          </>
        )}
      </div>
    </>
  )
}
