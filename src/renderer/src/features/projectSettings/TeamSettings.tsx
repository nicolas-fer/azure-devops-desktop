import { AdoIcon } from '@/components/AdoIcon'
import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ado, seg, type Team } from '@/lib/api'
import { useTeams } from '@/lib/context'
import { Badge, Button, Code, Empty, ErrorBox, Field, IconButton, Loading, Section, Select, Table } from '@/components/ui'
import { errMsg, useProjectDetail } from './shared'
import { areaValue, dateInput, flattenNodes, useClassificationTree } from './classification'

export interface TeamSettingsDto {
  backlogIteration?: { id?: string; name: string; path: string }
  defaultIteration?: { id?: string; name: string; path: string } | null
  defaultIterationMacro?: string | null
  bugsBehavior?: string
  workingDays?: string[]
  backlogVisibilities?: Record<string, boolean>
}

interface TeamIteration {
  id: string
  name: string
  path: string
  attributes?: { startDate?: string; finishDate?: string; timeFrame?: string }
}

interface TeamFieldValues {
  defaultValue: string
  values: { value: string; includeChildren: boolean }[]
}

const DAYS: Record<string, string> = {
  monday: 'Segunda',
  tuesday: 'Terça',
  wednesday: 'Quarta',
  thursday: 'Quinta',
  friday: 'Sexta',
  saturday: 'Sábado',
  sunday: 'Domingo'
}
const DAY_ORDER = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']

const BUGS: { value: string; label: string }[] = [
  { value: 'asRequirements', label: 'Os bugs são gerenciados com os requisitos' },
  { value: 'asTasks', label: 'Os bugs são gerenciados com as tarefas' },
  { value: 'off', label: 'Os bugs não são gerenciados em backlogs e quadros' }
]

const BACKLOG_LABELS: Record<string, string> = {
  'Microsoft.EpicCategory': 'Épicos',
  'Microsoft.FeatureCategory': 'Funcionalidades',
  'Microsoft.RequirementCategory': 'Requisitos'
}

const timeFrameLabel = (t?: string) => (t === 'current' ? 'Atual' : t === 'future' ? 'Futura' : t === 'past' ? 'Passada' : '—')

export function TeamSettings({ org, project }: { org: string; project: string }) {
  const teams = useTeams(org, project)
  const detail = useProjectDetail(org, project)
  const [teamId, setTeamId] = useState<string>('')

  useEffect(() => {
    if (!teamId && teams.data?.length) {
      const def = teams.data.find((t) => t.id === detail.data?.defaultTeam?.id) ?? teams.data[0]
      setTeamId(def.id)
    }
  }, [teams.data, detail.data, teamId])

  if (teams.isLoading) return <Loading />
  if (teams.isError) return <div className="p-6"><ErrorBox error={teams.error} onRetry={() => teams.refetch()} /></div>
  if (!teams.data?.length) return <Empty title="Nenhum time neste projeto" />
  const team = teams.data.find((t) => t.id === teamId) ?? teams.data[0]

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex items-center gap-3">
        <span className="colhead">Time</span>
        <Select value={team.id} onChange={(e) => setTeamId(e.target.value)} className="w-64">
          {teams.data.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
      </div>
      <TeamIterations org={org} project={project} team={team} />
      <TeamAreas org={org} project={project} team={team} />
    </div>
  )
}

export function useTeamSettingsQuery(org: string, project: string, team: Team) {
  return useQuery({
    queryKey: ['ps', org, project, 'team-board', team.id],
    queryFn: () => ado<TeamSettingsDto>({ org, path: `${seg(project)}/${seg(team.name)}/_apis/work/teamsettings` })
  })
}

export function TeamGeneralSettings({ org, project, team }: { org: string; project: string; team: Team }) {
  const q = useTeamSettingsQuery(org, project, team)
  if (q.isLoading) return <Loading />
  if (q.isError) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />
  if (!q.data) return null
  return <TeamGeneralForm key={team.id} org={org} project={project} team={team} initial={q.data} />
}

