import { AdoIcon } from '@/components/AdoIcon'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ado, seg, webUrl } from '@/lib/api'
import { useScope } from '@/lib/context'
import {
  Avatar,
  Badge,
  Button,
  Empty,
  ErrorBox,
  ExternalButton,
  Field,
  IconButton,
  Input,
  Loading,
  PageHeader,
  Section,
  Select,
  StateLabel,
  Tabs,
  Textarea
} from '@/components/ui'
import { ConfirmTyped, errMsg, useProjectDetail } from '../shared'
import {
  addMembership,
  fetchMemberships,
  GRAPH,
  removeMembership,
  type GraphGroup,
  type GraphSubject
} from './graphHelpers'
import { SubjectPickerModal } from './SubjectPickerModal'

type Tab = 'permissions' | 'members' | 'memberOf' | 'settings'
type PermValue = 'allow' | 'deny' | 'unset'

interface SecurityAction {
  bit: number
  name: string
  displayName: string
}

interface SecurityNamespace {
  namespaceId: string
  name: string
  displayName: string
  actions: SecurityAction[]
}

interface Ace {
  descriptor: string
  allow: number
  deny: number
  extendedInfo?: {
    effectiveAllow?: number
    effectiveDeny?: number
    inheritedAllow?: number
    inheritedDeny?: number
  }
}

interface Acl {
  token: string
  acesDictionary: Record<string, Ace>
}

const PROJECT_NAMESPACE_ID = '52d39943-cb85-4d7f-8fa8-c6baac77380a'

export function GroupDetailPage() {
  const { org, project } = useScope()
  const { descriptor: rawDescriptor } = useParams()
  const descriptor = rawDescriptor ? decodeURIComponent(rawDescriptor) : ''
  const [tab, setTab] = useState<Tab>('permissions')

  const group = useQuery({
    queryKey: ['ps', org, 'graph-group', descriptor],
    enabled: !!org && !!descriptor,
    queryFn: () => ado<GraphGroup>({ ...GRAPH, org, path: `_apis/graph/groups/${seg(descriptor)}` })
  })

  if (group.isLoading) return <Loading />
  if (group.isError) return <ErrorBox error={group.error} onRetry={() => group.refetch()} />
  if (!group.data) {
    return (
      <div className="p-6">
        <Empty title="Grupo não encontrado">
          <Link to={`/${org}/${seg(project)}/_settings/permissions`} className="text-link hover:text-link-hover hover:underline">
            Voltar para Permissões
          </Link>
        </Empty>
      </div>
    )
  }

  const g = group.data

  return (
    <>
      <PageHeader
        title={g.displayName}
        subtitle={g.description || undefined}
        breadcrumb={
          <span>
            Configurações do projeto · {project} ·{' '}
            <Link to={`/${org}/${seg(project)}/_settings/permissions`} className="text-link hover:text-link-hover hover:underline">
              Permissões
            </Link>
          </span>
        }
        actions={<ExternalButton url={webUrl(org, `${seg(project)}/_settings/permissions`)} />}
      >
        <Tabs<Tab>
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'permissions', label: 'Permissões' },
            { key: 'members', label: 'Membros' },
            { key: 'memberOf', label: 'Membro de' },
            { key: 'settings', label: 'Configurações' }
          ]}
        />
      </PageHeader>
      <div className="p-6">
        {tab === 'permissions' && <GroupPermissionsTab org={org} project={project} group={g} />}
        {tab === 'members' && <GroupMembersTab org={org} group={g} />}
        {tab === 'memberOf' && <GroupMemberOfTab org={org} group={g} />}
        {tab === 'settings' && <GroupSettingsTab key={g.descriptor} org={org} project={project} group={g} />}
      </div>
    </>
  )
}

