// Diálogos de repositório e branch: Novo repositório, Importar repositório, Nova branch e Fork.
import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Field, Input, Loading, Modal, Select } from '@/components/ui'
import { useRepoMutation, type GitRepo, type Version } from '../repoApi'
import { GITIGNORES, createBranch, createRepo, forkRepo, importRepo, importStatus, initializeRepo, listProjects } from './gitApi'
import { errMsg } from './util'

const REPO_NAME_RE = /^[^\s\\/:*?"<>|.~^[\]][^\\/:*?"<>|~^[\]]*[^\s.]$|^[^\s\\/:*?"<>|.~^[\]]$/

export function NewRepoDialog({ open, onClose, org, project, projectId, onCreated }: { open: boolean; onClose: () => void; org: string; project: string; projectId: string; onCreated: (name: string) => void }) {
  const [name, setName] = useState('')
  const [readme, setReadme] = useState(true)
  const [ignore, setIgnore] = useState('')
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (open) {
      setName('')
      setReadme(true)
      setIgnore('')
      setErr(null)
    }
  }, [open])
  const create = useRepoMutation(org, project, async () => {
    const r = await createRepo(org, project, projectId, name.trim())
    await initializeRepo(org, project, r.name, 'main', readme, ignore)
    return r
  })
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Novo repositório"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            variant="primary"
            loading={create.isPending}
            disabled={!REPO_NAME_RE.test(name.trim())}
            onClick={() => {
              setErr(null)
              create.mutate(undefined, { onSuccess: (r) => { onClose(); onCreated(r.name) }, onError: (e) => setErr(errMsg(e)) })
            }}
          >
            Criar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="text-[12px] text-muted">Tipo de repositório: Git</div>
        <Field label="Nome do repositório">
          <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" checked={readme} onChange={(e) => setReadme(e.target.checked)} />
          Adicionar um README
        </label>
        <Field label="Adicionar um .gitignore">
          <Select value={ignore} onChange={(e) => setIgnore(e.target.value)}>
            <option value="">Nenhum</option>
            {Object.keys(GITIGNORES).map((k) => (
              <option key={k} value={k}>{k}</option>
            ))}
          </Select>
        </Field>
        {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      </div>
    </Modal>
  )
}

