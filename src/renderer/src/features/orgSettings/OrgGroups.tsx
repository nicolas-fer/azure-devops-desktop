import { useMemo, useState } from 'react'
import { Link, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ado, adoList, seg } from '@/lib/api'
import { useScope } from '@/lib/context'
import { Badge, Button, Empty, ErrorBox, Field, Input, Loading, Modal, PageHeader, Section, Select, Table, Tabs, Textarea, Toolbar, ToolbarSearch } from '@/components/ui'

interface GraphSubject {
  displayName: string
  principalName?: string
  mailAddress?: string
  description?: string
  origin?: string
  originId?: string
  descriptor: string
  subjectKind?: string
}

interface Membership {
  containerDescriptor: string
  memberDescriptor: string
}

interface SecAction {
  bit: number
  name: string
  displayName: string
}

interface SecNamespace {
  namespaceId: string
  name: string
  displayName: string
  actions: SecAction[]
}

interface Ace {
  descriptor: string
  allow: number
  deny: number
  extendedInfo?: { effectiveAllow?: number; effectiveDeny?: number; inheritedAllow?: number; inheritedDeny?: number }
}

const graph = { host: 'vssps' as const, apiVersion: '7.1-preview.1' }

async function identityDescriptor(org: string, group: GraphSubject): Promise<string> {
  const full = group.originId
    ? group
    : await ado<GraphSubject>({ org, ...graph, path: `_apis/graph/groups/${seg(group.descriptor)}` })
  if (!full.originId) return group.descriptor
  const ids = await ado<{ value: { descriptor: string }[] }>({ org, path: '_apis/identities', query: { identityIds: full.originId } })
  return ids.value?.[0]?.descriptor ?? group.descriptor
}

/** Permissões da organização: grupos e usuários. */
export function OrgGroups() {
  return (
    <Routes>
      <Route path="*" element={<GroupsRouter />} />
    </Routes>
  )
}

function GroupsRouter() {
  const { '*': rest } = useParams()
  const descriptor = (rest ?? '').split('/').filter(Boolean)[0]
  if (descriptor) return <GroupDetail descriptor={decodeURIComponent(descriptor)} />
  return <GroupsHome />
}

