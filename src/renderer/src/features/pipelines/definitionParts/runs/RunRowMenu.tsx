// Menu "…" de cada execução: Reter ou Liberar, Ver retenções e Excluir.
import { useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { Button, Empty, ErrorBox, IconButton, Loading, Modal } from '@/components/ui'
import { ConfirmModal } from '../../common'
import type { Build } from '../../types'
import { deleteBuild, setBuildKeepForever } from './api'
import { useLeases, useInvalidatePipelines } from './hooks'
import { useDismiss, menuItemClass, menuPanelClass } from './menu'

export function RunRowMenu({ org, project, build }: { org: string; project: string; build: Build }) {
  const ref = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [dialog, setDialog] = useState<'leases' | 'delete' | null>(null)
  const close = () => setOpen(false)
  useDismiss(ref, open, close)
  const refresh = useInvalidatePipelines(org, project)
  const qc = useQueryClient()

  const keep = useMutation({
    mutationFn: () => setBuildKeepForever(org, project, build.id, !build.keepForever),
    onSuccess: () => {
      refresh()
      close()
    }
  })
  const del = useMutation({
    mutationFn: () => deleteBuild(org, project, build.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [org, project, 'pipelines'] })
      setDialog(null)
    }
  })
  const leases = useLeases(org, project, build.definition?.id ?? 0, build.id, dialog === 'leases')

  return (
    <div ref={ref} className="relative inline-block">
      <IconButton title="Mais ações da execução" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <AdoIcon name="More" className="size-4" />
      </IconButton>
      {open && (
        <div role="menu" className={menuPanelClass}>
          <button type="button" role="menuitem" className={menuItemClass} disabled={keep.isPending} onClick={() => keep.mutate()}>
            {build.keepForever ? 'Liberar retenção' : 'Reter'}
          </button>
          <button
            type="button"
            role="menuitem"
            className={menuItemClass}
            onClick={() => {
              close()
              setDialog('leases')
            }}
          >
            Ver retenções
          </button>
          <button
            type="button"
            role="menuitem"
            className={menuItemClass}
            onClick={() => {
              close()
              setDialog('delete')
            }}
          >
            Excluir
          </button>
        </div>
      )}

      {dialog === 'leases' && (
        <Modal
          open
          onClose={() => setDialog(null)}
          title={`Retenções da execução #${build.buildNumber}`}
          width={560}
          footer={<Button onClick={() => setDialog(null)}>Fechar</Button>}
        >
          {leases.isLoading && <Loading label="Carregando retenções…" />}
          {leases.isError && <ErrorBox error={leases.error} onRetry={() => leases.refetch()} />}
          {leases.data && leases.data.length === 0 && <Empty title="Nenhuma retenção para esta execução" />}
          {leases.data && leases.data.length > 0 && (
            <ul className="grid text-sm">
              {leases.data.map((l) => (
                <li key={l.leaseId} className="flex items-center justify-between gap-3 border-b border-border py-2">
                  <span className="truncate">{l.ownerId}</span>
                  <span className="shrink-0 text-[12px] text-muted">
                    {l.protectPipeline ? 'Protege o pipeline · ' : ''}até {new Date(l.validUntil).toLocaleDateString('pt-BR')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Modal>
      )}

      {dialog === 'delete' && (
        <ConfirmModal
          open
          title="Excluir execução"
          message={<>Excluir a execução <b>#{build.buildNumber}</b>? Esta ação não pode ser desfeita.</>}
          confirmLabel="Excluir"
          danger
          pending={del.isPending}
          error={del.error}
          onConfirm={() => del.mutate()}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  )
}