function TeamGeneralForm({
  org,
  project,
  team,
  initial
}: {
  org: string
  project: string
  team: Team
  initial: TeamSettingsDto
}) {
  const qc = useQueryClient()
  const [workingDays, setWorkingDays] = useState<string[]>(initial.workingDays ?? [])
  const [bugsBehavior, setBugsBehavior] = useState<string>(initial.bugsBehavior ?? 'asRequirements')
  const [backlogVisibilities, setBacklogVisibilities] = useState<Record<string, boolean>>(initial.backlogVisibilities ?? {})
  const [saved, setSaved] = useState(false)

  const save = useMutation({
    mutationFn: () =>
      ado({
        org,
        method: 'PATCH',
        path: `${seg(project)}/${seg(team.name)}/_apis/work/teamsettings`,
        body: { workingDays, bugsBehavior, backlogVisibilities }
      }),
    onSuccess: () => {
      setSaved(true)
      qc.invalidateQueries({ queryKey: ['ps', org, project, 'team-board', team.id] })
    }
  })

  const toggleDay = (day: string) => {
    setSaved(false)
    setWorkingDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]))
  }

  const toggleBacklog = (key: string) => {
    setSaved(false)
    setBacklogVisibilities((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const visEntries = Object.entries(backlogVisibilities)

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 xl:grid-cols-2">
        <Section title="Níveis de backlog visíveis">
          {visEntries.length === 0 ? (
            <div className="p-3 text-sm text-muted">Nenhuma configuração de backlog retornada.</div>
          ) : (
            <ul className="divide-y divide-border">
              {visEntries.map(([key, on]) => (
                <li key={key} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <label className="flex flex-1 cursor-pointer items-center gap-2">
                    <input type="checkbox" checked={!!on} onChange={() => toggleBacklog(key)} className="accent-accent" />
                    <span>{BACKLOG_LABELS[key] ?? key}</span>
                  </label>
                  {key.startsWith('Custom.') && <Badge>{key.slice(0, 20)}…</Badge>}
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Dias úteis">
          <div className="flex flex-wrap gap-2 p-3">
            {DAY_ORDER.map((day) => {
              const checked = workingDays.includes(day)
              return (
                <label
                  key={day}
                  className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-sm border px-2.5 text-[12px] font-semibold ${
                    checked ? 'border-accent bg-surface-2 text-fg' : 'border-border bg-surface text-muted'
                  }`}
                >
                  <input type="checkbox" checked={checked} onChange={() => toggleDay(day)} className="accent-accent" />
                  {DAYS[day]}
                </label>
              )
            })}
          </div>
        </Section>

        <Section title="Trabalho com bugs" className="xl:col-span-2">
          <div className="flex flex-col gap-2 p-3 text-sm">
            {BUGS.map((opt) => (
              <label key={opt.value} className="flex cursor-pointer items-center gap-2">
                <input
                  type="radio"
                  name={`bugs-${team.id}`}
                  value={opt.value}
                  checked={bugsBehavior === opt.value}
                  onChange={() => {
                    setBugsBehavior(opt.value)
                    setSaved(false)
                  }}
                  className="accent-accent"
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>
        </Section>
      </div>

      {save.isError && <ErrorBox error={save.error} className="mx-0 my-0" />}
      <div className="flex items-center gap-3">
        <Button variant="primary" icon={<AdoIcon name="Save" size={16} className="size-3.5" />} loading={save.isPending} onClick={() => save.mutate()}>
          Salvar alterações
        </Button>
        {saved && <span className="text-sm text-done-ink">Configurações salvas.</span>}
      </div>
    </div>
  )
}

function useTeamIterations(org: string, project: string, team: Team) {
  return useQuery({
    queryKey: ['ps', org, project, 'team-iterations', team.id],
    queryFn: () =>
      ado<{ value: TeamIteration[] }>({ org, path: `${seg(project)}/${seg(team.name)}/_apis/work/teamsettings/iterations` }).then((d) => d.value ?? [])
  })
}

export function TeamIterations({ org, project, team }: { org: string; project: string; team: Team }) {
  const qc = useQueryClient()
  const settings = useTeamSettingsQuery(org, project, team)
  const selected = useTeamIterations(org, project, team)
  const tree = useClassificationTree(org, project, 'Iterations')
  const [pick, setPick] = useState('')
  const [error, setError] = useState<string | null>(null)
  const base = `${seg(project)}/${seg(team.name)}/_apis/work/teamsettings/iterations`

  const allNodes = useMemo(() => {
    if (!tree.data) return []
    return flattenNodes(tree.data).map((r) => ({
      id: r.node.identifier,
      label: r.isRoot ? project : '\\' + [project, ...r.chain].join('\\')
    }))
  }, [tree.data, project])

  const available = useMemo(() => {
    if (!tree.data) return []
    const taken = new Set((selected.data ?? []).map((i) => i.id))
    return flattenNodes(tree.data)
      .filter((r) => !r.isRoot && !taken.has(r.node.identifier))
      .map((r) => ({ id: r.node.identifier, label: '\\' + [project, 'Iteração', ...r.chain].join('\\') }))
  }, [tree.data, selected.data, project])

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['ps', org, project, 'team-iterations'] })
    qc.invalidateQueries({ queryKey: ['ps', org, project, 'team-board', team.id] })
  }

  const updateDefaults = useMutation({
    mutationFn: (body: { backlogIteration?: string; defaultIteration?: string; defaultIterationMacro?: string }) =>
      ado({
        org,
        method: 'PATCH',
        path: `${seg(project)}/${seg(team.name)}/_apis/work/teamsettings`,
        body
      }),
    onSuccess: () => {
      setError(null)
      invalidate()
    },
    onError: (e) => setError(errMsg(e))
  })

  const add = useMutation({
    mutationFn: (id: string) => ado({ org, method: 'POST', path: base, body: { id } }),
    onSuccess: () => {
      setPick('')
      setError(null)
      invalidate()
    },
    onError: (e) => setError(errMsg(e))
  })
  const remove = useMutation({
    mutationFn: (id: string) => ado({ org, method: 'DELETE', path: `${base}/${seg(id)}` }),
    onSuccess: () => {
      setError(null)
      invalidate()
    },
    onError: (e) => setError(errMsg(e))
  })

  const defaultValue = settings.data?.defaultIterationMacro === '@CurrentIteration'
    ? '@CurrentIteration'
    : settings.data?.defaultIteration?.id ?? '@CurrentIteration'

  return (
    <div className="flex flex-col gap-4">
      {settings.data && (
        <Section title="Iteração de backlog e iteração padrão">
          <div className="grid gap-4 p-3 sm:grid-cols-2">
            <Field label="Iteração de backlog">
              <Select
                value={settings.data.backlogIteration?.id ?? ''}
                disabled={updateDefaults.isPending || allNodes.length === 0}
                onChange={(e) => updateDefaults.mutate({ backlogIteration: e.target.value })}
                className="w-full"
              >
                {allNodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Iteração padrão">
              <Select
                value={defaultValue}
                disabled={updateDefaults.isPending || allNodes.length === 0}
                onChange={(e) =>
                  e.target.value === '@CurrentIteration'
                    ? updateDefaults.mutate({ defaultIterationMacro: '@CurrentIteration' })
                    : updateDefaults.mutate({ defaultIteration: e.target.value })
                }
                className="w-full"
              >
                <option value="@CurrentIteration">@CurrentIteration (atual)</option>
                {allNodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </Section>
      )}

      <Section title="Sprints selecionados">
        <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
          <Select value={pick} onChange={(e) => setPick(e.target.value)} className="min-w-72 flex-1" disabled={tree.isLoading || add.isPending}>
            <option value="">{tree.isLoading ? 'Carregando iterações…' : 'Adicionar sprint do projeto…'}</option>
            {available.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </Select>
          <Button icon={<AdoIcon name="CalculatorAddition" size={16} className="size-3.5" />} disabled={!pick} loading={add.isPending} onClick={() => add.mutate(pick)}>
            Adicionar
          </Button>
          {tree.isError && <ErrorBox error={tree.error} className="mx-0 my-0 w-full" />}
          {error && <ErrorBox error={error} className="mx-0 my-0 w-full" />}
        </div>
        {selected.isLoading && <Loading label="Carregando iterações do time…" />}
        {selected.isError && <ErrorBox error={selected.error} onRetry={() => selected.refetch()} />}
        {selected.data &&
          (selected.data.length === 0 ? (
            <div className="p-3 text-sm text-muted">Nenhuma iteração selecionada para este time.</div>
          ) : (
            <Table
              persistKey="projectSettings.teamSettings.iterations"
              rows={selected.data}
              rowKey={(i) => i.id}
              columns={[
                { key: 'name', header: 'Iteração', render: (i) => <span className="font-semibold">{i.name}</span>, sortValue: (i) => i.name },
                { key: 'path', header: 'Caminho', render: (i) => <Code>{i.path}</Code> },
                {
                  key: 'dates',
                  header: 'Período',
                  render: (i) => (
                    <span className="narrow text-muted">
                      {dateInput(i.attributes?.startDate) || '—'} → {dateInput(i.attributes?.finishDate) || '—'}
                    </span>
                  )
                },
                { key: 'tf', header: 'Situação', render: (i) => <Badge>{timeFrameLabel(i.attributes?.timeFrame)}</Badge> },
                {
                  key: 'act',
                  header: '',
                  align: 'right',
                  width: 48,
                  render: (i) => (
                    <IconButton title={`Remover ${i.name} do time`} onClick={() => remove.mutate(i.id)} disabled={remove.isPending}>
                      <AdoIcon name="Delete" size={16} className="size-3.5" />
                    </IconButton>
                  )
                }
              ]}
            />
          ))}
      </Section>
    </div>
  )
}

export function TeamAreas({ org, project, team }: { org: string; project: string; team: Team }) {
  const qc = useQueryClient()
  const base = `${seg(project)}/${seg(team.name)}/_apis/work/teamsettings/teamfieldvalues`
  const fv = useQuery({
    queryKey: ['ps', org, project, 'team-areas', team.id],
    queryFn: () => ado<TeamFieldValues>({ org, path: base })
  })
  const tree = useClassificationTree(org, project, 'Areas')
  const [pick, setPick] = useState('')
  const [error, setError] = useState<string | null>(null)

  const available = useMemo(() => {
    if (!tree.data || !fv.data) return []
    const taken = new Set(fv.data.values.map((v) => v.value))
    return flattenNodes(tree.data)
      .map((r) => ({ value: areaValue(project, r.chain), label: areaValue(project, r.chain) }))
      .filter((a) => !taken.has(a.value))
  }, [tree.data, fv.data, project])

  const save = useMutation({
    mutationFn: (next: TeamFieldValues) =>
      ado({ org, method: 'PATCH', path: base, contentType: 'application/json', body: next }),
    onSuccess: () => {
      setPick('')
      setError(null)
      qc.invalidateQueries({ queryKey: ['ps', org, project, 'team-areas'] })
    },
    onError: (e) => setError(errMsg(e))
  })

  if (fv.isLoading) return <Loading label="Carregando áreas do time…" />
  if (fv.isError) return <ErrorBox error={fv.error} onRetry={() => fv.refetch()} />
  if (!fv.data) return null
  const data = fv.data

  return (
    <Section title="Áreas do time">
      <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
        <Select value={pick} onChange={(e) => setPick(e.target.value)} className="min-w-72 flex-1" disabled={tree.isLoading || save.isPending}>
          <option value="">{tree.isLoading ? 'Carregando áreas…' : 'Adicionar área do projeto…'}</option>
          {available.map((a) => (
            <option key={a.value} value={a.value}>
              {a.label}
            </option>
          ))}
        </Select>
        <Button
          icon={<AdoIcon name="CalculatorAddition" size={16} className="size-3.5" />}
          disabled={!pick}
          loading={save.isPending}
          onClick={() => save.mutate({ defaultValue: data.defaultValue, values: [...data.values, { value: pick, includeChildren: false }] })}
        >
          Adicionar
        </Button>
        {tree.isError && <ErrorBox error={tree.error} className="mx-0 my-0 w-full" />}
        {error && <ErrorBox error={error} className="mx-0 my-0 w-full" />}
      </div>
      {data.values.length === 0 ? (
        <div className="p-3 text-sm text-muted">Nenhuma área selecionada para este time.</div>
      ) : (
        <Table
          persistKey="projectSettings.teamSettings.areas"
          rows={data.values}
          rowKey={(v) => v.value}
          columns={[
            {
              key: 'value',
              header: 'Área',
              render: (v) => (
                <span className="flex items-center gap-2">
                  <Code>{v.value}</Code>
                  {v.value === data.defaultValue && <Badge>Padrão</Badge>}
                </span>
              )
            },
            {
              key: 'children',
              header: 'Incluir sub-áreas',
              render: (v) => (
                <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={v.includeChildren}
                    disabled={save.isPending}
                    onChange={() =>
                      save.mutate({
                        defaultValue: data.defaultValue,
                        values: data.values.map((x) => (x.value === v.value ? { ...x, includeChildren: !x.includeChildren } : x))
                      })
                    }
                    className="accent-accent"
                  />
                  <span className="text-muted">{v.includeChildren ? 'Sim' : 'Não'}</span>
                </label>
              )
            },
            {
              key: 'act',
              header: '',
              align: 'right',
              width: 88,
              render: (v) => (
                <span className="flex justify-end gap-1">
                  <IconButton
                    title="Definir como área padrão"
                    disabled={v.value === data.defaultValue || save.isPending}
                    onClick={() => save.mutate({ defaultValue: v.value, values: data.values })}
                  >
                    <AdoIcon name="FavoriteStar" size={16} className="size-3.5" />
                  </IconButton>
                  <IconButton
                    title="Remover do time"
                    disabled={data.values.length === 1 || save.isPending}
                    onClick={() => {
                      const values = data.values.filter((x) => x.value !== v.value)
                      const defaultValue = v.value === data.defaultValue ? values[0].value : data.defaultValue
                      save.mutate({ defaultValue, values })
                    }}
                  >
                    <AdoIcon name="Delete" size={16} className="size-3.5" />
                  </IconButton>
                </span>
              )
            }
          ]}
        />
      )}
    </Section>
  )
}
