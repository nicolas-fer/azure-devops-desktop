// Aprovações e checks: faixa de espera com "Revisar" e a lista dos checks do stage.
import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Hourglass } from 'lucide-react'
import { Button, ErrorBox, Field, Input, Modal, StateLabel, ZoneSquare } from '@/components/ui'
import { ado, seg } from '@/lib/api'
import { useScope } from '@/lib/context'
import { recordStateLabel, recordZone } from '../lib'
import type { PipelineApproval, TimelineRecord } from '../types'
import { recordDuration, type RunTree } from './util'
import { AdoIcon } from '@/components/AdoIcon'

function checkLabel(r: TimelineRecord) {
  const map: Record<string, string> = {
    'Checkpoint.Approval': 'Aprovação',
    'Checkpoint.Authorization': 'Autorização de recursos',
    'Checkpoint.TaskCheck': 'Check de tarefa',
    'Checkpoint.ExtendsCheck': 'Check de extensão',
    Checkpoint: 'Checks'
  }
  return map[r.type] ?? r.type.replace('Checkpoint.', '')
}

export function ReviewModal({
  open,
  approvals,
  onClose,
  onDone
}: {
  open: boolean
  approvals: PipelineApproval[]
  onClose: () => void
  onDone: () => void
}) {
  const scope = useScope()
  const [comment, setComment] = useState('')
  const decide = useMutation({
    mutationFn: (status: 'approved' | 'rejected') =>
      ado({
        org: scope.org,
        path: `${seg(scope.project)}/_apis/pipelines/approvals`,
        method: 'PATCH',
        body: approvals.map((a) => ({ approvalId: a.id, status, comment })),
        apiVersion: '7.1-preview.1'
      }),
    onSuccess: () => {
      setComment('')
      onClose()
      onDone()
    }
  })
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Revisar aprovações"
      width={520}
      footer={
        <>
          <Button onClick={onClose} disabled={decide.isPending}>
            Fechar
          </Button>
          <Button variant="danger" icon={<AdoIcon name="Cancel" size={14} />} loading={decide.isPending && decide.variables === 'rejected'} disabled={decide.isPending} onClick={() => decide.mutate('rejected')}>
            Rejeitar
          </Button>
          <Button variant="success" icon={<AdoIcon name="Completed" size={14} />} loading={decide.isPending && decide.variables === 'approved'} disabled={decide.isPending} onClick={() => decide.mutate('approved')}>
            Aprovar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-sm">
        <ul className="flex flex-col gap-2">
          {approvals.map((a) => (
            <li key={a.id} className="border-l-2 border-zone-progress pl-3">
              <div className="font-medium">{a.resource?.name ?? 'Aprovação de environment'}</div>
              <div className="text-[12px] text-muted">{a.instructions ?? `Aprovadores: ${a.steps?.map((s) => s.assignedApprover.displayName).join(', ') ?? '—'}`}</div>
            </li>
          ))}
        </ul>
        <Field label="Comentário (opcional)">
          <Input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Escreva um comentário" />
        </Field>
        {decide.isError && <ErrorBox className="mx-0" error={decide.error} />}
      </div>
    </Modal>
  )
}

/** Faixa de espera: stages aguardando aprovação/checks, com Revisar e a lista dos checks. */
export function WaitingStrip({ tree, approvals, onDone }: { tree: RunTree; approvals: PipelineApproval[]; onDone: () => void }) {
  const [review, setReview] = useState(false)
  const waiting = tree.stages.filter((s) => {
    const checks = tree.checksOf(s)
    return s.state !== 'completed' && checks.some((c) => c.state === 'inProgress' || c.state === 'pending') && checks.some((c) => c.state === 'inProgress')
  })
  if (waiting.length === 0 && approvals.length === 0) return null
  return (
    <div className="flex flex-col gap-2">
      {(waiting.length ? waiting : [null]).map((s) => {
        const checks = s ? tree.checksOf(s) : []
        return (
          <div key={s?.id ?? 'geral'} className="border-l-2 border-zone-progress bg-surface px-3 py-2">
            <div className="flex flex-wrap items-center gap-3">
              <Hourglass className="size-4 text-progress-ink" />
              <div className="min-w-0 flex-1">
                <div className="font-medium">{s ? `O stage ${s.name} está aguardando aprovações e checks` : 'Esta execução está aguardando aprovação'}</div>
                {approvals.length > 0 && <div className="text-[12px] text-muted">{approvals.length} aprovação(ões) pendente(s)</div>}
              </div>
              {approvals.length > 0 && (
                <Button variant="primary" size="sm" onClick={() => setReview(true)}>
                  Revisar
                </Button>
              )}
            </div>
            {checks.length > 0 && (
              <ul className="mt-2 flex flex-col gap-1 border-t border-border pt-2 text-sm">
                {checks.map((c) => (
                  <li key={c.id} className="flex items-center gap-2">
                    <ZoneSquare zone={recordZone(c)} />
                    <span className="min-w-0 flex-1 truncate">
                      {checkLabel(c)}
                      {c.name && c.name !== c.type && c.name !== 'Checkpoint' ? ` · ${c.name}` : ''}
                    </span>
                    <StateLabel zone={recordZone(c)}>{recordStateLabel(c)}</StateLabel>
                    <span className="narrow text-[12px] text-muted">{recordDuration(c)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )
      })}
      <ReviewModal open={review} approvals={approvals} onClose={() => setReview(false)} onDone={onDone} />
    </div>
  )
}