function GroupPermissionsTab({ org, project, group }: { org: string; project: string; group: GraphGroup }) {
  const qc = useQueryClient()
  const projectDetail = useProjectDetail(org, project)
  const projectId = projectDetail.data?.id
  const [error, setError] = useState<string | null>(null)

  const namespaces = useQuery({
    queryKey: ['ps', org, 'security-namespaces'],
    queryFn: async () => (await ado<{ value: SecurityNamespace[] }>({ org, path: '_apis/securitynamespaces' })).value ?? []
  })

  const identity = useQuery({
    queryKey: ['ps', org, 'identity-descriptor', group.descriptor],
    queryFn: async () => {
      const res = await ado<{ value: { id: string; descriptor: string }[] }>({
        host: 'vssps',
        org,
        path: '_apis/identities',
        query: { subjectDescriptors: group.descriptor }
      })
      return res.value?.[0] ?? null
    }
  })

  const projectNs = (namespaces.data ?? []).find((n) => n.namespaceId === PROJECT_NAMESPACE_ID)
  const token = projectId ? `$PROJECT:vstfs:///Classification/TeamProject/${projectId}` : ''
  const idDesc = identity.data?.descriptor

  const acls = useQuery({
    queryKey: ['ps', org, 'acl', PROJECT_NAMESPACE_ID, token, idDesc],
    enabled: !!token && !!idDesc,
    queryFn: async () => {
      const res = await ado<{ value: Acl[] }>({
        org,
        path: `_apis/accesscontrollists/${PROJECT_NAMESPACE_ID}`,
        query: { token, descriptors: idDesc!, includeExtendedInfo: true }
      })
      return res.value ?? []
    }
  })

  const ace = acls.data?.[0]?.acesDictionary?.[idDesc ?? '']

  const updateBit = useMutation({
    mutationFn: async ({ bit, next }: { bit: number; next: PermValue }) => {
      const curAllow = ace?.allow ?? 0
      const curDeny = ace?.deny ?? 0
      let allow = curAllow & ~bit
      let deny = curDeny & ~bit
      if (next === 'allow') allow |= bit
      if (next === 'deny') deny |= bit
      return ado({
        org,
        method: 'POST',
        path: `_apis/accesscontrolentries/${PROJECT_NAMESPACE_ID}`,
        body: {
          token,
          merge: false,
          accessControlEntries: [{ descriptor: idDesc, allow, deny }]
        }
      })
    },
    onSuccess: () => {
      setError(null)
      qc.invalidateQueries({ queryKey: ['ps', org, 'acl', PROJECT_NAMESPACE_ID, token, idDesc] })
    },
    onError: (e) => setError(errMsg(e))
  })

  if (namespaces.isLoading || identity.isLoading || projectDetail.isLoading || acls.isLoading) {
    return <Loading label="Carregando permissões…" />
  }
  if (namespaces.isError) return <ErrorBox error={namespaces.error} onRetry={() => namespaces.refetch()} />
  if (identity.isError) return <ErrorBox error={identity.error} onRetry={() => identity.refetch()} />
  if (acls.isError) return <ErrorBox error={acls.error} onRetry={() => acls.refetch()} />
  if (!projectNs || !idDesc) {
    return <Empty title="Permissões indisponíveis para este grupo" />
  }

  return (
    <div className="flex flex-col gap-4">
      {error && <ErrorBox error={error} className="mx-0 my-0" />}
      <Section title={`Permissões do projeto · ${projectNs.displayName || projectNs.name}`}>
        <ul className="divide-y divide-border">
          {projectNs.actions.map((action) => {
            const bit = action.bit
            const explicitAllow = ((ace?.allow ?? 0) & bit) !== 0
            const explicitDeny = ((ace?.deny ?? 0) & bit) !== 0
            const current: PermValue = explicitAllow ? 'allow' : explicitDeny ? 'deny' : 'unset'
            const inheritedAllow = ((ace?.extendedInfo?.inheritedAllow ?? 0) & bit) !== 0
            const inheritedDeny = ((ace?.extendedInfo?.inheritedDeny ?? 0) & bit) !== 0
            const effectiveAllow = ((ace?.extendedInfo?.effectiveAllow ?? 0) & bit) !== 0
            const effectiveDeny = ((ace?.extendedInfo?.effectiveDeny ?? 0) & bit) !== 0

            const originLabel = inheritedDeny
              ? 'Herdado: Negar'
              : inheritedAllow
                ? 'Herdado: Permitir'
                : current !== 'unset'
                  ? 'Explícita'
                  : 'Não herdado'

            const effectiveZone = effectiveDeny ? 'fail' : effectiveAllow ? 'done' : 'idle'
            const effectiveLabel = effectiveDeny ? 'Negado' : effectiveAllow ? 'Permitido' : 'Não definido'

            return (
              <li key={action.bit} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                <div className="min-w-[240px] flex-1">
                  <div className="font-medium">{action.displayName || action.name}</div>
                  <div className="text-[12px] text-muted">Origem: {originLabel}</div>
                </div>
                <StateLabel zone={effectiveZone}>{effectiveLabel}</StateLabel>
                <Select
                  value={current}
                  disabled={updateBit.isPending}
                  onChange={(e) => updateBit.mutate({ bit, next: e.target.value as PermValue })}
                  className="w-36"
                >
                  <option value="unset">Não definido</option>
                  <option value="allow">Permitir</option>
                  <option value="deny">Negar</option>
                </Select>
              </li>
            )
          })}
        </ul>
      </Section>
    </div>
  )
}

