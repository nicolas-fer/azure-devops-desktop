import { File, FileImage, Folder, FolderOpen } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
// Árvore de pastas do lado esquerdo, com menu "…" por item.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { cx } from '@/components/ui'
import { adoList } from '@/lib/api'
import { repoKey, repoPath, versionQuery, versionToStr, type GitItem, type Version } from '../repoApi'
import { DotsMenu, type MenuEntry } from './menu'
import { IMAGE_RE, baseName, normPath } from './util'

/** Filhos imediatos de uma pasta (sem a própria pasta): pastas primeiro, depois arquivos. */
export async function childrenOf(org: string, project: string, repo: string, version: Version, folder: string): Promise<GitItem[]> {
  const scope = normPath(folder)
  const items = await adoList<GitItem>({
    org,
    path: `${repoPath(project, repo)}/items`,
    query: { scopePath: scope, recursionLevel: 'OneLevel', ...versionQuery(version) }
  })
  return items
    .filter((i) => normPath(i.path) !== scope)
    .sort((a, b) => (a.isFolder === b.isFolder ? a.path.localeCompare(b.path, 'pt-BR') : a.isFolder ? -1 : 1))
}

export function TreeNode({
  org,
  project,
  repo,
  version,
  item,
  depth,
  selected,
  onOpen,
  menuFor
}: {
  org: string
  project: string
  repo: string
  version: Version
  item: GitItem
  depth: number
  selected: string
  onOpen: (p: string) => void
  menuFor: (item: GitItem) => MenuEntry[]
}) {
  const isSelected = normPath(selected) === normPath(item.path)
  const containsSelected = !!item.isFolder && normPath(selected).startsWith(normPath(item.path) + '/')
  const [open, setOpen] = useState(containsSelected)
  const children = useQuery({
    queryKey: repoKey(org, project, 'tree', repo, versionToStr(version), item.path),
    enabled: !!item.isFolder && open,
    queryFn: () => childrenOf(org, project, repo, version, item.path)
  })
  const Icon = item.isFolder ? (open ? FolderOpen : Folder) : IMAGE_RE.test(item.path) ? FileImage : File
  return (
    <div>
      <div
        className={cx('group flex h-7 cursor-pointer items-center gap-1 pr-1 text-sm hover:bg-row-hover', isSelected && 'bg-row-selected font-semibold')}
        style={{ paddingLeft: 8 + depth * 12 }}
        onClick={() => {
          if (item.isFolder) setOpen((o) => !o)
          onOpen(item.path)
        }}
        title={item.path}
      >
        {item.isFolder ? (
          open ? <AdoIcon name="ChevronDown" className="size-3.5 shrink-0 text-muted" /> : <AdoIcon name="ChevronRight" className="size-3.5 shrink-0 text-muted" />
        ) : (
          <span className="w-3.5 shrink-0" />
        )}
        <Icon className="size-3.5 shrink-0 text-muted" />
        <span className="flex-1 truncate">{baseName(item.path)}</span>
        <span className="opacity-0 focus-within:opacity-100 group-hover:opacity-100">
          <DotsMenu entries={menuFor(item)} title={'Ações de ' + baseName(item.path)} />
        </span>
      </div>
      {item.isFolder && open && (
        <div>
          {children.isLoading && (
            <div style={{ paddingLeft: 8 + (depth + 1) * 12 }} className="h-7 text-[12px] leading-7 text-muted">
              Carregando…
            </div>
          )}
          {children.isError && (
            <div style={{ paddingLeft: 8 + (depth + 1) * 12 }} className="text-[12px] text-fail-ink">
              Falha ao carregar pasta
            </div>
          )}
          {children.data?.map((c) => (
            <TreeNode key={c.path} org={org} project={project} repo={repo} version={version} item={c} depth={depth + 1} selected={selected} onOpen={onOpen} menuFor={menuFor} />
          ))}
        </div>
      )}
    </div>
  )
}
