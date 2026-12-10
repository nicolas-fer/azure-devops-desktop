import { File } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
// "Ir para arquivo" (atalho t): busca por nome em todos os arquivos da versão atual.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Input, Loading, Modal, cx } from '@/components/ui'
import { adoList } from '@/lib/api'
import { repoKey, repoPath, versionQuery, versionToStr, type GitItem, type Version } from '../repoApi'

/** true quando a tecla "t" não deve abrir o diálogo (digitando em campo, editor ou com modificador). */
export function isTypingTarget(t: EventTarget | null) {
  const el = t as HTMLElement | null
  if (!el) return false
  return !!el.closest('input, textarea, select, [contenteditable="true"], .monaco-editor')
}

export function GoToFile({ open, onClose, org, project, repo, version, onPick }: { open: boolean; onClose: () => void; org: string; project: string; repo: string; version: Version; onPick: (path: string) => void }) {
  const [term, setTerm] = useState('')
  const [sel, setSel] = useState(0)
  const listRef = useRef<HTMLUListElement>(null)
  const all = useQuery({
    queryKey: repoKey(org, project, 'allfiles', repo, versionToStr(version)),
    enabled: open,
    staleTime: 60_000,
    queryFn: async () => {
      const items = await adoList<GitItem>({ org, path: `${repoPath(project, repo)}/items`, query: { scopePath: '/', recursionLevel: 'Full', ...versionQuery(version) } })
      return items.filter((i) => !i.isFolder).map((i) => i.path)
    }
  })
  useEffect(() => {
    if (open) {
      setTerm('')
      setSel(0)
    }
  }, [open])
  const results = useMemo(() => {
    const toks = term.toLowerCase().split(/\s+/).filter(Boolean)
    const base = all.data ?? []
    const hit = toks.length === 0 ? base : base.filter((p) => toks.every((t) => p.toLowerCase().includes(t)))
    return hit.slice(0, 100)
  }, [all.data, term])
  useEffect(() => setSel(0), [term])
  useEffect(() => {
    listRef.current?.children[sel]?.scrollIntoView({ block: 'nearest' })
  }, [sel])

  return (
    <Modal open={open} onClose={onClose} title="Ir para arquivo" width={560}>
      <div
        className="flex flex-col gap-2"
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setSel((s) => Math.min(results.length - 1, s + 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setSel((s) => Math.max(0, s - 1))
          } else if (e.key === 'Enter' && results[sel]) {
            onPick(results[sel]!)
            onClose()
          }
        }}
      >
        <div className="relative">
          <AdoIcon name="Search" className="pointer-events-none absolute left-2 top-2 size-3.5 text-muted" />
          <Input autoFocus className="pl-7" placeholder="Buscar arquivo por nome" value={term} onChange={(e) => setTerm(e.target.value)} />
        </div>
        {all.isLoading && <Loading label="Listando arquivos…" />}
        {all.isError && <div className="text-[12px] text-fail-ink">Falha ao listar arquivos.</div>}
        {all.data && results.length === 0 && <div className="py-4 text-center text-[12px] text-muted">Nenhum arquivo encontrado.</div>}
        <ul ref={listRef} className="scroll max-h-80 overflow-auto">
          {results.map((p, i) => (
            <li key={p}>
              <button
                type="button"
                className={cx('flex h-8 w-full items-center gap-2 px-2 text-left text-sm hover:bg-row-hover', i === sel && 'bg-row-selected')}
                onMouseEnter={() => setSel(i)}
                onClick={() => {
                  onPick(p)
                  onClose()
                }}
              >
                <File className="size-3.5 shrink-0 text-muted" />
                <span className="truncate">{p}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="text-[12px] text-muted">↑ ↓ para navegar · Enter para abrir · atalho: t</div>
      </div>
    </Modal>
  )
}
