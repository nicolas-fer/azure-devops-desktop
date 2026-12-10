import { AdoIcon } from '@/components/AdoIcon'
import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ado, adoList, seg, webUrl, type IdentityRef, type Team } from '@/lib/api'
import { useScope, useTeams } from '@/lib/context'
import {
  Avatar,
  Badge,
  Button,
  Code,
  Empty,
  ErrorBox,
  ExternalButton,
  Field,
  IconButton,
  Input,
  Loading,
  PageHeader,
  Person,
  Section,
  Tabs,
  Textarea
} from '@/components/ui'
import { errMsg } from '../shared'
import {
  addMembership,
  fetchMemberships,
  GRAPH,
  removeMembership,
  useGraphDescriptor,
  type GraphSubject
} from './graphHelpers'
import { SubjectPickerModal } from './SubjectPickerModal'

export interface TeamMemberDto {
  identity: IdentityRef & { isContainer?: boolean }
  isTeamAdmin: boolean
}

type Tab = 'members' | 'settings'
type MemberView = 'direct' | 'expanded'

export function TeamDetailPage() {
  const { org, project } = useScope()
  const { teamId } = useParams()
  const teams = useTeams(org, project)
  const [tab, setTab] = useState<Tab>('members')

  const team = (teams.data ?? []).find((t) => t.id === teamId)

  if (teams.isLoading) return <Loading />
  if (teams.isError) return <ErrorBox error={teams.error} onRetry={() => teams.refetch()} />
  if (!team) {
    return (
      <div className="p-6">
        <Empty title="Time não encontrado">
          <Link to={`/${org}/${seg(project)}/_settings/teams`} className="text-link hover:text-link-hover hover:underline">
            Voltar para Times
          </Link>
        </Empty>
      </div>
    )
  }

  return (
    <>
      <PageHeader
        title={team.name}
        subtitle={team.description || undefined}
        breadcrumb={
          <span>
            Configurações do projeto · {project} ·{' '}
            <Link to={`/${org}/${seg(project)}/_settings/teams`} className="text-link hover:text-link-hover hover:underline">
              Times
            </Link>
          </span>
        }
        actions={<ExternalButton url={webUrl(org, `${seg(project)}/_settings/teams`)} />}
      >
        <Tabs<Tab>
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'members', label: 'Membros' },
            { key: 'settings', label: 'Configurações' }
          ]}
        />
      </PageHeader>
      <div className="p-6">
        {tab === 'members' ? (
          <TeamMembersTab org={org} project={project} team={team} />
        ) : (
          <TeamSettingsTab key={team.id} org={org} project={project} team={team} />
        )}
      </div>
    </>
  )
}

