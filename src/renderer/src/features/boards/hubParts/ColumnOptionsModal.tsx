// Opções de coluna: escolher e ordenar as colunas da aba (salvo por aba).
import { useState } from 'react'
import { AdoIcon } from '@/components/AdoIcon'
import { Button, IconButton, Modal } from '@/components/ui'
import { WI_COLUMNS, defaultColumns } from './columns'
import type { ViewKey } from './views'

export function ColumnOptionsModal({ view, value, onClose, onSave }: { view: ViewKey; value: string[]; onClose: () => void; onSave: (keys: string[]) => void }) {
  // Ordem completa: as escolhidas na ordem atual, depois as demais
  const [order, setOrder] = useState<string[]>(() => [...value, ...WI_COLUMNS.map((c) => c.key).filter((k) => !value.includes(k))])
  const [on, setOn] = useState<Set<string>>(new Set(value))

  const move = (i: number, d: -1 | 1) =>
    setOrder((o) => {
      const j = i + d
      if (j < 0 || j >= o.length) return o
      const n = [...o]
      const a = n[i]!
      n[i] = n[j]!
      n[j] = a
      return n
    })
  const toggle = (k: string) =>
    setOn((s) => {
      const n = new Set(s)
      if (n.has(k)) n.delete(k)
      else n.add(k)
      return n
    })

  return (
    <Modal
      open
      onClose={onClose}
      title="Opções de coluna"
      width={440}
      footer={
        <>
          <Button
            className="mr-auto"
            onClick={() => {
              const d = defaultColumns(view)
              setOn(new Set(d))
              setOrder([...d, ...WI_COLUMNS.map((c) => c.key).filter((k) => !d.includes(k))])
            }}
          >
            Restaurar padrão
          </Button>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={() => onSave(order.filter((k) => on.has(k)))}>
            Salvar
          </Button>
        </>
      }
    >
      <p className="mb-2 text-[12px] text-muted">As colunas valem só para esta aba. Use as setas para mudar a ordem.</p>
      <ul className="rounded-sm border border-border">
        {order.map((k, i) => {
          const c = WI_COLUMNS.find((x) => x.key === k)
          if (!c) return null
          return (
            <li key={k} className="flex h-9 items-center gap-2 border-b border-grid-line px-3 last:border-b-0">
              <label className="flex flex-1 cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" className="size-3.5 accent-accent" checked={on.has(k)} disabled={k === 'title'} onChange={() => toggle(k)} />
                {c.header}
              </label>
              <IconButton title="Mover para cima" disabled={i === 0} onClick={() => move(i, -1)}>
                <AdoIcon name="ArrowUp" size={16} />
              </IconButton>
              <IconButton title="Mover para baixo" disabled={i === order.length - 1} onClick={() => move(i, 1)}>
                <AdoIcon name="ArrowDown" size={16} />
              </IconButton>
            </li>
          )
        })}
      </ul>
    </Modal>
  )
}
