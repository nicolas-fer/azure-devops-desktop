import { useState } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
import { Button, Modal, Select } from '@/components/ui'
import type { FieldInfo, SortSpec } from './model'

export function ColumnOptions({ open, onClose, columns, sort, fieldList, onApply }: { open: boolean; onClose: () => void; columns: string[]; sort: SortSpec[]; fieldList: FieldInfo[]; onApply: (cols: string[], sort: SortSpec[]) => void }) {
  const [cols, setCols] = useState(columns)
  const [srt, setSrt] = useState(sort)
  const [add, setAdd] = useState('')
  const [wasOpen, setWasOpen] = useState(false)
  if (open && !wasOpen) {
    setWasOpen(true)
    setCols(columns)
    setSrt(sort)
  }
  if (!open && wasOpen) setWasOpen(false)
  const nameOf = (r: string) => fieldList.find((f) => f.referenceName === r)?.name ?? r
  const move = (i: number, d: -1 | 1) => {
    const j = i + d
    if (j < 0 || j >= cols.length) return
    const n = [...cols]
    ;[n[i], n[j]] = [n[j], n[i]]
    setCols(n)
  }
  const avail = fieldList.filter((f) => !cols.includes(f.referenceName))
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Opções de coluna"
      width={560}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" disabled={!cols.length} onClick={() => (onApply(cols, srt.filter((s) => s.field)), onClose())}>
            Aplicar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <section>
          <div className="text-sm font-semibold pb-1">Colunas</div>
          <ul className="max-h-60 overflow-auto border border-border">
            {cols.map((c, i) => (
              <li key={c} className="flex items-center gap-2 border-b border-border px-2 py-1 text-sm last:border-b-0">
                <span className="flex-1 truncate">{nameOf(c)}</span>
                <button type="button" title="Subir" className="text-muted hover:text-fg disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)}>
                  <ArrowUp className="size-3.5" />
                </button>
                <button type="button" title="Descer" className="text-muted hover:text-fg disabled:opacity-30" disabled={i === cols.length - 1} onClick={() => move(i, 1)}>
                  <ArrowDown className="size-3.5" />
                </button>
                <button type="button" title="Remover coluna" className="text-muted hover:text-fail-ink" disabled={c === 'System.Id' && false} onClick={() => setCols(cols.filter((x) => x !== c))}>
                  <AdoIcon name="Cancel" size={14} />
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex items-center gap-2">
            <Select aria-label="Adicionar coluna" value={add} onChange={(e) => setAdd(e.target.value)}>
              <option value="">Adicionar coluna…</option>
              {avail.map((f) => (
                <option key={f.referenceName} value={f.referenceName}>
                  {f.name}
                </option>
              ))}
            </Select>
            <Button size="sm" icon={<AdoIcon name="CalculatorAddition" size={14} />} disabled={!add} onClick={() => (setCols([...cols, add]), setAdd(''))}>
              Adicionar
            </Button>
          </div>
        </section>
        <section>
          <div className="text-sm font-semibold pb-1">Ordenação</div>
          {srt.map((s, i) => (
            <div key={i} className="mb-1 flex items-center gap-2">
              <Select aria-label="Campo de ordenação" value={s.field} onChange={(e) => setSrt(srt.map((x, k) => (k === i ? { ...x, field: e.target.value } : x)))}>
                {!fieldList.some((f) => f.referenceName === s.field) && <option value={s.field}>{s.field}</option>}
                {fieldList.map((f) => (
                  <option key={f.referenceName} value={f.referenceName}>
                    {f.name}
                  </option>
                ))}
              </Select>
              <Select aria-label="Direção" className="w-40" value={s.dir} onChange={(e) => setSrt(srt.map((x, k) => (k === i ? { ...x, dir: e.target.value as 'asc' | 'desc' } : x)))}>
                <option value="asc">Crescente</option>
                <option value="desc">Decrescente</option>
              </Select>
              <button type="button" title="Remover ordenação" className="text-muted hover:text-fail-ink" onClick={() => setSrt(srt.filter((_, k) => k !== i))}>
                <AdoIcon name="Cancel" size={14} />
              </button>
            </div>
          ))}
          <Button size="sm" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={() => setSrt([...srt, { field: 'System.Id', dir: 'asc' }])}>
            Adicionar ordenação
          </Button>
        </section>
      </div>
    </Modal>
  )
}
