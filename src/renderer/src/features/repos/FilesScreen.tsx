// Tela Arquivos (hub Repos > Arquivos): árvore, pasta (Nome / Última alteração / Commits, README), arquivo
// (Conteúdo, Histórico, Comparar, Blame), menu "…", edição com commit, Ir para arquivo (t), Fork e repositório vazio.
// As peças ficam em ./fileParts.
import { useEffect, useState, type ReactNode } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { GitFork, Hammer } from 'lucide-react'
import { Button, Empty, ErrorBox, ExternalButton, Loading, PageHeader, Tabs } from '@/components/ui'
import { ado, seg, webUrl } from '@/lib/api'
import { useScope } from '@/lib/context'
import { AdoIcon } from '@/components/AdoIcon'
import { CloneDialog, RepoGate, RepoSwitcher, VersionSelect, useReposBase, useRefs, useVersion } from './repoParts'
import { repoKey, repoPath, versionQuery, versionToStr, type GitItem, type GitRepo } from './repoApi'
import { useItemActions } from './fileParts/actions'
import { EmptyRepo } from './fileParts/EmptyRepo'
import { FilePane, type FileTab } from './fileParts/FilePane'
import { FolderPane } from './fileParts/FolderPane'
import { GoToFile, isTypingTarget } from './fileParts/GoToFile'
import { ForkDialog, ImportRepoDialog } from './fileParts/repoDialogs'
import { HistoryTab } from './fileParts/tabs'
import { TreeNode, childrenOf } from './fileParts/Tree'
import { copyText, encodePath, normPath, parseLineHash, toItemPath } from './fileParts/util'

const TABS: FileTab[] = ['conteudo', 'historico', 'comparar', 'blame']

export function FilesScreen() {
  return <RepoGate>{(repo) => <FilesView repo={repo} />}</RepoGate>
}

/** Estados de loading/erro de uma query local, com dados entregues a children. */
function QueryState<T>({
  query,
  label,
  children
}: {
  query: { isLoading: boolean; isError: boolean; error: unknown; data?: T; refetch: () => unknown }
  label: string
  children: (data: T) => ReactNode
}) {
  if (query.isLoading) return <Loading label={'Carregando ' + label + '…'} />
  if (query.isError) return <ErrorBox error={query.error} onRetry={() => query.refetch()} />
  if (query.data === undefined) return null
  return <>{children(query.data)}</>
}