function TeamMembersTab({ org, project, team }: { org: string; project: string; team: Team }) {
  const qc = useQueryClient()
  const [view, setView] = useState<MemberView>('direct')
  const [pickOpen, setPickOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const teamDescriptor = useGraphDescriptor(org, team.id)

  const members = useQuery({
    queryKey: ['ps', org, project, 'team-members', team.id],
    queryFn: () =>
      adoList<TeamMemberDto>({
        org,
        path: `_apis/projects/${seg(project)}/teams/${team.id}/members`,
        query: { $top: 200 }
      })
  })

  const expanded = useQuery({
    queryKey: ['ps', org, project, 'team-members-expanded', team.id, (members.data ?? []).map((m) => m.identity.id).join(',')],
    enabled: view === 'expanded' && !!members.data,
    queryFn: async () => {
      const direct = members.data ?? []
      const seen = new Map<string, { id: string; displayName: string; uniqueName?: string; isTeamAdmin?: boolean; via?: string }>()
      const containers = direct.filter((m) => m.identity.isContainer)
      for (const m of direct) {
        if (!m.identity.isContainer) {
          seen.set(m.identity.id, {
            id: m.identity.id,
            displayName: m.identity.displayName,
            uniqueName: m.identity.uniqueName,
            isTeamAdmin: m.isTeamAdmin
          })
        }
      }
      for (const c of containers) {
        try {
          const desc = await ado<{ value: string }>({ ...GRAPH, org, path: `_apis/graph/descriptors/${seg(c.identity.id)}` })
          const children = await fetchMemberships(org, desc.value, 'down')
          for (const ch of children) {
            const key = ch.originId ?? ch.descriptor ?? ch.displayName
            if (!seen.has(key)) {
              seen.set(key, {
                id: key,
                displayName: ch.displayName,
                uniqueName: ch.mailAddress ?? ch.principalName,
                via: c.identity.displayName
              })
            }
          }
        } catch {
          seen.set(c.identity.id, {
            id: c.identity.id,
            displayName: c.identity.displayName,
            uniqueName: c.identity.uniqueName,
            isTeamAdmin: c.isTeamAdmin
          })
        }
      }
      return Array.from(seen.values()).sort((a, b) => a.displayName.localeCompare(b.displayName, 'pt-BR'))
    }
  })

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['ps', org, project, 'team-members', team.id] })
    qc.invalidateQueries({ queryKey: ['ps', org, project, 'team-members-expanded', team.id] })
  }

  const add = useMutation({
    mutationFn: (subject: GraphSubject) => addMembership(org, subject.descriptor!, teamDescriptor.data!),
    onSuccess: () => {
      setError(null)
      setPickOpen(false)
      invalidate()
    },
    onError: (e) => setError(errMsg(e))
  })

  const remove = useMutation({
    mutationFn: async (memberId: string) => {
      const desc = await ado<{ value: string }>({ ...GRAPH, org, path: `_apis/graph/descriptors/${seg(memberId)}` })
      return removeMembership(org, desc.value, teamDescriptor.data!)
    },
    onSuccess: () => {
      setError(null)
      invalidate()
    },
    onError: (e) => setError(errMsg(e))
  })

  const directRows = members.data ?? []

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-sm bg-surface p-0.5">
          <button
            type="button"
            onClick={() => setView('direct')}
            className={`h-7 rounded-sm px-2.5 text-[12px] font-semibold ${
              view === 'direct' ? 'bg-tint font-semibold text-fg' : 'text-muted hover:text-fg'
            }`}
          >
            Diretos ({directRows.length})
          </button>
          <button
            type="button"
            onClick={() => setView('expanded')}
            className={`h-7 rounded-sm px-2.5 text-[12px] font-semibold ${
              view === 'expanded' ? 'bg-tint font-semibold text-fg' : 'text-muted hover:text-fg'
            }`}
          >
            Expandidos
          </button>
        </div>
        <div className="flex-1" />
        <Button
          variant="primary"
          icon={<AdoIcon name="CalculatorAddition" size={16} className="size-3.5" />}
          disabled={!teamDescriptor.data}
          onClick={() => {
            setError(null)
            setPickOpen(true)
          }}
        >
          Adicionar membro
        </Button>
      </div>

      {error && !pickOpen && <ErrorBox error={error} className="mx-0 my-0" />}
      {members.isLoading && <Loading label="Carregando membros…" />}
      {members.isError && <ErrorBox error={members.error} onRetry={() => members.refetch()} />}

      {view === 'direct' && members.data && (
        <Section title="Membros diretos">
          {directRows.length === 0 ? (
            <div className="p-3 text-sm text-muted">Este time não tem membros diretos.</div>
          ) : (
            <ul className="divide-y divide-border">
              {directRows.map((m) => (
                <li key={m.identity.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <Person identity={m.identity} />
                  {m.identity.uniqueName && <span className="truncate text-[12px] text-muted">{m.identity.uniqueName}</span>}
                  <span className="flex-1" />
                  {m.identity.isContainer && <Badge>Grupo</Badge>}
                  {m.isTeamAdmin && <Badge>Admin do time</Badge>}
                  <IconButton
                    title={`Remover ${m.identity.displayName}`}
                    disabled={!teamDescriptor.data || remove.isPending}
                    onClick={() => remove.mutate(m.identity.id)}
                  >
                    <AdoIcon name="Delete" size={16} className="size-3.5" />
                  </IconButton>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      {view === 'expanded' && (
        <Section title="Membros expandidos">
          {expanded.isLoading && <Loading label="Expandindo grupos…" />}
          {expanded.isError && <ErrorBox error={expanded.error} onRetry={() => expanded.refetch()} />}
          {expanded.data &&
            (expanded.data.length === 0 ? (
              <div className="p-3 text-sm text-muted">Nenhum membro encontrado.</div>
            ) : (
              <ul className="divide-y divide-border">
                {expanded.data.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <Avatar name={m.displayName} size={20} />
                    <span className="font-medium">{m.displayName}</span>
                    {m.uniqueName && <span className="truncate text-[12px] text-muted">{m.uniqueName}</span>}
                    <span className="flex-1" />
                    {m.via && <Badge>Via {m.via}</Badge>}
                    {m.isTeamAdmin && <Badge>Admin do time</Badge>}
                  </li>
                ))}
              </ul>
            ))}
        </Section>
      )}

      {pickOpen && (
        <SubjectPickerModal
          open
          title={`Adicionar membro em ${team.name}`}
          org={org}
          busy={add.isPending}
          error={error}
          onSelect={(s) => add.mutate(s)}
          onClose={() => {
            setPickOpen(false)
            setError(null)
          }}
        />
      )}
    </div>
  )
}

function TeamSettingsTab({ org, project, team }: { org: string; project: string; team: Team }) {
  const qc = useQueryClient()
  const [name, setName] = useState(team.name)
  const [description, setDescription] = useState(team.description ?? '')
  const [saved, setSaved] = useState(false)
  const dirty = name.trim() !== team.name || description !== (team.description ?? '')

  const members = useQuery({
    queryKey: ['ps', org, project, 'team-members', team.id],
    queryFn: () =>
      adoList<TeamMemberDto>({
        org,
        path: `_apis/projects/${seg(project)}/teams/${team.id}/members`,
        query: { $top: 200 }
      })
  })

  const admins = useMemo(() => (members.data ?? []).filter((m) => m.isTeamAdmin), [members.data])

  const save = useMutation({
    mutationFn: () =>
      ado<Team>({
        org,
        method: 'PATCH',
        path: `_apis/projects/${seg(project)}/teams/${team.id}`,
        body: { name: name.trim(), description }
      }),
    onSuccess: () => {
      setSaved(true)
      qc.invalidateQueries({ queryKey: [org, project, 'teams'] })
      qc.invalidateQueries({ queryKey: ['ps', org, project] })
    }
  })

  return (
    <div className="flex flex-col gap-6">
      <Section title="Dados do time">
        <form
          className="flex flex-col gap-3 p-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (dirty && name.trim()) save.mutate()
          }}
        >
          <Field label="Nome">
            <Input value={name} onChange={(e) => { setName(e.target.value); setSaved(false) }} maxLength={256} />
          </Field>
          <Field label="Descrição">
            <Textarea value={description} onChange={(e) => { setDescription(e.target.value); setSaved(false) }} rows={3} />
          </Field>
          {save.isError && <ErrorBox error={save.error} className="mx-0 my-0" />}
          <div className="flex items-center gap-3">
            <Button type="submit" variant="primary" icon={<AdoIcon name="Save" size={16} className="size-3.5" />} loading={save.isPending} disabled={!dirty || !name.trim()}>
              Salvar alterações
            </Button>
            {saved && !dirty && <span className="text-sm text-done-ink">Alterações salvas.</span>}
            <span className="flex-1" />
            <span className="text-[12px] text-muted">
              ID: <Code>{team.id}</Code>
            </span>
          </div>
        </form>
      </Section>

      <Section
        title="Administradores do time"
        actions={<ExternalButton url={webUrl(org, `${seg(project)}/_settings/teams`)} label="Gerenciar no portal" />}
      >
        {members.isLoading && <Loading label="Carregando administradores…" />}
        {members.isError && <ErrorBox error={members.error} onRetry={() => members.refetch()} />}
        {members.data &&
          (admins.length === 0 ? (
            <div className="p-3 text-sm text-muted">Nenhum administrador específico definido para este time.</div>
          ) : (
            <ul className="divide-y divide-border">
              {admins.map((m) => (
                <li key={m.identity.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <Person identity={m.identity} />
                  <span className="flex-1 text-[12px] text-muted">{m.identity.uniqueName ?? ''}</span>
                  <Badge>Admin</Badge>
                </li>
              ))}
            </ul>
          ))}
      </Section>

      <Section title="Configuração do time no Boards">
        <div className="flex flex-wrap gap-3 p-3">
          <Link
            to={`/${org}/${seg(project)}/_settings/board?team=${encodeURIComponent(team.id)}&tab=iterations`}
            className="inline-flex h-8 items-center gap-2 rounded-sm bg-fill px-3 text-sm font-semibold hover:bg-fill-hover active:bg-fill-active"
          >
            Iterações do time
            <AdoIcon name="ArrowRight" size={16} className="size-3.5 text-muted" />
          </Link>
          <Link
            to={`/${org}/${seg(project)}/_settings/board?team=${encodeURIComponent(team.id)}&tab=areas`}
            className="inline-flex h-8 items-center gap-2 rounded-sm bg-fill px-3 text-sm font-semibold hover:bg-fill-hover active:bg-fill-active"
          >
            Áreas do time
            <AdoIcon name="ArrowRight" size={16} className="size-3.5 text-muted" />
          </Link>
        </div>
      </Section>
    </div>
  )
}
