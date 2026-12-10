// Lixeira de work items (_apis/wit/recyclebin): restaurar e excluir permanentemente.
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ado, seg } from '@/lib/api'
import { Button, ErrorBox, Empty, Loading, Modal, TimeAgo, IdCell } from '@/components/ui'
import { typeIcon, wiKey } from '../lib'
import { runBulk } from './ActionModals'

interface Deleted {
  id: number
  name?: string
  type?: string
  deletedBy?: string
  deletedDate?: string
}

export function RecycleBinModal({ org, project, open, onClose }: { org: string; project: string; open: boolean; onClose: () => void }) {
  const qc = useQueryClient()
  const key = [...wiKey(org, project), 'recyclebin']
  const list = useQuery({
    queryKey: key,
    enabled: open,
    queryFn: async () => {
      const r = await ado<Deleted[] | { value?: Deleted[] }>({ org, path: `${seg(project)}/_apis/wit/recyclebin` })
      return Array.isArray(r) ? r : (r?.value ?? [])
    }
  })
  const [sel, setSel] = useState<Set<number>>(new Set())
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const rows = list.data ?? []
  const ids = rows.filter((r) => sel.has(r.id)).map((r) => r.id)

  const run = async (fn: (id: number) => Promise<unknown>, ok: string) => {
    setBusy(true)
    setMsg('')
    const r = await runBulk(ids, fn)
    await qc.invalidateQueries({ queryKey: wiKey(org, project) })
    setBusy(false)
    setConfirm(false)
    setSel(new Set())
    setMsg(r.errors.length ? r.errors.join(' · ') : `${r.ok} item(ns) ${ok}.`)
  }

  const toggle = (id: number) =>
    setSel((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const allOn = rows.length > 0 && rows.every((r) => sel.has(r.id))

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Lixeira"
      width={720}
      footer={
        <>
          {msg && <span className="mr-auto self-center text-[12px] text-muted">{msg}</span>}
          {confirm ? (
            <>
              <span className="self-center text-[12px] text-fail-ink">Isto não pode ser desfeito. Excluir {ids.length} item(ns) para sempre?</span>
              <Button onClick={() => setConfirm(false)}>Voltar</Button>
              <Button variant="danger" loading={busy} onClick={() => run((id) => ado({ org, path: `${seg(project)}/_apis/wit/recyclebin/${id}`, method: 'DELETE' }), 'excluído(s) permanentemente')}>
                Excluir permanentemente
              </Button>
            </>
          ) : (
            <>
              <Button onClick={onClose}>Fechar</Button>
              <Button variant="danger" disabled={!ids.length || busy} onClick={() => setConfirm(true)}>
                Excluir permanentemente
              </Button>
              <Button
                variant="primary"
                disabled={!ids.length}
                loading={busy}
                onClick={() => run((id) => ado({ org, path: `${seg(project)}/_apis/wit/recyclebin/${id}`, method: 'PATCH', body: { IsDeleted: false } }), 'restaurado(s)')}
              >
                Restaurar
              </Button>
            </>
          )}
        </>
      }
    >
      {list.isLoading && <Loading />}
      {list.isError && <ErrorBox error={list.error} onRetry={() => list.refetch()} />}
      {list.isSuccess && rows.length === 0 && <Empty title="A Lixeira está vazia" />}
      {rows.length > 0 && (
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b-2 border-rule-strong">
              <th className="h-8 w-8 px-2 text-left">
                <input type="checkbox" className="size-3.5 accent-accent" aria-label="Selecionar todos" checked={allOn} onChange={() => setSel(allOn ? new Set() : new Set(rows.map((r) => r.id)))} />
              </th>
              <th className="colhead h-8 px-2 text-right uppercase">ID</th>
              <th className="colhead h-8 px-2 text-left uppercase">Título</th>
              <th className="colhead h-8 px-2 text-left uppercase">Excluído por</th>
              <th className="colhead h-8 px-2 text-left uppercase">Quando</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const ico = typeIcon(r.type)
              const Icon = ico.icon
              return (
                <tr key={r.id} className="h-8 cursor-pointer border-b border-border hover:bg-surface-2" onClick={() => toggle(r.id)}>
                  <td className="px-2">
                    <input type="checkbox" className="size-3.5 accent-accent" aria-label={`Selecionar #${r.id}`} checked={sel.has(r.id)} onChange={() => toggle(r.id)} onClick={(e) => e.stopPropagation()} />
                  </td>
                  <td className="px-2 text-right">
                    <IdCell>#{r.id}</IdCell>
                  </td>
                  <td className="px-2">
                    <span className="flex min-w-0 items-center gap-2">
                      <Icon className="size-3.5 shrink-0" style={{ color: ico.color }} />
                      <span className="truncate">{r.name}</span>
                    </span>
                  </td>
                  <td className="px-2 text-[12px] text-muted">{(r.deletedBy ?? '').replace(/\s*<.*>$/, '')}</td>
                  <td className="px-2 text-[12px] text-muted">
                    <TimeAgo date={r.deletedDate} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </Modal>
  )
}
