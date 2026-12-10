// Peças compartilhadas pelas telas de Repos: resolução do repositório pela URL, troca de repositório,
// seletor de branch/tag (versão) e diálogo de clone.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AdoIcon, type AdoIconName } from '@/components/AdoIcon'
import { Button, Empty, ErrorBox, Loading, Modal, Tabs, Field, Input, cx } from '@/components/ui'
import { useScope } from '@/lib/context'
import { openExternal, seg, webUrl } from '@/lib/api'
import { Popover } from './fileParts/menu'
import { ImportRepoDialog, NewBranchDialog, NewRepoDialog } from './fileParts/repoDialogs'
import {
  useAdoList,
  useRepos,
  parseVersion,
  versionToStr,
  type GitRef,
  type GitRepo,
  type Version
} from './repoApi'

const LAST_REPO_KEY = 'devops-desktop:repos:last'

/** Base das rotas de Repos dentro do projeto atual. */
export function useReposBase() {
  const { org, project } = useScope()
  return `/${org}/${seg(project)}/repos`
}

function readLastRepo(org: string, project: string): string | null {
  try {
    const all = JSON.parse(localStorage.getItem(LAST_REPO_KEY) ?? '{}') as Record<string, string>
    return all[`${org}/${project}`] ?? null
  } catch {
    return null
  }
}

function saveLastRepo(org: string, project: string, repo: string) {
  try {
    const all = JSON.parse(localStorage.getItem(LAST_REPO_KEY) ?? '{}') as Record<string, string>
    all[`${org}/${project}`] = repo
    localStorage.setItem(LAST_REPO_KEY, JSON.stringify(all))
  } catch {
    /* localStorage indisponível: segue sem lembrar */
  }
}

/**
 * Resolve o repositório da URL (:repo). Sem repo na URL, usa o último escolhido (ou o primeiro)
 * e reescreve a rota para incluir o nome. Renderiza children(repo) quando resolvido.
 */
export function RepoGate({ children }: { children: (repo: GitRepo) => ReactNode }) {
  const { org, project } = useScope()
  const { repo: param } = useParams()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const repos = useRepos(org, project)

  useEffect(() => {
    if (!repos.data || repos.data.length === 0) return
    if (param) {
      if (repos.data.some((r) => r.name === param)) saveLastRepo(org, project, param)
      return
    }
    const last = readLastRepo(org, project)
    const pick = repos.data.find((r) => r.name === last) ?? repos.data[0]!
    navigate(`${pathname.replace(/\/$/, '')}/${seg(pick.name)}`, { replace: true })
  }, [repos.data, param, org, project, pathname, navigate])

  if (repos.isLoading) return <Loading label="Carregando repositórios…" />
  if (repos.isError) return <ErrorBox error={repos.error} onRetry={() => repos.refetch()} />
  if (!repos.data || repos.data.length === 0) return <Empty title="Nenhum repositório neste projeto" />
  if (!param) return <Loading label="Abrindo repositório…" />
  const repo = repos.data.find((r) => r.name === param)
  if (!repo) return <Empty title="Repositório não encontrado">O repositório "{param}" não existe neste projeto.</Empty>
  return <>{children(repo)}</>
}

