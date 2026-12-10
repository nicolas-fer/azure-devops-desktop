import { AdoIcon } from '@/components/AdoIcon'
import { useMemo, useState } from 'react'
import { Route, Routes, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ado, seg, webUrl } from '@/lib/api'
import { useScope } from '@/lib/context'
import { Avatar, Badge, Button, Empty, ErrorBox, ExternalButton, Input, Loading, PageHeader, Section, Table, Tabs } from '@/components/ui'
import { NamedModal, errMsg, useProjectDetail } from './shared'
import {
  fetchMemberships,
  GRAPH,
  useProjectGroups,
  useProjectScopeDescriptor,
  type GraphGroup
} from './geralParts/graphHelpers'
import { GroupDetailPage } from './geralParts/GroupDetailPage'

type Tab = 'groups' | 'users'

export function Groups() {
  return (
    <Routes>
      <Route index element={<GroupsHome />} />
      <Route path=":descriptor" element={<GroupDetailPage />} />
    </Routes>
  )
}

function GroupsHome() {
  const { org, project } = useScope()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const projectId = useProjectDetail(org, project).data?.id
  const descriptor = useProjectScopeDescriptor(org, projectId)
  const groups = useProjectGroups(org, descriptor.data)

  const [tab, setTab] = useState<Tab>('groups')
  const [filter, setFilter] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  const createGroup = useMutation({
    mutationFn: (v: { name: string; description: string }) =>
      ado<GraphGroup>({
        ...GRAPH,
        org,
        method: 'POST',
        path: '_apis/graph/groups',
        query: { scopeDescriptor: descriptor.data },
        body: { displayName: v.name, description: v.description }
      }),
    onSuccess: (created) => {
      setCreateOpen(false)
      setCreateError(null)
      qc.invalidateQueries({ queryKey: ['ps', org, 'graph-groups', descriptor.data] })
      if (created?.descriptor) navigate(encodeURIComponent(created.descriptor))
    },
    onError: (e) => setCreateError(errMsg(e))
  })

  const filteredGroups = useMemo(() => {
    const list = groups.data ?? []
    const q = filter.trim().toLowerCase()
    if (!q) return list
    return list.filter((g) => g.displayName.toLowerCase().includes(q) || (g.description ?? '').toLowerCase().includes(q))
  }, [groups.data, filter])

  return (
    <>
      <PageHeader
        title="Permissões"
        subtitle={groups.data ? `${groups.data.length} grupos` : undefined}
        breadcrumb={<span>Configurações do projeto · {project}</span>}
        actions={
          <div className="flex items-center gap-2">
            <ExternalButton url={webUrl(org, `${seg(project)}/_settings/permissions`)} />
            {tab === 'groups' && descriptor.data && (
              <Button
                variant="primary"
                icon={<AdoIcon name="CalculatorAddition" size={16} className="size-3.5" />}
                onClick={() => {
                  setCreateError(null)
                  setCreateOpen(true)
                }}
              >
                Novo grupo
              </Button>
            )}
          </div>
        }
      >
        <Tabs<Tab>
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'groups', label: 'Grupos', count: groups.data?.length },
            { key: 'users', label: 'Usuários' }
          ]}
        />
      </PageHeader>
      <div className="flex flex-col gap-4 p-6">
        <div className="relative max-w-sm">
          <AdoIcon name="Search" size={16} className="pointer-events-none absolute top-1.5 left-2.5 size-4 text-muted" />
          <Input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={tab === 'groups' ? 'Filtrar grupos…' : 'Filtrar usuários…'}
            className="pl-8"
          />
        </div>

        {tab === 'groups' && (
          <>
            {(descriptor.isLoading || groups.isLoading) && <Loading label="Carregando grupos…" />}
            {descriptor.isError && <ErrorBox error={descriptor.error} onRetry={() => descriptor.refetch()} />}
            {groups.isError && <ErrorBox error={groups.error} onRetry={() => groups.refetch()} />}
            {groups.data &&
              (filteredGroups.length === 0 ? (
                <Empty title="Nenhum grupo encontrado" />
              ) : (
                <Section title="Grupos do projeto">
                  <Table
                    persistKey="projectSettings.groups"
                    rows={filteredGroups}
                    rowKey={(g) => g.descriptor}
                    onRowClick={(g) => navigate(encodeURIComponent(g.descriptor))}
                    columns={[
                      { key: 'name', header: 'Grupo', render: (g) => <span className="font-semibold">{g.displayName}</span>, sortValue: (g) => g.displayName },
                      { key: 'desc', header: 'Descrição', render: (g) => <span className="block max-w-[420px] truncate text-muted">{g.description || '—'}</span> },
                      { key: 'origin', header: 'Origem', render: (g) => <Badge>{g.origin === 'vsts' ? 'Azure DevOps' : g.origin ?? '—'}</Badge> }
                    ]}
                  />
                </Section>
              ))}
          </>
        )}

        {tab === 'users' && (
          <ProjectUsersList org={org} groups={groups.data ?? []} filter={filter} loading={descriptor.isLoading || groups.isLoading} />
        )}
      </div>

      {createOpen && (
        <NamedModal
          open
          title="Novo grupo"
          withDescription
          submitLabel="Criar grupo"
          busy={createGroup.isPending}
          error={createError}
          onSubmit={(v) => createGroup.mutate(v)}
          onClose={() => {
            setCreateOpen(false)
            setCreateError(null)
          }}
        />
      )}
    </>
  )
}

