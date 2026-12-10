// Work items para vincular à PR: busca por ID ou título.
import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { Input, Spinner } from '@/components/ui'
import { useWorkItemSearch } from './prCreateQueries'

export interface PickedWorkItem {
  id: string
  title: string
  type?: string
}

export function WorkItemPicker({ org, project, value, onChange }: { org: string; project: string; value: PickedWorkItem[]; onChange: (v: PickedWorkItem[]) => void }) {
  const [text, setText] = useState('')
  const [debounced, setDebounced] = useState('')
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(text), 300)
    return () => clearTimeout(t)
  }, [text])
  const q = useWorkItemSearch(org, project, debounced)
  const hits = (q.data ?? []).filter((w) => !value.some((v) => v.id === String(w.id)))
  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <Input
          placeholder="Buscar work item por ID ou título…"
          aria-label="Buscar work items"
          value={text}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onChange={(e) => setText(e.target.value)}
        />
        {open && (
          <div className="absolute top-full z-30 mt-1 max-h-72 w-full overflow-auto rounded-sm border border-border bg-surface p-1 shadow-md">
            {q.isFetching && (
              <div className="flex items-center gap-2 px-2 py-1 text-[12px] text-muted">
                <Spinner /> Buscando…
              </div>
            )}
            {q.isError && <div className="px-2 py-1 text-[12px] text-fail-ink">Não foi possível buscar work items.</div>}
            {q.isSuccess && hits.length === 0 && <div className="px-2 py-1 text-[12px] text-muted">Nenhum work item encontrado</div>}
            {hits.map((w) => (
              <button
                key={w.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault()
                  onChange([...value, { id: String(w.id), title: String(w.fields['System.Title'] ?? ''), type: String(w.fields['System.WorkItemType'] ?? '') }])
                  setText('')
                }}
                className="flex w-full items-center gap-2 rounded-sm px-2 py-1 text-left hover:bg-surface-2"
              >
                <span className="narrow w-14 shrink-0 font-bold text-muted">#{w.id}</span>
                <span className="min-w-0 flex-1 truncate text-sm">{String(w.fields['System.Title'] ?? '')}</span>
                <span className="shrink-0 text-[12px] text-muted">{String(w.fields['System.State'] ?? '')}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {value.length > 0 && (
        <ul className="flex flex-col gap-1">
          {value.map((w) => (
            <li key={w.id} className="flex items-center gap-2 rounded-sm border border-border px-2 py-1">
              <span className="narrow font-bold text-muted">#{w.id}</span>
              <span className="min-w-0 flex-1 truncate text-sm">{w.title}</span>
              <button type="button" aria-label={`Remover #${w.id}`} title="Remover" className="text-muted hover:text-fg" onClick={() => onChange(value.filter((v) => v.id !== w.id))}>
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
