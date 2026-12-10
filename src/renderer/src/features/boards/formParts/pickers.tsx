// Seletores do cabeçalho: Tags (com autocompletar) e árvores de Área/Iteração.
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown, ChevronRight, Plus, X } from 'lucide-react'
import { adoList, seg } from '@/lib/api'
import { Input, cx } from '@/components/ui'
import type { NodeOption } from '../lib'
import { DropMenuShell } from './popover'

export const parseTags = (v: unknown) =>
  String(v ?? '')
    .split(';')
    .map((t) => t.trim())
    .filter(Boolean)

export function useProjectTags(org: string, project: string) {
  return useQuery({
    queryKey: [org, project, 'wi-tags'],
    enabled: !!org && !!project,
    staleTime: 60_000,
    queryFn: async () => (await adoList<{ name: string }>({ org, path: seg(project) + '/_apis/wit/tags', apiVersion: '7.1-preview.1' })).map((t) => t.name)
  })
}

/** Tags: chips removíveis e campo para adicionar, com sugestões das tags do projeto. */
export function TagsEditor({ org, project, value, onChange, readOnly }: { org: string; project: string; value: string; onChange: (v: string) => void; readOnly?: boolean }) {
  const [text, setText] = useState('')
  const [focus, setFocus] = useState(false)
  const all = useProjectTags(org, project)
  const tags = parseTags(value)
  const add = (raw: string) => {
    const t = raw.trim().replace(/;/g, '')
    if (!t) return
    if (!tags.some((x) => x.toLowerCase() === t.toLowerCase())) onChange([...tags, t].join('; '))
    setText('')
  }
  const sugg = useMemo(() => {
    const low = text.trim().toLowerCase()
    return (all.data ?? []).filter((n) => !tags.some((x) => x.toLowerCase() === n.toLowerCase()) && (!low || n.toLowerCase().includes(low))).slice(0, 8)
  }, [all.data, text, value]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="relative flex min-w-0 flex-wrap items-center gap-1">
      <span className="colhead mr-1">Tags</span>
      {tags.map((t) => (
        <span key={t} className="inline-flex items-center gap-1 rounded-sm border border-border bg-surface px-1.5 text-[11px]">
          {t}
          {!readOnly && (
            <button type="button" aria-label={'Remover tag ' + t} onClick={() => onChange(tags.filter((x) => x !== t).join('; '))} className="text-muted hover:text-fg">
              <X className="size-3" />
            </button>
          )}
        </span>
      ))}
      {!readOnly && (
        <div className="relative">
          <div className="flex items-center gap-1">
            <Plus className="size-3.5 text-muted" />
            <input
              value={text}
              placeholder="Adicionar tag"
              aria-label="Adicionar tag"
              onFocus={() => setFocus(true)}
              onBlur={() => setTimeout(() => setFocus(false), 150)}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ';' || e.key === ',') {
                  e.preventDefault()
                  add(text)
                } else if (e.key === 'Backspace' && !text && tags.length) onChange(tags.slice(0, -1).join('; '))
              }}
              className="h-6 w-32 border-0 bg-transparent text-[12px] outline-none placeholder:text-muted"
            />
          </div>
          {focus && sugg.length > 0 && (
            <div className="absolute top-full left-0 z-40 mt-1 flex max-h-48 w-48 flex-col overflow-auto rounded-sm border border-border bg-surface shadow-[0_8px_24px_rgba(0,0,0,0.18)]">
              {sugg.map((s) => (
                <button key={s} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => add(s)} className="px-2 py-1 text-left text-[12.5px] hover:bg-surface-2">
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** Seletor em árvore (Área/Iteração): busca, expandir e recolher. */
export function TreePicker({ nodes, value, onChange, readOnly, invalid, label }: { nodes?: NodeOption[]; value: string; onChange: (v: string) => void; readOnly?: boolean; invalid?: boolean; label: string }) {
  const [text, setText] = useState('')
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const list = nodes ?? []
  const visible = useMemo(() => {
    const low = text.trim().toLowerCase()
    if (low) return list.filter((n) => n.path.toLowerCase().includes(low))
    const out: NodeOption[] = []
    let hideBelow = Infinity
    for (const n of list) {
      if (n.depth > hideBelow) continue
      hideBelow = Infinity
      out.push(n)
      if (collapsed.has(n.path)) hideBelow = n.depth
    }
    return out
  }, [list, text, collapsed])
  const hasChildren = (i: number) => (list[i + 1]?.depth ?? 0) > (list[i]?.depth ?? 0)
  const toggle = (p: string) =>
    setCollapsed((s) => {
      const n = new Set(s)
      if (n.has(p)) n.delete(p)
      else n.add(p)
      return n
    })
  return (
    <DropMenuShell disabled={readOnly} invalid={invalid} trigger={value || <span className="text-muted">Selecione</span>} onOpenChange={(o) => !o && setText('')}>
      {(close) => (
        <div className="flex w-80 flex-col gap-1 p-2" role="tree" aria-label={label}>
          <Input autoFocus value={text} placeholder="Buscar…" aria-label={'Buscar em ' + label} onChange={(e) => setText(e.target.value)} />
          <div className="flex max-h-64 flex-col overflow-auto">
            {visible.length === 0 && <div className="px-2 py-1 text-[12px] text-muted">Nada encontrado</div>}
            {visible.map((n) => {
              const idx = list.indexOf(n)
              return (
                <div key={n.path} role="treeitem" aria-selected={n.path === value} className={cx('flex items-center hover:bg-surface-2', n.path === value && 'bg-surface-2 font-semibold')} style={{ paddingLeft: text ? 4 : 4 + n.depth * 14 }}>
                  {!text && hasChildren(idx) ? (
                    <button type="button" aria-label={collapsed.has(n.path) ? 'Expandir' : 'Recolher'} onClick={() => toggle(n.path)} className="p-0.5 text-muted">
                      {collapsed.has(n.path) ? <ChevronRight className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                    </button>
                  ) : (
                    <span className="w-5" />
                  )}
                  <button
                    type="button"
                    className="min-w-0 flex-1 truncate py-1 text-left text-[12.5px]"
                    title={n.path}
                    onClick={() => {
                      onChange(n.path)
                      close()
                    }}
                  >
                    {text ? n.path : n.label}
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </DropMenuShell>
  )
}