function ProjectUsersList({
  org,
  groups,
  filter,
  loading
}: {
  org: string
  groups: GraphGroup[]
  filter: string
  loading: boolean
}) {
  const users = useQuery({
    queryKey: ['ps', org, 'project-users', groups.map((g) => g.descriptor).join(',')],
    enabled: groups.length > 0,
    queryFn: async () => {
      const map = new Map<string, { descriptor: string; displayName: string; email: string; groups: string[] }>()
      const results = await Promise.all(
        groups.map(async (g) => {
          try {
            const members = await fetchMemberships(org, g.descriptor, 'down')
            return { group: g.displayName, members }
          } catch {
            return { group: g.displayName, members: [] }
          }
        })
      )
      for (const r of results) {
        for (const m of r.members) {
          if (m.subjectKind !== 'User') continue
          const key = m.descriptor ?? m.principalName ?? m.displayName
          const existing = map.get(key)
          if (existing) {
            if (!existing.groups.includes(r.group)) existing.groups.push(r.group)
          } else {
            map.set(key, {
              descriptor: key,
              displayName: m.displayName,
              email: m.mailAddress ?? m.principalName ?? '',
              groups: [r.group]
            })
          }
        }
      }
      return Array.from(map.values()).sort((a, b) => a.displayName.localeCompare(b.displayName, 'pt-BR'))
    }
  })

  if (loading || users.isLoading) return <Loading label="Carregando usuários do projeto…" />
  if (users.isError) return <ErrorBox error={users.error} onRetry={() => users.refetch()} />

  const q = filter.trim().toLowerCase()
  const rows = (users.data ?? []).filter(
    (u) => !q || u.displayName.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
  )

  if (rows.length === 0) return <Empty title="Nenhum usuário encontrado nos grupos deste projeto" />

  return (
    <Section title="Usuários com acesso ao projeto">
      <Table
        persistKey="projectSettings.groupUsers"
        rows={rows}
        rowKey={(u) => u.descriptor}
        columns={[
          {
            key: 'name',
            header: 'Usuário',
            sortValue: (u) => u.displayName,
            render: (u) => (
              <span className="flex items-center gap-2">
                <Avatar name={u.displayName} size={20} />
                <span className="font-semibold">{u.displayName}</span>
              </span>
            )
          },
          { key: 'email', header: 'E-mail / Conta', render: (u) => <span className="text-muted">{u.email || '—'}</span> },
          {
            key: 'groups',
            header: 'Grupos',
            render: (u) => (
              <span className="flex flex-wrap gap-1">
                {u.groups.slice(0, 3).map((g) => (
                  <Badge key={g}>{g}</Badge>
                ))}
                {u.groups.length > 3 && <Badge>+{u.groups.length - 3}</Badge>}
              </span>
            )
          }
        ]}
      />
    </Section>
  )
}