function GroupMembersTab({ org, group }: { org: string; group: GraphGroup }) {
  const qc = useQueryClient()
  const [pickOpen, setPickOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const members = useQuery({
    queryKey: ['ps', org, 'graph-members', group.descriptor],
    queryFn: () => fetchMemberships(org, group.descriptor, 'down')
  })

  const invalidate = () => qc.invalidateQueries({ queryKey: ['ps', org, 'graph-members', group.descriptor] })

  const add = useMutation({
    mutationFn: (subject: GraphSubject) => addMembership(org, subject.descriptor!, group.descriptor),
    onSuccess: () => {
      setError(null)
      setPickOpen(false)
      invalidate()
    },
    onError: (e) => setError(errMsg(e))
  })

  const remove = useMutation({
    mutationFn: (subject: GraphSubject) => removeMembership(org, subject.descriptor!, group.descriptor),
    onSuccess: () => {
      setError(null)
      invalidate()
    },
    onError: (e) => setError(errMsg(e))
  })

  const list = members.data ?? []

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <span className="text-sm text-muted">{list.length} membros diretos</span>
        <Button
          variant="primary"
          icon={<AdoIcon name="CalculatorAddition" size={16} className="size-3.5" />}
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
      {members.data && (
        <Section title="Membros do grupo">
          {list.length === 0 ? (
            <div className="p-3 text-sm text-muted">Este grupo não tem membros diretos.</div>
          ) : (
            <ul className="divide-y divide-border">
              {list.map((s) => (
                <li key={s.descriptor ?? s.displayName} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <Avatar name={s.displayName} size={22} />
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{s.displayName}</div>
                    <div className="truncate text-[12px] text-muted">{s.mailAddress || s.principalName || '—'}</div>
                  </div>
                  {s.subjectKind && <Badge>{s.subjectKind === 'Group' ? 'Grupo' : 'Usuário'}</Badge>}
                  {s.descriptor && (
                    <IconButton title={`Remover ${s.displayName}`} disabled={remove.isPending} onClick={() => remove.mutate(s)}>
                      <AdoIcon name="Delete" size={16} className="size-3.5" />
                    </IconButton>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}
      {pickOpen && (
        <SubjectPickerModal
          open
          title={`Adicionar membro em ${group.displayName}`}
          org={org}
          excludeDescriptors={list.map((s) => s.descriptor).filter((d): d is string => !!d)}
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

function GroupMemberOfTab({ org, group }: { org: string; group: GraphGroup }) {
  const parents = useQuery({
    queryKey: ['ps', org, 'graph-member-of', group.descriptor],
    queryFn: () => fetchMemberships(org, group.descriptor, 'up')
  })

  if (parents.isLoading) return <Loading label="Carregando grupos pai…" />
  if (parents.isError) return <ErrorBox error={parents.error} onRetry={() => parents.refetch()} />

  const list = parents.data ?? []

  return (
    <Section title="Membro de">
      {list.length === 0 ? (
        <div className="p-3 text-sm text-muted">Este grupo não pertence a nenhum outro grupo.</div>
      ) : (
        <ul className="divide-y divide-border">
          {list.map((s) => (
            <li key={s.descriptor ?? s.displayName} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="font-medium">{s.displayName}</span>
              <span className="truncate text-[12px] text-muted">{s.principalName || ''}</span>
              <span className="flex-1" />
              <Badge>{s.subjectKind === 'Group' ? 'Grupo' : s.subjectKind ?? '—'}</Badge>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

function GroupSettingsTab({ org, project, group }: { org: string; project: string; group: GraphGroup }) {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [name, setName] = useState(group.displayName)
  const [description, setDescription] = useState(group.description ?? '')
  const [saved, setSaved] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [delError, setDelError] = useState<string | null>(null)
  const dirty = name.trim() !== group.displayName || description !== (group.description ?? '')

  const save = useMutation({
    mutationFn: () =>
      ado({
        ...GRAPH,
        org,
        method: 'PATCH',
        path: `_apis/graph/groups/${seg(group.descriptor)}`,
        contentType: 'application/json-patch+json',
        body: [
          { op: 'replace', path: '/displayName', value: name.trim() },
          { op: 'replace', path: '/description', value: description }
        ]
      }),
    onSuccess: () => {
      setSaved(true)
      qc.invalidateQueries({ queryKey: ['ps', org, 'graph-group', group.descriptor] })
      qc.invalidateQueries({ queryKey: ['ps', org, 'graph-groups'] })
    }
  })

  const remove = useMutation({
    mutationFn: () => ado({ ...GRAPH, org, method: 'DELETE', path: `_apis/graph/groups/${seg(group.descriptor)}` }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ps', org, 'graph-groups'] })
      navigate(`/${org}/${seg(project)}/_settings/permissions`, { replace: true })
    },
    onError: (e) => setDelError(errMsg(e))
  })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (dirty && name.trim()) save.mutate()
  }

  return (
    <div className="flex flex-col gap-6">
      <Section title="Dados do grupo">
        <form onSubmit={submit} className="flex flex-col gap-3 p-3">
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
          </div>
        </form>
      </Section>

      <Section title="Zona de perigo">
        <div className="flex flex-wrap items-center gap-3 p-3">
          <div className="flex-1 text-sm">
            <div className="font-semibold">Excluir grupo</div>
            <div className="text-muted">Remove o grupo do projeto. Grupos padrão do sistema não podem ser excluídos.</div>
          </div>
          <Button
            variant="danger"
            icon={<AdoIcon name="Delete" size={16} className="size-3.5" />}
            onClick={() => {
              setDelError(null)
              setConfirmDelete(true)
            }}
          >
            Excluir grupo
          </Button>
        </div>
      </Section>

      {confirmDelete && (
        <ConfirmTyped
          open
          title="Excluir grupo"
          expected={group.displayName}
          confirmLabel="Excluir grupo"
          busy={remove.isPending}
          error={delError}
          onConfirm={() => remove.mutate()}
          onClose={() => setConfirmDelete(false)}
        >
          O grupo <b>{group.displayName}</b> será excluído permanentemente.
        </ConfirmTyped>
      )}
    </div>
  )
}