/** Seletor de repositório do cabeçalho: busca e, no rodapé, Novo repositório, Importar e Gerenciar. Troca mantém a tela atual (screen) e zera a sub-rota. */
export function RepoSwitcher({ screen, repo }: { screen: string; repo: GitRepo }) {
  const { org, project } = useScope()
  const navigate = useNavigate()
  const repos = useRepos(org, project)
  const base = useReposBase()
  const ref = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [term, setTerm] = useState('')
  const [dlg, setDlg] = useState<'new' | 'import' | null>(null)
  if (!repos.data) return null
  const go = (name: string) => navigate(`${base}/${screen}/${seg(name)}`)
  const list = repos.data.filter((r) => r.name.toLowerCase().includes(term.trim().toLowerCase()))
  const footer = 'flex h-8 w-full items-center gap-2 px-3 text-left text-sm hover:bg-fill'
  return (
    <>
      <button
        ref={ref}
        type="button"
        aria-label="Repositório"
        className="flex h-8 w-56 items-center gap-2 rounded-sm bg-fill px-2 text-[12px] hover:bg-fill-hover"
        onClick={() => {
          setTerm('')
          setOpen((o) => !o)
        }}
      >
        <AdoIcon name="Branch" size={16} className="shrink-0 text-muted" />
        <span className="flex-1 truncate text-left">{repo.name}</span>
        <AdoIcon name="ChevronDown" size={14} className="shrink-0 text-muted" />
      </button>
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} width={288}>
        <div className="relative border-b border-border p-2">
          <AdoIcon name="Search" size={14} className="pointer-events-none absolute left-4 top-4 text-muted" />
          <Input autoFocus className="pl-7" placeholder="Buscar repositório" value={term} onChange={(e) => setTerm(e.target.value)} />
        </div>
        <ul className="scroll max-h-64 overflow-auto py-1">
          {list.length === 0 && <li className="px-3 py-2 text-[12px] text-muted">Nenhum repositório encontrado.</li>}
          {list.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                className={cx('flex h-8 w-full items-center gap-2 px-3 text-left text-sm hover:bg-fill', r.name === repo.name && 'bg-row-selected font-semibold')}
                onClick={() => {
                  setOpen(false)
                  if (r.name !== repo.name) go(r.name)
                }}
              >
                <span className="w-4 shrink-0">{r.name === repo.name && <AdoIcon name="CheckMark" size={16} />}</span>
                <span className="truncate">{r.name}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="border-t border-border py-1">
          <button type="button" className={footer} onClick={() => { setOpen(false); setDlg('new') }}>
            <AdoIcon name="CalculatorAddition" size={14} className="text-muted" /> Novo repositório
          </button>
          <button type="button" className={footer} onClick={() => { setOpen(false); setDlg('import') }}>
            <AdoIcon name="Download" size={14} className="text-muted" /> Importar repositório
          </button>
          <button type="button" className={footer} onClick={() => { setOpen(false); openExternal(webUrl(org, `${seg(project)}/_settings/repositories`)) }}>
            <AdoIcon name="Settings" size={14} className="text-muted" /> Gerenciar repositórios
          </button>
        </div>
      </Popover>
      <NewRepoDialog open={dlg === 'new'} onClose={() => setDlg(null)} org={org} project={project} projectId={repo.project.id} onCreated={go} />
      <ImportRepoDialog open={dlg === 'import'} onClose={() => setDlg(null)} org={org} project={project} projectId={repo.project.id} onDone={go} />
    </>
  )
}

