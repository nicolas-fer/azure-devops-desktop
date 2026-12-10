import { File, FilePlus, FileArchive, FolderPlus, Upload } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
// Conteúdo de uma pasta: colunas Nome / Última alteração / Commits, README renderizado e menu "…" por linha.
import { useQuery } from '@tanstack/react-query'
import { Avatar, Button, Empty, ErrorBox, Loading, Markdown, cx, formatDate, useResizableColumns } from '@/components/ui'
import { ado } from '@/lib/api'
import { repoKey, repoPath, shortHash, versionQuery, versionToStr, type GitItem, type GitRepo, type Version } from '../repoApi'
import { lastCommitOf } from './gitApi'
import { DotsMenu, type MenuEntry } from './menu'
import { childrenOf } from './Tree'
import { baseName, formatBytes, normPath } from './util'

/** Último commit de um item (carregado por linha, para a lista aparecer sem esperar). */
function useLastCommit({ org, project, repo, version, path, enabled }: { org: string; project: string; repo: string; version: Version; path: string; enabled: boolean }) {
  const q = useQuery({
    queryKey: repoKey(org, project, 'lastCommit', repo, versionToStr(version), path),
    enabled,
    staleTime: 60_000,
    queryFn: () => lastCommitOf(org, project, repo, version, path)
  })
  return q
}

function CommitCells({ org, project, repo, version, path, enabled }: { org: string; project: string; repo: string; version: Version; path: string; enabled: boolean }) {
  const q = useLastCommit({ org, project, repo, version, path, enabled })
  const c = q.data
  return (
    <>
      <td className="px-2 text-[12px] whitespace-nowrap text-muted">{c ? formatDate(c.committer?.date ?? c.author.date) : q.isLoading ? '…' : ''}</td>
      <td className="px-2">
        {c ? (
          <span className="flex items-center gap-2 overflow-hidden">
            <span className="truncate" title={c.comment}>
              {c.comment.split('\n')[0]}
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 text-[12px] text-muted">
              <Avatar name={c.author.name} size={16} />
              {c.author.name} · {shortHash(c.commitId)}
            </span>
          </span>
        ) : q.isError ? (
          <span className="text-[12px] text-muted">—</span>
        ) : null}
      </td>
    </>
  )
}

const LAST_LIMIT = 100

export function FolderPane({
  org,
  project,
  repo,
  version,
  path,
  onOpen,
  menuFor,
  folderMenu,
  actions
}: {
  org: string
  project: string
  repo: GitRepo
  version: Version
  path: string
  onOpen: (p: string) => void
  menuFor: (item: GitItem) => MenuEntry[]
  folderMenu: MenuEntry[]
  actions: { newFile: () => void; newFolder: () => void; upload: () => void; zip: () => void; busy: boolean }
}) {
  const children = useQuery({
    queryKey: repoKey(org, project, 'folder', repo.name, versionToStr(version), path),
    queryFn: () => childrenOf(org, project, repo.name, version, path)
  })
  const readme = useQuery({
    queryKey: repoKey(org, project, 'readme', repo.name, versionToStr(version), path),
    queryFn: async () => {
      for (const name of ['README.md', 'readme.md']) {
        const p = normPath(path) === '/' ? '/' + name : normPath(path) + '/' + name
        try {
          const d = await ado<{ content?: string }>({
            org,
            path: `${repoPath(project, repo.name)}/items`,
            query: { path: p, includeContent: true, ...versionQuery(version) }
          })
          if (typeof d.content === 'string') return d.content
        } catch {
          /* sem README neste nível */
        }
      }
      return null
    }
  })
  const rz = useResizableColumns('repos.files.folder', [{ key: 'name', width: 280 }, { key: 'date', width: 150 }, { key: 'commit' }, { key: 'size', width: 90 }, { key: 'menu', width: 40 }])

  return (
    <div className="scroll flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-4">
      <div className="flex items-center gap-2">
        <span className="text-base font-semibold flex-1">Conteúdo da pasta</span>
        <Button size="sm" icon={<FilePlus className="size-3.5" />} onClick={actions.newFile}>
          Novo arquivo
        </Button>
        <Button size="sm" icon={<FolderPlus className="size-3.5" />} onClick={actions.newFolder}>
          Nova pasta
        </Button>
        <Button size="sm" icon={<Upload className="size-3.5" />} onClick={actions.upload}>
          Upload
        </Button>
        <Button size="sm" variant="ghost" loading={actions.busy} icon={<FileArchive className="size-3.5" />} onClick={actions.zip}>
          Baixar como Zip
        </Button>
        <DotsMenu entries={folderMenu} title="Ações da pasta" />
      </div>
      {children.isLoading ? (
        <Loading label="Carregando pasta…" />
      ) : children.isError ? (
        <ErrorBox error={children.error} onRetry={() => children.refetch()} />
      ) : !children.data || children.data.length === 0 ? (
        <Empty title="Pasta vazia" />
      ) : (
        <table className={cx('w-full border-collapse text-sm', rz.custom && '[&_td]:overflow-hidden')} style={rz.tableStyle}>
          <thead className="sticky top-0 z-[1] bg-surface">
            <tr className="border-b border-grid-line">
              <th data-col="name" style={{ width: rz.width('name') }} className="colhead relative h-8 overflow-visible px-2 text-left">Nome{rz.handle('name')}</th>
              <th data-col="date" style={{ width: rz.width('date') }} className="colhead relative h-8 overflow-visible px-2 text-left">Última alteração{rz.handle('date')}</th>
              <th data-col="commit" style={{ width: rz.width('commit') }} className="colhead relative h-8 overflow-visible px-2 text-left">Commits{rz.handle('commit')}</th>
              <th data-col="size" style={{ width: rz.width('size') }} className="colhead relative h-8 overflow-visible px-2 text-right">Tamanho{rz.handle('size')}</th>
              <th data-col="menu" style={{ width: rz.width('menu') }} className="h-8 px-1" />
            </tr>
          </thead>
          <tbody>
            {children.data.map((it, i) => (
              <tr key={it.path} className="group h-8 cursor-pointer border-b border-grid-line hover:bg-row-hover" onClick={() => onOpen(it.path)}>
                <td className="px-2 py-1">
                  <span className="inline-flex items-center gap-2">
                    {it.isFolder ? <AdoIcon name="Folder" className="size-4 text-muted" /> : <File className="size-4 text-muted" />}
                    <span className="truncate">{baseName(it.path)}</span>
                  </span>
                </td>
                <CommitCells org={org} project={project} repo={repo.name} version={version} path={it.path} enabled={i < LAST_LIMIT} />
                <td className="narrow px-2 text-right text-[12px] text-muted">{it.isFolder ? '' : formatBytes(it.size)}</td>
                <td className="px-1 text-right">
                  <span className="opacity-0 focus-within:opacity-100 group-hover:opacity-100">
                    <DotsMenu entries={menuFor(it)} title={'Ações de ' + baseName(it.path)} />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div>
        {readme.isLoading && <Loading label="Carregando README…" />}
        {readme.isError && <ErrorBox error={readme.error} onRetry={() => readme.refetch()} />}
        {readme.data && (
          <div className="rounded-md bg-surface shadow-sm p-4">
            <div className="text-base font-semibold mb-2">README.md</div>
            <Markdown>{readme.data}</Markdown>
          </div>
        )}
      </div>
    </div>
  )
}