function FilesView({ repo }: { repo: GitRepo }) {
  const { org, project } = useScope()
  const { '*': splat = '' } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const base = useReposBase()
  const [version, setVersion] = useVersion(repo)
  const [cloneOpen, setCloneOpen] = useState(false)
  const [forkOpen, setForkOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [gotoOpen, setGotoOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const itemPath = toItemPath(splat)
  const vq = versionQuery(version)
  const rawTab = params.get('tab') as FileTab | null
  const tab: FileTab = rawTab && TABS.includes(rawTab) ? rawTab : 'conteudo'
  const cmp = params.get('cmp') ?? undefined
  const line = parseLineHash(location.hash)

  const pathTo = (p: string) => base + '/files/' + seg(repo.name) + (p === '/' ? '' : '/' + encodePath(p))
  const searchFor = (t?: FileTab, c?: string) => {
    const sp = new URLSearchParams()
    sp.set('v', versionToStr(version))
    if (t && t !== 'conteudo') sp.set('tab', t)
    if (c) sp.set('cmp', c)
    return '?' + sp.toString()
  }
  const openPath = (p: string, t?: FileTab, c?: string) => navigate({ pathname: pathTo(p), search: searchFor(t, c) })
  const setTab = (t: FileTab) => navigate({ pathname: pathTo(itemPath), search: searchFor(t, t === 'comparar' ? cmp : undefined) }, { replace: true })
  const setLine = (from: number | null, to?: number) =>
    navigate(
      { pathname: pathTo(itemPath), search: searchFor(tab, cmp), hash: from ? '#L' + from + (to && to !== from ? '-L' + to : '') : '' },
      { replace: true }
    )

  // Atalho "t": Ir para arquivo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 't' || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
      if (isTypingTarget(e.target) || document.querySelector('[role="dialog"]')) return
      e.preventDefault()
      setGotoOpen(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const heads = useRefs(org, project, repo.name, 'heads')
  const empty = heads.isSuccess && heads.data.length === 0

  const current = useQuery({
    queryKey: repoKey(org, project, 'item', repo.name, versionToStr(version), itemPath),
    enabled: !empty && heads.isSuccess,
    queryFn: () =>
      ado<GitItem>({
        org,
        path: repoPath(project, repo.name) + '/items',
        query: { path: itemPath, ...vq, includeContentMetadata: true }
      })
  })
  const rootChildren = useQuery({
    queryKey: repoKey(org, project, 'tree', repo.name, versionToStr(version), '/'),
    enabled: !empty && heads.isSuccess,
    queryFn: () => childrenOf(org, project, repo.name, version, '/')
  })
  const folderItems = useQuery({
    queryKey: repoKey(org, project, 'folder', repo.name, versionToStr(version), itemPath),
    enabled: !!current.data?.isFolder,
    queryFn: () => childrenOf(org, project, repo.name, version, itemPath)
  })

  const actions = useItemActions({
    org,
    project,
    repo,
    version,
    onOpen: (p) => openPath(p),
    onHistory: (p) => openPath(p, 'historico'),
    existing: (folder) => (normPath(folder) === normPath(itemPath) ? (folderItems.data?.map((c) => normPath(c.path)) ?? []) : [])
  })

  const portal = webUrl(org, seg(project) + '/_git/' + seg(repo.name) + '?path=' + encodeURIComponent(itemPath) + '&version=GB' + encodeURIComponent(version.name))
  const branchNames = (heads.data ?? []).map((r) => r.name.replace(/^refs\/heads\//, ''))
  const afterCommit = (branch: string) => {
    if (branch !== version.name) setVersion({ type: 'branch', name: branch })
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        title="Arquivos"
        subtitle={repo.name}
        breadcrumb={<Crumbs repo={repo.name} path={itemPath} onOpen={(p) => openPath(p)} />}
        actions={
          <>
            <RepoSwitcher screen="files" repo={repo} />
            <Button variant="ghost" size="sm" icon={<Hammer className="size-3.5" />} onClick={() => navigate(base.replace(/\/repos$/, '/pipelines'))}>
              Configurar build
            </Button>
            <Button variant="ghost" size="sm" icon={<AdoIcon name="Link" size={14} />} onClick={() => setCloneOpen(true)}>
              Clonar
            </Button>
            <Button variant="ghost" size="sm" icon={<GitFork className="size-3.5" />} onClick={() => setForkOpen(true)}>
              Fork
            </Button>
            <ExternalButton url={portal} />
          </>
        }
      >
        <div className="flex items-center gap-3 pb-2">
          <VersionSelect org={org} project={project} repo={repo.name} value={version} onChange={setVersion} />
          {!empty && (
            <>
              <Button size="sm" variant="ghost" icon={<AdoIcon name="DocumentSearch" size={14} />} onClick={() => setGotoOpen(true)} title="Atalho: t">
                Ir para arquivo
              </Button>
              <Button
                size="sm"
                variant="ghost"
                icon={<AdoIcon name="Copy" size={14} />}
                onClick={() => void copyText(itemPath).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) })}
              >
                {copied ? 'Copiado' : 'Copiar caminho'}
              </Button>
            </>
          )}
        </div>
      </PageHeader>
      {actions.error && (
        <div className="flex items-center gap-2 border-b border-border bg-surface px-4 py-1 text-[12px] text-fail-ink">
          {actions.error}
          <button className="underline" onClick={actions.clearError}>
            Fechar
          </button>
        </div>
      )}
      {heads.isLoading ? (
        <Loading label="Carregando repositório…" />
      ) : heads.isError ? (
        <ErrorBox error={heads.error} onRetry={() => heads.refetch()} />
      ) : empty ? (
        <EmptyRepo org={org} project={project} repo={repo} onClone={() => setCloneOpen(true)} onImport={() => setImportOpen(true)} onInitialized={() => void heads.refetch()} />
      ) : (
        <div className="flex min-h-0 flex-1">
          <aside className="scroll flex w-72 shrink-0 flex-col overflow-auto border-r border-border bg-surface">
            <QueryState query={rootChildren} label="raiz">
              {(items) => (
                <div className="flex flex-col py-1">
                  {items.length === 0 && <Empty title="Repositório vazio" />}
                  {items.map((it) => (
                    <TreeNode
                      key={it.path}
                      org={org}
                      project={project}
                      repo={repo.name}
                      version={version}
                      item={it}
                      depth={0}
                      selected={itemPath}
                      onOpen={(p) => openPath(p)}
                      menuFor={actions.menuFor}
                    />
                  ))}
                </div>
              )}
            </QueryState>
          </aside>
          <section className="flex min-w-0 flex-1 flex-col overflow-hidden">
            {current.isLoading ? (
              <Loading />
            ) : current.isError ? (
              <ErrorBox error={current.error} onRetry={() => current.refetch()} />
            ) : !current.data ? null : current.data.isFolder ? (
              <>
                <Tabs
                  className="px-4 pt-1"
                  value={tab === 'historico' ? 'historico' : 'conteudo'}
                  onChange={(t) => setTab(t)}
                  tabs={[
                    { key: 'conteudo', label: 'Conteúdo' },
                    { key: 'historico', label: 'Histórico' }
                  ]}
                />
                {tab === 'historico' ? (
                  <HistoryTab scope={{ org, project, repo: repo.name, version, path: itemPath }} />
                ) : (
                  <FolderPane
                    org={org}
                    project={project}
                    repo={repo}
                    version={version}
                    path={itemPath}
                    onOpen={(p) => openPath(p)}
                    menuFor={actions.menuFor}
                    folderMenu={actions.menuFor({ path: itemPath, isFolder: true })}
                    actions={{
                      newFile: () => actions.openNewFile(itemPath),
                      newFolder: () => actions.openNewFolder(itemPath),
                      upload: () => actions.openUpload(itemPath),
                      zip: () => void actions.zip(itemPath),
                      busy: actions.busy === 'zip'
                    }}
                  />
                )}
              </>
            ) : (
              <FilePane
                org={org}
                project={project}
                repo={repo}
                version={version}
                item={current.data}
                tab={tab}
                onTab={setTab}
                line={line}
                onLine={setLine}
                menuFor={actions.menuFor}
                compareBase={cmp}
                onCompare={(id) => openPath(itemPath, 'comparar', 'commit:' + id)}
                afterCommit={afterCommit}
              />
            )}
          </section>
        </div>
      )}
      {actions.dialogs}
      <CloneDialog repo={repo} open={cloneOpen} onClose={() => setCloneOpen(false)} />
      <ForkDialog
        open={forkOpen}
        onClose={() => setForkOpen(false)}
        org={org}
        repo={repo}
        branches={branchNames}
        onDone={(proj, name) => navigate('/' + org + '/' + seg(proj) + '/repos/files/' + seg(name))}
      />
      <ImportRepoDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        org={org}
        project={project}
        projectId={repo.project.id}
        existing={repo}
        onDone={() => void heads.refetch()}
      />
      <GoToFile open={gotoOpen} onClose={() => setGotoOpen(false)} org={org} project={project} repo={repo.name} version={version} onPick={(p) => openPath(p)} />
    </div>
  )
}

function Crumbs({ repo, path, onOpen }: { repo: string; path: string; onOpen: (p: string) => void }) {
  const parts = normPath(path).split('/').filter(Boolean)
  return (
    <nav className="flex flex-wrap items-center gap-1" aria-label="Caminho">
      <button className="hover:text-fg" onClick={() => onOpen('/')}>
        {repo}
      </button>
      {parts.map((p, i) => {
        const to = '/' + parts.slice(0, i + 1).join('/')
        return (
          <span key={to} className="flex items-center gap-1">
            <span aria-hidden>/</span>
            <button className={i === parts.length - 1 ? 'font-semibold text-fg' : 'hover:text-fg'} onClick={() => onOpen(to)}>
              {p}
            </button>
          </span>
        )
      })}
    </nav>
  )
}
