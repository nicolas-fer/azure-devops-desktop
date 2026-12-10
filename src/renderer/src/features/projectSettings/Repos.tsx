import { AdoIcon } from '@/components/AdoIcon'
import { useState, type ReactNode } from 'react'
import { Link, Route, Routes, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ado, adoList, openExternal, seg, webUrl } from '@/lib/api'
import { useScope } from '@/lib/context'
import { Badge, Button, Code, Empty, ErrorBox, IconButton, Input, Loading, PageHeader, Section, StateLabel, Tabs, type Zone } from '@/components/ui'
import { ConfirmTyped, NamedModal, errMsg, useProjectDetail } from './shared'
import { POLICY, PolicySettingsForm, policyKind, type PolicySettings } from './pipelineParts/policies'
import { SecurityPanel } from './pipelineParts/security'

interface GitRepo {
  id: string
  name: string
  defaultBranch?: string
  size?: number
  isDisabled?: boolean
  isInMaintenance?: boolean
  remoteUrl?: string
  project?: { id?: string }
}

interface PolicyConfig {
  id: number
  isEnabled: boolean
  isBlocking: boolean
  isDeleted?: boolean
  type: { id: string; displayName?: string }
  settings?: PolicySettings
}

interface PolicyType {
  id: string
  displayName: string
}

interface BuildDef {
  id: number
  name: string
}

type Dialog = { kind: 'create' } | { kind: 'rename'; repo: GitRepo } | { kind: 'delete'; repo: GitRepo } | null