function GroupsHome() {
  const { org } = useScope()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [tab, setTab] = useState<'groups' | 'users'>('groups')
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [error, setError] = useState<string | null>(null)

  const groups = useQuery({
    queryKey: ['os', org, 'groups'],
    enabled: !!org,
    queryFn: async () => (await ado<{ value: GraphSubject[] }>({ org, ...graph, path: '_apis/graph/groups' })).value ?? []
  })
  const users = useQuery({
    queryKey: ['os', org, 'graph-users'],
    enabled: !!org && tab === 'users',
    queryFn: async () => (await ado<{ value: GraphSubject[] }>({ org, ...graph, path: '_apis/graph/users' })).value ?? []
  })

  const shownGroups = useMemo(() => filterSubjects(groups.data ?? [], text), [groups.data, text])
  const shownUsers = useMemo(() => filterSubjects(users.data ?? [], text), [users.data, text])

  const create = useMutation({
    mutationFn: () =>
      ado({ org, ...graph, method: 'POST', path: '_apis/graph/groups', body: { displayName: name.trim(), description: description.trim() || undefined } }),
    onSuccess: () => {
      setOpen(false)
      setName('')
      setDescription('')
      qc.invalidateQueries({ queryKey: ['os', org, 'groups'] })
    },
    onError: (e: Error) => setError(e.message)
  })

  return (
    <>
      <PageHeader
        title="Permissões"
        subtitle={tab === 'groups' && groups.data ? `${groups.data.length} grupos` : undefined}
        actions={
          tab === 'groups' ? (
            <Button variant="primary" onClick={() => { setError(null); setOpen(true) }}>
              Novo grupo
            </Button>
          ) : undefined
        }
      >
        <Tabs
          tabs={[
            { key: 'groups', label: 'Grupos' },
            { key: 'users', label: 'Usuários' }
          ]}
          value={tab}
          onChange={setTab}
        />
      </PageHeader>
      <div className="flex flex-col gap-4 p-6">
        <Toolbar className="mx-0! my-0!">
          <ToolbarSearch
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={tab === 'groups' ? 'Filtrar grupos' : 'Filtrar usuários'}
            aria-label="Filtrar"
          />
        </Toolbar>
        {error && <ErrorBox error={error} />}
        {tab === 'groups' && (
          <>
            {groups.isLoading && <Loading />}
            {groups.isError && <ErrorBox error={groups.error} onRetry={() => groups.refetch()} />}
            {groups.data &&
              (shownGroups.length === 0 ? (
                <Empty title={text ? 'Nenhum grupo com esse filtro' : 'Nenhum grupo encontrado'} />
              ) : (
                <Section title="Grupos">
                  <Table
                    persistKey="orgSettings.groups"
                    rows={shownGroups}
                    rowKey={(g) => g.descriptor}
                    onRowClick={(g) => navigate(encodeURIComponent(g.descriptor))}
                    columns={[
                      { key: 'name', header: 'Grupo', render: (g) => <span className="font-semibold">{g.displayName}</span>, sortValue: (g) => g.displayName },
                      { key: 'principal', header: 'Identificador', render: (g) => <span className="block max-w-[360px] truncate text-muted">{g.principalName ?? '—'}</span> },
                      { key: 'desc', header: 'Descrição', render: (g) => <span className="block max-w-[320px] truncate text-muted">{g.description || '—'}</span> },
                      { key: 'origin', header: 'Origem', render: (g) => <Badge>{g.origin === 'vsts' ? 'Azure DevOps' : g.origin ?? '—'}</Badge> }
                    ]}
                  />
                </Section>
              ))}
          </>
        )}
        {tab === 'users' && (
          <>
            {users.isLoading && <Loading />}
            {users.isError && <ErrorBox error={users.error} onRetry={() => users.refetch()} />}
            {users.data &&
              (shownUsers.length === 0 ? (
                <Empty title={text ? 'Nenhum usuário com esse filtro' : 'Nenhum usuário encontrado'} />
              ) : (
                <Section title="Usuários">
                  <Table
                    persistKey="orgSettings.groups.users"
                    rows={shownUsers}
                    rowKey={(u) => u.descriptor}
                    columns={[
                      { key: 'name', header: 'Nome', render: (u) => <span className="font-semibold">{u.displayName}</span>, sortValue: (u) => u.displayName },
                      { key: 'mail', header: 'E-mail', render: (u) => <span className="text-muted">{u.mailAddress ?? u.principalName ?? '—'}</span> },
                      { key: 'origin', header: 'Origem', render: (u) => <Badge>{u.origin ?? '—'}</Badge> }
                    ]}
                  />
                </Section>
              ))}
          </>
        )}
      </div>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Novo grupo"
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Cancelar</Button>
            <Button variant="primary" loading={create.isPending} disabled={!name.trim()} onClick={() => create.mutate()}>
              Criar
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Field label="Nome"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Descrição"><Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        </div>
      </Modal>
    </>
  )
}

function filterSubjects(rows: GraphSubject[], text: string) {
  const q = text.trim().toLowerCase()
  const sorted = [...rows].sort((a, b) => a.displayName.localeCompare(b.displayName, 'pt-BR'))
  if (!q) return sorted
  return sorted.filter((g) => g.displayName.toLowerCase().includes(q) || (g.principalName ?? '').toLowerCase().includes(q) || (g.mailAddress ?? '').toLowerCase().includes(q))
}

