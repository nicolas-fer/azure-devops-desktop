// Revisores obrigatórios e opcionais, com busca de pessoas e grupos.
import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { Avatar, Button, Input, Spinner, cx } from '@/components/ui'
import { AdoIcon } from '@/components/AdoIcon'
import { useIdentitySearch, type IdentityHit } from './prCreateQueries'

export interface PickedReviewer {
  id: string
  name: string
  isRequired: boolean
  isGroup?: boolean
}

function useDebounced<T>(v: T, ms = 300) {
  const [d, setD] = useState(v)
  useEffect(() => {
    const t = setTimeout(() => setD(v), ms)
    return () => clearTimeout(t)
  }, [v, ms])
  return d
}

export function PeoplePicker({ org, project, value, onChange }: { org: string; project: string; value: PickedReviewer[]; onChange: (v: PickedReviewer[]) => void }) {
  const [text, setText] = useState('')
  const q = useIdentitySearch(org, project, useDebounced(text))
  const hits = (q.data ?? []).filter((h) => !value.some((v) => v.id === h.id)).slice(0, 8)
  const add = (h: IdentityHit, isRequired: boolean) => {
    onChange([...value, { id: h.id, name: h.providerDisplayName, isRequired, isGroup: h.isContainer }])
    setText('')
  }
  const groups: [string, boolean][] = [
    ['Revisores obrigatórios', true],
    ['Revisores opcionais', false]
  ]
  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <Input placeholder="Buscar pessoas e grupos…" aria-label="Buscar revisores" value={text} onChange={(e) => setText(e.target.value)} />
        {text.trim().length >= 2 && (
          <div className="absolute top-full z-30 mt-1 w-full rounded-md bg-surface p-1 shadow-callout">
            {q.isLoading && (
              <div className="flex items-center gap-2 px-2 py-1 text-[12px] text-muted">
                <Spinner /> Buscando…
              </div>
            )}
            {q.isError && <div className="px-2 py-1 text-[12px] text-fail-ink">Não foi possível buscar.</div>}
            {q.isSuccess && hits.length === 0 && <div className="px-2 py-1 text-[12px] text-muted">Ninguém encontrado</div>}
            {hits.map((h) => (
              <div key={h.id} className="flex items-center gap-2 rounded-sm px-2 py-1 hover:bg-fill">
                {h.isContainer ? <AdoIcon name="People" size={20} className="text-muted" /> : <Avatar name={h.providerDisplayName} size={20} />}
                <span className="min-w-0 flex-1 truncate text-sm">{h.providerDisplayName}</span>
                <Button size="sm" onClick={() => add(h, true)}>
                  Obrigatório
                </Button>
                <Button size="sm" onClick={() => add(h, false)}>
                  Opcional
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
      {groups.map(([title, req]) => {
        const list = value.filter((v) => v.isRequired === req)
        return (
          <div key={title}>
            <div className="mb-1 text-sm font-semibold">{title}</div>
            {list.length === 0 ? (
              <div className="text-[12px] text-muted">Nenhum</div>
            ) : (
              <ul className="flex flex-col gap-1">
                {list.map((r) => (
                  <li key={r.id} className={cx('flex items-center gap-2 rounded-sm border border-border px-2 py-1', req && 'bg-tint')}>
                    {r.isGroup ? <AdoIcon name="People" size={20} className="text-muted" /> : <Avatar name={r.name} size={20} />}
                    <span className="min-w-0 flex-1 truncate text-sm">{r.name}</span>
                    <button type="button" className="text-[12px] text-muted hover:text-fg" onClick={() => onChange(value.map((v) => (v.id === r.id ? { ...v, isRequired: !v.isRequired } : v)))}>
                      {req ? 'Tornar opcional' : 'Tornar obrigatório'}
                    </button>
                    <button type="button" aria-label={`Remover ${r.name}`} title="Remover" className="text-muted hover:text-fg" onClick={() => onChange(value.filter((v) => v.id !== r.id))}>
                      <X className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )
      })}
    </div>
  )
}