/** Importa uma URL Git. Sem existing, cria o repositório antes; com existing, importa para ele (repositório vazio). */
export function ImportRepoDialog({ open, onClose, org, project, projectId, existing, onDone }: { open: boolean; onClose: () => void; org: string; project: string; projectId: string; existing?: GitRepo; onDone: (name: string) => void }) {
  const qc = useQueryClient()
  const [url, setUrl] = useState('')
  const [name, setName] = useState('')
  const [auth, setAuth] = useState(false)
  const [user, setUser] = useState('')
  const [pass, setPass] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [job, setJob] = useState<{ repo: string; id: number } | null>(null)
  useEffect(() => {
    if (open) {
      setUrl('')
      setName('')
      setAuth(false)
      setUser('')
      setPass('')
      setErr(null)
      setJob(null)
    }
  }, [open])
  const status = useQuery({
    queryKey: ['repos', org, project, 'import', job?.repo, job?.id],
    enabled: !!job,
    refetchInterval: (q) => (q.state.data && ['completed', 'failed', 'abandoned'].includes(q.state.data.status) ? false : 2000),
    queryFn: () => importStatus(org, project, job!.repo, job!.id)
  })
  const st = status.data?.status
  useEffect(() => {
    if (st === 'completed') void qc.invalidateQueries({ queryKey: ['repos', org, project] })
  }, [st, qc, org, project])
  const start = useRepoMutation(org, project, async () => {
    const repoName = existing ? existing.name : (await createRepo(org, project, projectId, name.trim())).name
    const r = await importRepo(org, project, projectId, repoName, { url: url.trim(), username: auth ? user : undefined, password: auth ? pass : undefined })
    return { repo: repoName, id: r.importRequestId }
  })
  const running = !!job && st !== 'completed' && st !== 'failed' && st !== 'abandoned'
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Importar um repositório Git"
      footer={
        <>
          <Button onClick={onClose}>{st === 'completed' ? 'Fechar' : 'Cancelar'}</Button>
          {st === 'completed' && job ? (
            <Button variant="primary" onClick={() => { onClose(); onDone(job.repo) }}>Abrir repositório</Button>
          ) : (
            <Button
              variant="primary"
              loading={start.isPending || running}
              disabled={!url.trim() || (!existing && !REPO_NAME_RE.test(name.trim())) || (auth && !pass)}
              onClick={() => {
                setErr(null)
                start.mutate(undefined, { onSuccess: (j) => setJob(j), onError: (e) => setErr(errMsg(e)) })
              }}
            >
              Importar
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="text-[12px] text-muted">Tipo de origem: Git</div>
        <Field label="URL de clone">
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com/org/repo.git" autoFocus />
        </Field>
        {!existing && (
          <Field label="Nome do repositório">
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
        )}
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" checked={auth} onChange={(e) => setAuth(e.target.checked)} />
          Requer autenticação
        </label>
        {auth && (
          <>
            <Field label="Nome de usuário">
              <Input value={user} onChange={(e) => setUser(e.target.value)} autoComplete="off" />
            </Field>
            <Field label="Senha ou token de acesso" hint="Usado só nesta importação, em uma conexão temporária que é removida ao terminar.">
              <Input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="off" />
            </Field>
          </>
        )}
        {job && status.isLoading && <Loading label="Iniciando importação…" />}
        {job && st && (
          <div className="text-[13px]">
            Importação: <b>{st === 'completed' ? 'concluída' : st === 'failed' ? 'falhou' : st === 'abandoned' ? 'abandonada' : 'em andamento'}</b>
            {status.data?.detailedStatus?.errorMessage && <div className="text-[12px] text-fail-ink">{status.data.detailedStatus.errorMessage}</div>}
          </div>
        )}
        {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      </div>
    </Modal>
  )
}

export function NewBranchDialog({ open, onClose, org, project, repo, branches, from, onCreated }: { open: boolean; onClose: () => void; org: string; project: string; repo: string; branches: string[]; from: Version; onCreated: (name: string) => void }) {
  const [name, setName] = useState('')
  const [base, setBase] = useState('')
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (open) {
      setName('')
      setBase(from.type + ':' + from.name)
      setErr(null)
    }
  }, [open, from.type, from.name])
  const create = useRepoMutation(org, project, () => {
    const i = base.indexOf(':')
    return createBranch(org, project, repo, name.trim(), { type: base.slice(0, i) as Version['type'], name: base.slice(i + 1) })
  })
  const known = base === from.type + ':' + from.name && from.type !== 'branch'
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Criar uma branch"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            variant="primary"
            loading={create.isPending}
            disabled={!/^[^\s~^:?*[\\]+$/.test(name.trim())}
            onClick={() => {
              setErr(null)
              create.mutate(undefined, { onSuccess: () => { onClose(); onCreated(name.trim()) }, onError: (e) => setErr(errMsg(e)) })
            }}
          >
            Criar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Nome da branch">
          <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus className="font-mono text-[12px]" />
        </Field>
        <Field label="Baseada em">
          <Select value={base} onChange={(e) => setBase(e.target.value)} className="font-mono text-[12px]">
            {known && <option value={base}>{from.name}</option>}
            {branches.map((b) => (
              <option key={b} value={'branch:' + b}>{b}</option>
            ))}
          </Select>
        </Field>
        {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      </div>
    </Modal>
  )
}

/** Fork: nome, projeto de destino e branches a copiar. */
export function ForkDialog({ open, onClose, org, repo, branches, onDone }: { open: boolean; onClose: () => void; org: string; repo: GitRepo; branches: string[]; onDone: (project: string, name: string) => void }) {
  const [name, setName] = useState(repo.name)
  const [target, setTarget] = useState(repo.project.id)
  const [only, setOnly] = useState<'all' | 'default'>('all')
  const [err, setErr] = useState<string | null>(null)
  const projects = useQuery({ queryKey: ['repos', org, 'projects'], enabled: open, queryFn: () => listProjects(org) })
  useEffect(() => {
    if (open) {
      setName(repo.name)
      setTarget(repo.project.id)
      setOnly('all')
      setErr(null)
    }
  }, [open, repo.name, repo.project.id])
  const qc = useQueryClient()
  const fork = useRepoMutation(org, repo.project.name, async () => {
    const def = (repo.defaultBranch ?? 'refs/heads/main').replace(/^refs\/heads\//, '')
    const r = await forkRepo(org, repo, name.trim(), target, only === 'default' ? [def] : [])
    await qc.invalidateQueries({ queryKey: ['repos'] })
    return r
  })
  const proj = projects.data?.find((p) => p.id === target)
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={'Fazer fork de ' + repo.name}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            variant="primary"
            loading={fork.isPending}
            disabled={!REPO_NAME_RE.test(name.trim()) || !target}
            onClick={() => {
              setErr(null)
              fork.mutate(undefined, { onSuccess: (r) => { onClose(); onDone(proj?.name ?? r.project.name, r.name) }, onError: (e) => setErr(errMsg(e)) })
            }}
          >
            Fork
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Nome">
          <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <Field label="Projeto de destino">
          <Select value={target} onChange={(e) => setTarget(e.target.value)}>
            {!projects.data && <option value={target}>{repo.project.name}</option>}
            {projects.data?.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </Select>
        </Field>
        <Field label="Branches" hint={branches.length + ' branch(es) no repositório de origem'}>
          <Select value={only} onChange={(e) => setOnly(e.target.value as 'all' | 'default')}>
            <option value="all">Todas as branches</option>
            <option value="default">Somente a branch padrão</option>
          </Select>
        </Field>
        {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      </div>
    </Modal>
  )
}