function GroupDetail({ descriptor }: { descriptor: string }) {
  const { org } = useScope()
  const qc = useQueryClient()
  const [tab, setTab] = useState<'perms' | 'members' | 'memberof' | 'settings'>('perms')
  const [namespaceId, setNamespaceId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [memberId, setMemberId] = useState('')
  const [desc, setDesc] = useState<string | null>(null)

  const group = useQuery({
    queryKey: ['os', org, 'group', descriptor],
    enabled: !!org,
    queryFn: () => ado<GraphSubject>({ org, ...graph, path: `_apis/graph/groups/${seg(descriptor)}` })
  })
  const namespaces = useQuery({
    queryKey: ['os', org, 'sec-namespaces'],
    enabled: !!org && tab === 'perms',
    queryFn: () => adoList<SecNamespace>({ org, path: '_apis/securitynamespaces' })
  })
  const ident = useQuery({
    queryKey: ['os', org, 'group-ident', descriptor],
    enabled: !!org && !!group.data && tab === 'perms',
    queryFn: () => identityDescriptor(org, group.data!)
  })
  const selectedNs = namespaceId || namespaces.data?.[0]?.namespaceId || ''
  const acls = useQuery({
    queryKey: ['os', org, 'acl', selectedNs, ident.data],
    enabled: !!org && !!selectedNs && !!ident.data && tab === 'perms',
    queryFn: () =>
      adoList<{ token: string; acesDictionary?: Record<string, Ace> }>({
        org,
        path: `_apis/accesscontrollists/${seg(selectedNs)}`,
        query: { token: '', descriptors: ident.data, includeExtendedInfo: true, recurse: false }
      })
  })
  const memberships = useQuery({
    queryKey: ['os', org, 'members', descriptor, tab],
    enabled: !!org && (tab === 'members' || tab === 'memberof'),
    queryFn: () =>
      adoList<Membership>({
        org,
        ...graph,
        path: `_apis/graph/memberships/${seg(descriptor)}`,
        query: { direction: tab === 'members' ? 'down' : 'up' }
      })
  })
  const directory = useQuery({
    queryKey: ['os', org, 'directory'],
    enabled: !!org && (tab === 'members' || tab === 'memberof' || addOpen),
    queryFn: async () => {
      const [gs, us] = await Promise.all([
        ado<{ value: GraphSubject[] }>({ org, ...graph, path: '_apis/graph/groups' }),
        ado<{ value: GraphSubject[] }>({ org, ...graph, path: '_apis/graph/users' })
      ])
      return [...(gs.value ?? []), ...(us.value ?? [])]
    }
  })

  const byDescriptor = useMemo(() => new Map((directory.data ?? []).map((s) => [s.descriptor, s])), [directory.data])
  const ns = namespaces.data?.find((n) => n.namespaceId === selectedNs)
  const ace = useMemo(() => {
    const rows = acls.data ?? []
    for (const row of rows) {
      const hit = Object.values(row.acesDictionary ?? {}).find((a) => a.descriptor === ident.data)
      if (hit) return { token: row.token, ace: hit }
    }
    return { token: rows[0]?.token ?? '', ace: undefined as Ace | undefined }
  }, [acls.data, ident.data])

  const setBit = useMutation({
    mutationFn: async (op: { bit: number; mode: 'allow' | 'deny' | 'unset' }) => {
      const current = ace.ace ?? { descriptor: ident.data!, allow: 0, deny: 0 }
      let allow = current.allow
      let deny = current.deny
      const mask = ~op.bit
      allow = (allow & mask) >>> 0
      deny = (deny & mask) >>> 0
      if (op.mode === 'allow') allow = (allow | op.bit) >>> 0
      if (op.mode === 'deny') deny = (deny | op.bit) >>> 0
      await ado({
        org,
        method: 'POST',
        path: `_apis/accesscontrolentries/${seg(selectedNs)}`,
        body: { token: ace.token, merge: true, accessControlEntries: [{ descriptor: ident.data, allow, deny }] }
      })
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['os', org, 'acl', selectedNs, ident.data] }),
    onError: (e: Error) => setError(e.message)
  })

  const addMember = useMutation({
    mutationFn: () => ado({ org, ...graph, method: 'PUT', path: `_apis/graph/memberships/${seg(memberId)}/${seg(descriptor)}` }),
    onSuccess: () => {
      setAddOpen(false)
      qc.invalidateQueries({ queryKey: ['os', org, 'members', descriptor] })
    },
    onError: (e: Error) => setError(e.message)
  })

  const removeMember = useMutation({
    mutationFn: (member: string) => ado({ org, ...graph, method: 'DELETE', path: `_apis/graph/memberships/${seg(member)}/${seg(descriptor)}` }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['os', org, 'members', descriptor] }),
    onError: (e: Error) => setError(e.message)
  })

  const save = useMutation({
    mutationFn: () =>
      ado({
        org,
        ...graph,
        method: 'PATCH',
        contentType: 'application/json',
        path: `_apis/graph/groups/${seg(descriptor)}`,
        body: { displayName: group.data?.displayName, description: desc ?? '' }
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['os', org, 'group', descriptor] }),
    onError: (e: Error) => setError(e.message)
  })

  const memberRows = (memberships.data ?? []).map((m) => {
    const id = tab === 'members' ? m.memberDescriptor : m.containerDescriptor
    return byDescriptor.get(id) ?? { descriptor: id, displayName: id }
  })

  return (
    <>
      <PageHeader variant="entity" title={group.data?.displayName ?? 'Grupo'} breadcrumb={<Link to="..">Permissões</Link>}>
        <Tabs
          tabs={[
            { key: 'perms', label: 'Permissões' },
            { key: 'members', label: 'Membros' },
            { key: 'memberof', label: 'Membro de' },
            { key: 'settings', label: 'Configurações' }
          ]}
          value={tab}
          onChange={setTab}
        />
      </PageHeader>
      <div className="flex flex-col gap-4 p-6">
        {group.isLoading && <Loading />}
        {error && <ErrorBox error={error} />}
        {tab === 'perms' && (
          <>
            <Select className="w-80" value={selectedNs} onChange={(e) => setNamespaceId(e.target.value)} aria-label="Namespace de segurança">
              {(namespaces.data ?? []).map((n) => (
                <option key={n.namespaceId} value={n.namespaceId}>
                  {n.displayName || n.name}
                </option>
              ))}
            </Select>
            {(namespaces.isLoading || acls.isLoading || ident.isLoading) && <Loading />}
            {acls.isError && <ErrorBox error={acls.error} onRetry={() => acls.refetch()} />}
            {ns && (
              <Section title="Permissões">
                <Table
                  persistKey="orgSettings.group.perms"
                  rows={ns.actions}
                  rowKey={(a) => a.bit}
                  columns={[
                    { key: 'name', header: 'Permissão', render: (a) => a.displayName || a.name },
                    {
                      key: 'state',
                      header: 'Estado',
                      render: (a) => {
                        const allow = ace.ace?.allow ?? 0
                        const deny = ace.ace?.deny ?? 0
                        const mode = (deny & a.bit) === a.bit ? 'deny' : (allow & a.bit) === a.bit ? 'allow' : 'unset'
                        const inherited = ace.ace?.extendedInfo
                        const fromInherit =
                          mode === 'unset' && inherited && (((inherited.inheritedAllow ?? 0) & a.bit) === a.bit || ((inherited.inheritedDeny ?? 0) & a.bit) === a.bit)
                        return (
                          <div className="flex items-center gap-2">
                            <Select
                              className="w-40"
                              value={mode}
                              aria-label={a.displayName}
                              onChange={(e) => setBit.mutate({ bit: a.bit, mode: e.target.value as 'allow' | 'deny' | 'unset' })}
                            >
                              <option value="allow">Permitir</option>
                              <option value="deny">Negar</option>
                              <option value="unset">Não definido</option>
                            </Select>
                            {fromInherit && <span className="text-[12px] text-muted">Herdado</span>}
                          </div>
                        )
                      }
                    }
                  ]}
                />
              </Section>
            )}
          </>
        )}
        {(tab === 'members' || tab === 'memberof') && (
          <>
            {tab === 'members' && (
              <Button variant="primary" className="self-start" onClick={() => setAddOpen(true)}>
                Adicionar
              </Button>
            )}
            {memberships.isLoading && <Loading />}
            {memberships.isError && <ErrorBox error={memberships.error} onRetry={() => memberships.refetch()} />}
            {memberships.data &&
              (memberRows.length === 0 ? (
                <Empty title={tab === 'members' ? 'Nenhum membro' : 'Este grupo não é membro de outro'} />
              ) : (
                <Section title={tab === 'members' ? 'Membros' : 'Membro de'}>
                  <Table
                    persistKey="orgSettings.group.members"
                    rows={memberRows}
                    rowKey={(m) => m.descriptor}
                    columns={[
                      { key: 'name', header: 'Nome', render: (m) => <span className="font-semibold">{m.displayName}</span>, sortValue: (m) => m.displayName },
                      { key: 'kind', header: 'Tipo', render: (m) => <Badge>{m.subjectKind === 'user' || m.mailAddress ? 'Usuário' : 'Grupo'}</Badge> },
                      {
                        key: 'act',
                        header: '',
                        width: 110,
                        render: (m) =>
                          tab === 'members' ? (
                            <Button size="sm" variant="danger" onClick={() => removeMember.mutate(m.descriptor)}>
                              Remover
                            </Button>
                          ) : null
                      }
                    ]}
                  />
                </Section>
              ))}
          </>
        )}
        {tab === 'settings' && group.data && (
          <Section title="Configurações">
            <div className="flex max-w-lg flex-col gap-3 p-3">
              <Field label="Nome">
                <Input value={group.data.displayName} readOnly />
              </Field>
              <Field label="Descrição">
                <Textarea rows={4} value={desc ?? group.data.description ?? ''} onChange={(e) => setDesc(e.target.value)} />
              </Field>
              <Button variant="primary" className="self-start" loading={save.isPending} onClick={() => save.mutate()}>
                Salvar
              </Button>
            </div>
          </Section>
        )}
      </div>
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Adicionar membro"
        footer={
          <>
            <Button onClick={() => setAddOpen(false)}>Cancelar</Button>
            <Button variant="primary" loading={addMember.isPending} disabled={!memberId} onClick={() => addMember.mutate()}>
              Adicionar
            </Button>
          </>
        }
      >
        <Field label="Usuário ou grupo">
          <Select value={memberId} onChange={(e) => setMemberId(e.target.value)}>
            <option value="">Selecione</option>
            {(directory.data ?? [])
              .filter((s) => s.descriptor !== descriptor)
              .map((s) => (
                <option key={s.descriptor} value={s.descriptor}>
                  {s.displayName}
                </option>
              ))}
          </Select>
        </Field>
      </Modal>
    </>
  )
}
