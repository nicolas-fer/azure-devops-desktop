import { File as FileIcon, FileMinus, FilePen, FilePlus } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
// Árvore dos arquivos alterados de um commit, com filtro por texto e pastas recolhíveis.
import { useMemo, useState } from 'react'
import { Input, cx } from '@/components/ui'
import { changePath, type GitChange } from '../repoApi'

interface Node {
  name: string
  path: string
  folders: Map<string, Node>
  files: GitChange[]
}

function build(changes: GitChange[]): Node {
  const root: Node = { name: '', path: '', folders: new Map(), files: [] }
  for (const c of changes) {
    const parts = changePath(c).split('/').filter(Boolean)
    let cur = root
    parts.slice(0, -1).forEach((p, i) => {
      const path = '/' + parts.slice(0, i + 1).join('/')
      if (!cur.folders.has(p)) cur.folders.set(p, { name: p, path, folders: new Map(), files: [] })
      cur = cur.folders.get(p)!
    })
    cur.files.push(c)
  }
  return root
}

export function ChangeIcon({ type }: { type: string }) {
  if (type.includes('add')) return <FilePlus className="size-3.5 shrink-0 text-done-ink" />
  if (type.includes('delete')) return <FileMinus className="size-3.5 shrink-0 text-fail-ink" />
  if (type.includes('edit')) return <FilePen className="size-3.5 shrink-0 text-progress-ink" />
  return <FileIcon className="size-3.5 shrink-0 text-muted" />
}

export function ChangesTree({ changes, selected, onSelect }: { changes: GitChange[]; selected?: string | null; onSelect: (c: GitChange) => void }) {
  const [filter, setFilter] = useState('')
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const f = filter.trim().toLowerCase()
  const shown = useMemo(() => (f ? changes.filter((c) => changePath(c).toLowerCase().includes(f)) : changes), [changes, f])
  const root = useMemo(() => build(shown), [shown])
  const toggle = (p: string) =>
    setCollapsed((s) => {
      const n = new Set(s)
      if (n.has(p)) n.delete(p)
      else n.add(p)
      return n
    })

  const renderNode = (n: Node, depth: number) => (
    <>
      {[...n.folders.values()]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((d) => {
          const closed = !f && collapsed.has(d.path)
          return (
            <li key={d.path}>
              <button
                type="button"
                onClick={() => toggle(d.path)}
                style={{ paddingLeft: 8 + depth * 14 }}
                className="flex h-7 w-full items-center gap-1.5 pr-3 text-left hover:bg-row-hover"
              >
                {closed ? <AdoIcon name="ChevronRight" className="size-3.5 text-muted" /> : <AdoIcon name="ChevronDown" className="size-3.5 text-muted" />}
                <AdoIcon name="Folder" className="size-3.5 text-muted" />
                <span className="truncate font-mono text-[12px]">{d.name}</span>
              </button>
              {!closed && <ul>{renderNode(d, depth + 1)}</ul>}
            </li>
          )
        })}
      {[...n.files]
        .sort((a, b) => changePath(a).localeCompare(changePath(b)))
        .map((c) => (
          <li key={changePath(c)}>
            <button
              type="button"
              onClick={() => onSelect(c)}
              style={{ paddingLeft: 8 + depth * 14 + 18 }}
              className={cx('flex h-7 w-full items-center gap-1.5 pr-3 text-left hover:bg-row-hover', selected === changePath(c) && 'bg-row-selected')}
            >
              <ChangeIcon type={c.changeType} />
              <span className="flex-1 truncate font-mono text-[12px]">{changePath(c).split('/').pop()}</span>
              <span className="text-[12px] text-muted">{c.changeType}</span>
            </button>
          </li>
        ))}
    </>
  )

  return (
    <div>
      <div className="border-b border-border p-2">
        <Input className="h-7" placeholder="Filtrar arquivos" value={filter} onChange={(e) => setFilter(e.target.value)} />
      </div>
      {shown.length === 0 ? <div className="px-3 py-2 text-[12px] text-muted">Nenhum arquivo corresponde ao filtro.</div> : <ul>{renderNode(root, 0)}</ul>}
    </div>
  )
}