/** Versão (branch, tag ou commit) guardada em ?v=. Padrão: branch padrão do repositório. */
export function useVersion(repo: GitRepo): [Version, (v: Version) => void] {
  const [params, setParams] = useSearchParams()
  const fallback: Version = { type: 'branch', name: (repo.defaultBranch ?? 'refs/heads/main').replace(/^refs\/heads\//, '') }
  const v = parseVersion(params.get('v'), fallback)
  const set = (next: Version) => {
    const p = new URLSearchParams(params)
    p.set('v', versionToStr(next))
    setParams(p, { replace: false })
  }
  return [v, set]
}

/** Lista de refs do repositório (branches ou tags), para selects de versão. */
export function useRefs(org: string, project: string, repo: string, kind: 'heads' | 'tags') {
  return useAdoList<GitRef>(org, project, ['refs', repo, kind], {
    path: `${seg(project)}/_apis/git/repositories/${seg(repo)}/refs`,
    query: { filter: `${kind}/`, peelTags: kind === 'tags' ? true : undefined, $top: 1000 }
  })
}

/** Seletor de branch ou tag, com busca, abas Branches/Tags e a opção Nova branch. */
export function VersionSelect({
  org,
  project,
  repo,
  value,
  onChange,
  className
}: {
  org: string
  project: string
  repo: string
  value: Version
  onChange: (v: Version) => void
  className?: string
}) {
  const heads = useRefs(org, project, repo, 'heads')
  const tags = useRefs(org, project, repo, 'tags')
  const ref = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [term, setTerm] = useState('')
  const [tab, setTab] = useState<'branches' | 'tags'>(value.type === 'tag' ? 'tags' : 'branches')
  const [newOpen, setNewOpen] = useState(false)
  const names = (list: GitRef[] | undefined) => (list ?? []).map((r) => r.name.replace(/^refs\/(heads|tags)\//, ''))
  const branchNames = names(heads.data)
  const shown = (tab === 'branches' ? branchNames : names(tags.data)).filter((n) => n.toLowerCase().includes(term.trim().toLowerCase()))
  const iconName: AdoIconName = value.type === 'tag' ? 'Tag' : value.type === 'commit' ? 'Commit' : 'Branch'
  const label = value.type === 'commit' ? value.name.slice(0, 8) : value.name
  const pick = (v: Version) => {
    setOpen(false)
    onChange(v)
  }
  return (
    <>
      <button
        ref={ref}
        type="button"
        aria-label="Branch ou tag"
        className={cx('flex h-8 w-64 items-center gap-2 rounded-sm bg-fill px-2 font-mono text-[12px] hover:bg-fill-hover', className)}
        onClick={() => {
          setTerm('')
          setTab(value.type === 'tag' ? 'tags' : 'branches')
          setOpen((o) => !o)
        }}
      >
        <AdoIcon name={iconName} size={16} className="shrink-0 text-muted" />
        <span className="flex-1 truncate text-left">{label}</span>
        <AdoIcon name="ChevronDown" size={14} className="shrink-0 text-muted" />
      </button>
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} width={320}>
        <div className="relative border-b border-border p-2">
          <AdoIcon name="Search" size={14} className="pointer-events-none absolute left-4 top-4 text-muted" />
          <Input autoFocus className="pl-7" placeholder={tab === 'branches' ? 'Buscar branch' : 'Buscar tag'} value={term} onChange={(e) => setTerm(e.target.value)} />
        </div>
        <Tabs
          className="px-2"
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'branches', label: 'Branches' },
            { key: 'tags', label: 'Tags' }
          ]}
        />
        <ul className="scroll max-h-64 overflow-auto py-1">
          {(tab === 'branches' ? heads : tags).isLoading && <li className="px-3 py-2 text-[12px] text-muted">Carregando…</li>}
          {shown.length === 0 && !(tab === 'branches' ? heads : tags).isLoading && <li className="px-3 py-2 text-[12px] text-muted">Nada encontrado.</li>}
          {shown.map((n) => {
            const type: Version['type'] = tab === 'branches' ? 'branch' : 'tag'
            const current = value.type === type && value.name === n
            return (
              <li key={n}>
                <button
                  type="button"
                  className={cx('flex h-8 w-full items-center gap-2 px-3 text-left font-mono text-[12px] hover:bg-fill', current && 'bg-row-selected font-semibold')}
                  onClick={() => pick({ type, name: n })}
                >
                  <span className="w-4 shrink-0">{current && <AdoIcon name="CheckMark" size={16} />}</span>
                  <span className="truncate">{n}</span>
                </button>
              </li>
            )
          })}
        </ul>
        <div className="border-t border-border py-1">
          <button
            type="button"
            className="flex h-8 w-full items-center gap-2 px-3 text-left text-sm hover:bg-fill"
            onClick={() => {
              setOpen(false)
              setNewOpen(true)
            }}
          >
            <AdoIcon name="CalculatorAddition" size={14} className="text-muted" /> Nova branch
          </button>
        </div>
      </Popover>
      <NewBranchDialog open={newOpen} onClose={() => setNewOpen(false)} org={org} project={project} repo={repo} branches={branchNames} from={value} onCreated={(n) => onChange({ type: 'branch', name: n })} />
    </>
  )
}

/** Diálogo "Clonar" com URLs HTTPS e SSH e botão copiar. */
export function CloneDialog({ repo, open, onClose }: { repo: GitRepo; open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Clonar repositório" width={560}>
      <div className="flex flex-col gap-3">
        <CopyField label="HTTPS" value={repo.remoteUrl} />
        <CopyField label="SSH" value={repo.sshUrl} />
        <p className="text-[12px] text-muted">
          Use o PAT como senha ao clonar por HTTPS. O app não grava credenciais nos comandos copiados.
        </p>
      </div>
    </Modal>
  )
}

function CopyField({ label, value }: { label: string; value: string }) {
  const [ok, setOk] = useState(false)
  return (
    <Field label={label}>
      <div className="flex items-center gap-2">
        <Input readOnly value={value} className="font-mono text-[12px]" onFocus={(e) => e.currentTarget.select()} />
        <Button
          icon={ok ? <AdoIcon name="CheckMark" size={16} /> : <AdoIcon name="Copy" size={16} />}
          onClick={async () => {
            await navigator.clipboard.writeText(value).catch(() => undefined)
            setOk(true)
            setTimeout(() => setOk(false), 1500)
          }}
        >
          {ok ? 'Copiado' : 'Copiar'}
        </Button>
      </div>
    </Field>
  )
}