const GIT_NS = '2e9eb7ed-3c0a-47d4-87c1-0ffdd275fd87'
const branchName = (ref?: string | null) => (ref ? ref.replace(/^refs\/heads\//, '') : '')

export function formatBytes(n?: number): string {
  if (n === undefined || n === null) return '—'
  if (n < 1024) return `${n} B`
  const units = ['KB', 'MB', 'GB']
  let v = n / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toFixed(v < 10 ? 1 : 0)} ${units[i]}`
}

export function Repos() {
  return (
    <Routes>
      <Route index element={<RepoBrowser />} />
      <Route path=":repoId" element={<RepoBrowser />} />
      <Route path=":repoId/branch" element={<BranchPage />} />
    </Routes>
  )
}

function useRepos(org: string, project: string) {
  return useQuery({
    queryKey: ['ps', org, project, 'repos'],
    queryFn: () => adoList<GitRepo>({ org, path: `${seg(project)}/_apis/git/repositories` })
  })
}

function RepoBrowser() {
  const { org, project } = useScope()
  const { repoId } = useParams()
  const navigate = useNavigate()
  const repos = useRepos(org, project)
  const [q, setQ] = useState('')
  const [dialog, setDialog] = useState<Dialog>(null)
  const [error, setError] = useState<string | null>(null)
  const qc = useQueryClient()
  const filtered = (repos.data ?? []).filter((r) => r.name.toLowerCase().includes(q.trim().toLowerCase()))
  const selected = repoId && repoId !== 'all' ? repos.data?.find((r) => r.id === repoId) : undefined

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['ps', org, project, 'repos'] })
    qc.invalidateQueries({ queryKey: [org, project, 'repos'] })
  }
  const close = () => {
    setDialog(null)
    setError(null)
  }
  const save = useMutation({
    mutationFn: (v: { name: string; description: string; repo?: GitRepo }) =>
      ado<GitRepo>({
        org,
        method: v.repo ? 'PATCH' : 'POST',
        path: v.repo ? `${seg(project)}/_apis/git/repositories/${seg(v.repo.id)}` : `${seg(project)}/_apis/git/repositories`,
        body: { name: v.name }
      }),
    onSuccess: () => {
      close()
      invalidate()
    },
    onError: (e) => setError(errMsg(e))
  })
  const remove = useMutation({
    mutationFn: (r: GitRepo) => ado({ org, method: 'DELETE', path: `${seg(project)}/_apis/git/repositories/${seg(r.id)}` }),
    onSuccess: () => {
      close()
      invalidate()
      navigate('..')
    },
    onError: (e) => setError(errMsg(e))
  })

  return (
    <>
      <PageHeader title="Repositórios" breadcrumb={<span>Configurações do projeto · {project}</span>} />
      <div className="flex min-h-0">
        <aside className="flex w-64 shrink-0 flex-col gap-2 border-r border-border p-3">
          <Input placeholder="Buscar" value={q} onChange={(e) => setQ(e.target.value)} />
          <Button variant="primary" icon={<AdoIcon name="CalculatorAddition" size={16} className="size-3.5" />} onClick={() => setDialog({ kind: 'create' })}>
            Criar
          </Button>
          <button type="button" className={`rounded-sm px-2 py-1 text-left text-sm ${!selected ? 'bg-row-selected font-semibold' : ''}`} onClick={() => navigate(repoId ? '..' : '.')}>
            Todos os repositórios
          </button>
          {repos.isLoading && <Loading />}
          {filtered.map((r) => (
            <button
              key={r.id}
              type="button"
              className={`rounded-sm px-2 py-1 text-left text-sm ${selected?.id === r.id ? 'bg-row-selected font-semibold' : ''}`}
              onClick={() => navigate(r.id)}
            >
              {r.name}
            </button>
          ))}
        </aside>
        <div className="min-w-0 flex-1 p-4">
          {!selected ? (
            <AllRepos repos={filtered} onOpen={(id) => navigate(id)} />
          ) : (
            <RepoDetail
              org={org}
              project={project}
              repo={selected}
              onRename={() => setDialog({ kind: 'rename', repo: selected })}
              onDelete={() => setDialog({ kind: 'delete', repo: selected })}
            />
          )}
        </div>
      </div>
      {dialog?.kind === 'create' && (
        <NamedModal open title="Novo repositório" submitLabel="Criar" busy={save.isPending} error={error} onSubmit={(v) => save.mutate(v)} onClose={close} />
      )}
      {dialog?.kind === 'rename' && (
        <NamedModal
          open
          title="Renomear repositório"
          initialName={dialog.repo.name}
          submitLabel="Renomear"
          busy={save.isPending}
          error={error}
          onSubmit={(v) => save.mutate({ ...v, repo: dialog.repo })}
          onClose={close}
        />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmTyped open title="Excluir repositório" expected={dialog.repo.name} confirmLabel="Excluir repositório" busy={remove.isPending} error={error} onConfirm={() => remove.mutate(dialog.repo)} onClose={close}>
          O repositório <b>{dialog.repo.name}</b>, com todo o histórico, será excluído.
        </ConfirmTyped>
      )}
    </>
  )
}

function AllRepos({ repos, onOpen }: { repos: GitRepo[]; onOpen: (id: string) => void }) {
  if (!repos.length) return <Empty title="Nenhum repositório neste projeto" />
  return (
    <ul className="divide-y divide-border rounded-sm border border-border">
      {repos.map((r) => (
        <li key={r.id}>
          <button type="button" className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-row-hover" onClick={() => onOpen(r.id)}>
            <span className="flex-1 font-semibold">{r.name}</span>
            <span className="narrow text-muted">{formatBytes(r.size)}</span>
            <RepoState repo={r} />
          </button>
        </li>
      ))}
    </ul>
  )
}

function RepoState({ repo }: { repo: GitRepo }) {
  const zone: Zone = repo.isDisabled ? 'idle' : repo.isInMaintenance ? 'progress' : 'done'
  const label = repo.isDisabled ? 'Desativado' : repo.isInMaintenance ? 'Em manutenção' : 'Ativo'
  return <StateLabel zone={zone}>{label}</StateLabel>
}

function RepoDetail({ org, project, repo, onRename, onDelete }: { org: string; project: string; repo: GitRepo; onRename: () => void; onDelete: () => void }) {
  const [tab, setTab] = useState<'settings' | 'policies' | 'security'>('settings')
  const detail = useProjectDetail(org, project)
  const projectId = repo.project?.id || detail.data?.id || ''
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <h2 className="text-base font-semibold">{repo.name}</h2>
        <div className="flex-1" />
        <IconButton title="Renomear" onClick={onRename}><AdoIcon name="Edit" size={16} className="size-3.5" /></IconButton>
        <IconButton title="Excluir" onClick={onDelete}><AdoIcon name="Delete" size={16} className="size-3.5" /></IconButton>
      </div>
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'settings', label: 'Configurações' },
          { key: 'policies', label: 'Políticas' },
          { key: 'security', label: 'Segurança' }
        ]}
      />
      {tab === 'settings' && <RepoSettings org={org} project={project} repo={repo} />}
      {tab === 'policies' && <RepoPolicies org={org} project={project} repo={repo} />}
      {tab === 'security' && projectId && (
        <SecurityPanel
          org={org}
          namespaceId={GIT_NS}
          tokenPrefix={`repoV2/${projectId}/${repo.id}`}
          portalPath={`${seg(project)}/_settings/repositories?repo=${repo.id}&_a=permissions`}
          title="Permissões"
        />
      )}
    </div>
  )
}

function RepoSettings({ org, project, repo }: { org: string; project: string; repo: GitRepo }) {
  const qc = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  const portal = webUrl(org, `${seg(project)}/_settings/repositories?repo=${repo.id}`)
  const save = useMutation({
    mutationFn: (isDisabled: boolean) => ado({ org, method: 'PATCH', path: `${seg(project)}/_apis/git/repositories/${seg(repo.id)}`, body: { isDisabled } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ps', org, project, 'repos'] }),
    onError: (e) => setError(errMsg(e))
  })
  const rows: { label: string; description: string; control: ReactNode }[] = [
    {
      label: 'Forks',
      description: 'Permitir que usuários criem forks deste repositório. O portal controla esta opção.',
      control: <Button size="sm" onClick={() => openExternal(portal)}>Abrir no portal</Button>
    },
    {
      label: 'Vínculo de menções em commits',
      description: 'Ligar menções de work items em mensagens de commit. Sem API pública de escrita.',
      control: <Button size="sm" onClick={() => openExternal(portal)}>Abrir no portal</Button>
    },
    {
      label: 'Transição de work items',
      description: 'Transicionar work items mencionados em commits. Sem API pública de escrita.',
      control: <Button size="sm" onClick={() => openExternal(portal)}>Abrir no portal</Button>
    },
    {
      label: 'Desabilitar repositório',
      description: 'Impede pushes e a criação de pull requests neste repositório.',
      control: (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={!!repo.isDisabled} onChange={(e) => save.mutate(e.target.checked)} />
          {repo.isDisabled ? 'Desabilitado' : 'Habilitado'}
        </label>
      )
    }
  ]
  return (
    <Section title="Configurações do repositório">
      {error && <ErrorBox error={error} />}
      <ul className="divide-y divide-border">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-3 px-3 py-3 text-sm">
            <div className="min-w-0 flex-1">
              <div className="font-semibold">{r.label}</div>
              <div className="text-[12px] text-muted">{r.description}</div>
            </div>
            {r.control}
          </li>
        ))}
      </ul>
    </Section>
  )
}

function RepoPolicies({ org, project, repo }: { org: string; project: string; repo: GitRepo }) {
  const navigate = useNavigate()
  const policies = useQuery({
    queryKey: ['ps', org, project, 'policies'],
    queryFn: () => adoList<PolicyConfig>({ org, path: `${seg(project)}/_apis/policy/configurations` })
  })
  const types = useQuery({
    queryKey: ['ps', org, project, 'policy-types'],
    queryFn: () => adoList<PolicyType>({ org, path: `${seg(project)}/_apis/policy/types` }),
    staleTime: Infinity
  })
  const [pattern, setPattern] = useState('main')
  const rows = (policies.data ?? []).filter((p) => !p.isDeleted && (p.settings?.scope ?? []).some((s) => !s.repositoryId || s.repositoryId === repo.id))
  const branches = new Map<string, number>()
  for (const p of rows) {
    for (const s of p.settings?.scope ?? []) {
      const key = s.refName || '*'
      branches.set(key, (branches.get(key) ?? 0) + 1)
    }
  }
  const repoWide = rows.filter((p) => (p.settings?.scope ?? []).every((s) => !s.refName))
  return (
    <div className="flex flex-col gap-4">
      <Section title="Políticas do repositório">
        {policies.isLoading && <Loading />}
        {policies.isError && <ErrorBox error={policies.error} onRetry={() => policies.refetch()} />}
        {repoWide.length === 0 && <p className="p-3 text-sm text-muted">Nenhuma política só do repositório.</p>}
        <ul className="divide-y divide-border">
          {repoWide.map((p) => (
            <li key={p.id} className="px-3 py-2 text-sm">
              {types.data?.find((t) => t.id === p.type.id)?.displayName ?? p.type.displayName ?? p.type.id}
              {p.isEnabled ? <Badge>Ativa</Badge> : <Badge>Inativa</Badge>}
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Proteção por branch">
        <ul className="divide-y divide-border">
          {[...branches.entries()].filter(([ref]) => ref !== '*').map(([ref, count]) => (
            <li key={ref}>
              <button type="button" className="flex w-full items-center px-3 py-2 text-left text-sm hover:bg-row-hover" onClick={() => navigate(`branch?ref=${encodeURIComponent(ref)}`)}>
                <Code>{branchName(ref)}</Code>
                <span className="ml-auto text-muted">{count} políticas</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="flex gap-2 p-3">
          <Input className="w-64" value={pattern} onChange={(e) => setPattern(e.target.value)} placeholder="nome ou padrão da branch" />
          <Button
            variant="primary"
            onClick={() => {
              const ref = pattern.includes('*') ? pattern : pattern.startsWith('refs/') ? pattern : `refs/heads/${pattern}`
              navigate(`branch?ref=${encodeURIComponent(ref)}`)
            }}
          >
            Adicionar branch ou padrão
          </Button>
        </div>
      </Section>
    </div>
  )
}

const BRANCH_POLICIES: { id: string; label: string }[] = [
  { id: POLICY.minReviewers, label: 'Revisores mínimos' },
  { id: POLICY.required, label: 'Revisores incluídos automaticamente' },
  { id: POLICY.workItem, label: 'Work items vinculados' },
  { id: POLICY.comments, label: 'Resolução de comentários' },
  { id: POLICY.merge, label: 'Tipos de merge permitidos' },
  { id: POLICY.build, label: 'Validação de build' },
  { id: POLICY.status, label: 'Status checks' }
]

function BranchPage() {
  const { org, project } = useScope()
  const { repoId = '' } = useParams()
  const [params] = useSearchParams()
  const ref = params.get('ref') || 'refs/heads/main'
  const repos = useRepos(org, project)
  const repo = repos.data?.find((r) => r.id === repoId)
  const policies = useQuery({
    queryKey: ['ps', org, project, 'policies'],
    queryFn: () => adoList<PolicyConfig>({ org, path: `${seg(project)}/_apis/policy/configurations` })
  })
  const types = useQuery({
    queryKey: ['ps', org, project, 'policy-types'],
    queryFn: () => adoList<PolicyType>({ org, path: `${seg(project)}/_apis/policy/types` }),
    staleTime: Infinity
  })
  const builds = useQuery({
    queryKey: ['ps', org, project, 'build-defs'],
    queryFn: () => adoList<BuildDef>({ org, path: `${seg(project)}/_apis/build/definitions`, query: { $top: 200 } })
  })
  const matchKind = ref.includes('*') ? 'Wildcard' : 'Exact'
  const mine = (policies.data ?? []).filter(
    (p) => !p.isDeleted && (p.settings?.scope ?? []).some((s) => s.repositoryId === repoId && s.refName === ref)
  )

  return (
    <>
      <PageHeader title={branchName(ref) || ref} breadcrumb={<Link to="..">Repositórios</Link>} subtitle={repo?.name} />
      <div className="flex flex-col gap-4 p-6">
        {policies.isLoading && <Loading />}
        {BRANCH_POLICIES.map((kind) => {
          const typeName = types.data?.find((t) => t.id === kind.id || policyKind(t.id, t.displayName) === policyKind(kind.id, kind.label))?.displayName
          const existing = mine.filter((p) => p.type.id === kind.id || policyKind(p.type.id, p.type.displayName) === policyKind(kind.id, kind.label))
          return (
            <PolicyCard
              key={kind.id}
              org={org}
              project={project}
              repoId={repoId}
              refName={ref}
              matchKind={matchKind}
              typeId={existing[0]?.type.id ?? types.data?.find((t) => policyKind(t.id, t.displayName) === policyKind(kind.id))?.id ?? kind.id}
              label={typeName || kind.label}
              existing={existing}
              builds={builds.data ?? []}
            />
          )
        })}
      </div>
    </>
  )
}

function PolicyCard({
  org,
  project,
  repoId,
  refName,
  matchKind,
  typeId,
  label,
  existing,
  builds
}: {
  org: string
  project: string
  repoId: string
  refName: string
  matchKind: string
  typeId: string
  label: string
  existing: PolicyConfig[]
  builds: BuildDef[]
}) {
  const qc = useQueryClient()
  const current = existing[0]
  const [open, setOpen] = useState(false)
  const [enabled, setEnabled] = useState(current?.isEnabled ?? true)
  const [blocking, setBlocking] = useState(current?.isBlocking ?? true)
  const [settings, setSettings] = useState<PolicySettings>(current?.settings ?? {})
  const [error, setError] = useState<string | null>(null)

  const scope = [{ repositoryId: repoId, refName, matchKind }]
  const body = {
    isEnabled: enabled,
    isBlocking: blocking,
    type: { id: typeId },
    settings: { ...settings, scope }
  }

  const save = useMutation({
    mutationFn: () =>
      ado({
        org,
        method: current ? 'PUT' : 'POST',
        path: current ? `${seg(project)}/_apis/policy/configurations/${current.id}` : `${seg(project)}/_apis/policy/configurations`,
        body: current ? { ...current, ...body } : body
      }),
    onSuccess: () => {
      setError(null)
      setOpen(false)
      qc.invalidateQueries({ queryKey: ['ps', org, project, 'policies'] })
    },
    onError: (e) => setError(errMsg(e))
  })
  const remove = useMutation({
    mutationFn: () => ado({ org, method: 'DELETE', path: `${seg(project)}/_apis/policy/configurations/${current!.id}` }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ps', org, project, 'policies'] }),
    onError: (e) => setError(errMsg(e))
  })

  return (
    <Section
      title={label}
      actions={
        <span className="flex gap-2">
          {current && <Button size="sm" variant="danger" loading={remove.isPending} onClick={() => remove.mutate()}>Remover</Button>}
          <Button size="sm" onClick={() => setOpen((v) => !v)}>{current ? 'Editar' : 'Adicionar'}</Button>
        </span>
      }
    >
      <div className="px-3 py-2 text-sm text-muted">
        {current ? (current.isEnabled ? 'Ativa' : 'Inativa') + (current.isBlocking ? ' · obrigatória' : ' · opcional') : 'Não configurada'}
      </div>
      {open && (
        <div className="flex flex-col gap-3 border-t border-border p-3">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Habilitada</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={blocking} onChange={(e) => setBlocking(e.target.checked)} /> Obrigatória</label>
          <PolicySettingsForm typeId={typeId} displayName={label} settings={settings} onChange={setSettings} buildOptions={builds} />
          {error && <ErrorBox error={error} />}
          <Button variant="primary" loading={save.isPending} onClick={() => save.mutate()}>Salvar</Button>
        </div>
      )}
    </Section>
  )
}
