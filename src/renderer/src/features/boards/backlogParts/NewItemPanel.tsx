// Painel "Novo work item": tipo, título e onde adicionar (topo, fim ou na seleção) — ou filho de um item.
import { useEffect, useState } from 'react'
import { Button, Field, Input, SidePanel } from '@/components/ui'
import { typeIcon, type WorkItem } from '../lib'

export type Where = 'top' | 'end' | 'selection' | 'child'

export function NewItemPanel({
  open,
  types,
  parent,
  hasSelection,
  busy,
  error,
  onClose,
  onCreate
}: {
  open: boolean
  types: string[]
  parent: WorkItem | null
  hasSelection: boolean
  busy: boolean
  error: string | null
  onClose: () => void
  onCreate: (type: string, title: string, where: Where) => void
}) {
  const [type, setType] = useState('')
  const [title, setTitle] = useState('')
  useEffect(() => {
    if (open) setType('')
  }, [open, parent?.id])
  const chosen = type && types.includes(type) ? type : (types[0] ?? '')
  const ok = !!title.trim() && !!chosen && !busy
  const submit = (where: Where) => {
    if (!ok) return
    onCreate(chosen, title.trim(), where)
    setTitle('')
  }
  return (
    <SidePanel open={open} onClose={onClose} title={parent ? 'Adicionar filho' : 'Novo work item'} width={420}>
      <form
        className="flex flex-col gap-4 p-4"
        onSubmit={(e) => {
          e.preventDefault()
          submit(parent ? 'child' : 'top')
        }}
      >
        {parent && (
          <div className="text-[12px] text-muted">
            Filho de <span className="narrow font-semibold">#{parent.id}</span> {parent.fields['System.Title']}
          </div>
        )}
        <Field label="Tipo">
          <div className="grid grid-cols-2 gap-1.5">
            {types.map((t) => {
              const ico = typeIcon(t)
              const Icon = ico.icon
              const on = chosen === t
              return (
                <button
                  key={t}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setType(t)}
                  className={`flex h-8 items-center gap-2 rounded-sm border px-2 text-left text-sm ${on ? 'border-rule-strong bg-surface-2 font-semibold' : 'border-border bg-surface hover:bg-surface-2'}`}
                >
                  <Icon className="size-3.5 shrink-0" style={{ color: ico.color }} />
                  <span className="truncate">{t}</span>
                </button>
              )
            })}
          </div>
        </Field>
        <Field label="Título">
          <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Digite o título" />
        </Field>
        {error && <div className="text-[12px] text-fail-ink">{error}</div>}
        <div className="flex flex-wrap gap-2">
          {parent ? (
            <Button variant="primary" disabled={!ok} loading={busy} onClick={() => submit('child')}>
              Adicionar
            </Button>
          ) : (
            <>
              <Button variant="primary" disabled={!ok} loading={busy} onClick={() => submit('top')}>
                Adicionar ao topo
              </Button>
              <Button disabled={!ok} onClick={() => submit('end')}>
                Adicionar ao fim
              </Button>
              <Button disabled={!ok || !hasSelection} title={hasSelection ? undefined : 'Selecione um item no backlog'} onClick={() => submit('selection')}>
                Adicionar na seleção
              </Button>
            </>
          )}
        </div>
      </form>
    </SidePanel>
  )
}
