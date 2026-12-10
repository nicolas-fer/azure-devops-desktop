// Diálogo Concluir / Definir auto-complete: tipo de merge limitado pelas políticas, concluir work items,
// excluir branch de origem, mensagem do merge e ignorar políticas com motivo.
import { useState } from 'react'
import { Button, Field, Modal, Select, Textarea, Input } from '@/components/ui'
import { ado } from '@/lib/api'
import { useMe } from '@/lib/context'
import { shortRef, useRepoMutation, type GitPullRequest } from '../repoApi'
import { MERGE_OPTIONS, concludeBlockReason, patchPrReq, usePrPolicies } from '../prData'
import { allowedMergeStrategies, errMsg } from './prApi'

const MERGE_LABELS: Record<string, string> = {
  noFastForward: 'Merge (sem fast-forward)',
  squash: 'Squash commit',
  rebase: 'Rebase e fast-forward',
  rebaseMerge: 'Merge semi-linear (rebase e merge)'
}

export function CompleteDialog({
  open,
  onClose,
  org,
  project,
  pr,
  mode
}: {
  open: boolean
  onClose: () => void
  org: string
  project: string
  pr: GitPullRequest
  mode: 'complete' | 'autocomplete'
}) {
  const me = useMe(org)
  const policies = usePrPolicies(org, project, pr)
  const allowed = allowedMergeStrategies(policies.data)
  const options = MERGE_OPTIONS.filter((o) => allowed.includes(o.value))
  const initial = pr.completionOptions?.mergeStrategy
  const [picked, setPicked] = useState<string | null>(null)
  // O valor efetivo sempre cai num tipo permitido pelas políticas
  const strategy = picked && allowed.includes(picked) ? picked : initial && allowed.includes(initial) ? initial : (allowed[0] ?? 'noFastForward')
  const [deleteBranch, setDeleteBranch] = useState(pr.completionOptions?.deleteSourceBranch ?? true)
  const [transition, setTransition] = useState(pr.completionOptions?.transitionWorkItems ?? true)
  const [message, setMessage] = useState(
    pr.completionOptions?.mergeCommitMessage ?? `Merge pull request ${pr.pullRequestId} de ${shortRef(pr.sourceRefName)} em ${shortRef(pr.targetRefName)}: ${pr.title}`
  )
  const [bypass, setBypass] = useState(false)
  const [reason, setReason] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const act = useRepoMutation(org, project, (body: Record<string, unknown>) => ado({ org, ...patchPrReq(project, pr.repository.name, pr.pullRequestId, body) }))

  const hardBlock = pr.status !== 'active' ? 'A pull request não está ativa.' : pr.isDraft ? 'Publique o rascunho antes de concluir.' : pr.mergeStatus === 'conflicts' ? 'Há conflitos: resolva antes de concluir.' : null
  const policyBlock = concludeBlockReason(pr, policies.data)
  const auto = mode === 'autocomplete'
  const blocked = hardBlock ?? (!auto && policyBlock && !bypass ? policyBlock : null)
  const needReason = !auto && bypass && !reason.trim()

  const submit = () => {
    setErr(null)
    const completionOptions: Record<string, unknown> = {
      mergeStrategy: strategy,
      deleteSourceBranch: deleteBranch,
      transitionWorkItems: transition,
      mergeCommitMessage: message
    }
    if (!auto && bypass) {
      completionOptions.bypassPolicy = true
      completionOptions.bypassReason = reason.trim()
    }
    const body = auto
      ? { autoCompleteSetBy: { id: me.data?.id }, completionOptions }
      : { status: 'completed', lastMergeSourceCommit: pr.lastMergeSourceCommit, completionOptions }
    act.mutate(body, { onSuccess: onClose, onError: (e) => setErr(errMsg(e)) })
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={auto ? 'Definir auto-complete' : 'Concluir pull request'}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="success" loading={act.isPending} disabled={blocked !== null || needReason} title={blocked ?? undefined} onClick={submit}>
            {auto ? 'Definir auto-complete' : 'Concluir merge'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Tipo de merge" hint={allowed.length < MERGE_OPTIONS.length ? 'Limitado pelas políticas da branch de destino.' : undefined}>
          <Select value={strategy} onChange={(e) => setPicked(e.target.value)}>
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {MERGE_LABELS[o.value] ?? o.label}
              </option>
            ))}
          </Select>
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={deleteBranch} onChange={(e) => setDeleteBranch(e.target.checked)} className="accent-[var(--color-accent)]" />
          Excluir a branch de origem ({shortRef(pr.sourceRefName)})
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={transition} onChange={(e) => setTransition(e.target.checked)} className="accent-[var(--color-accent)]" />
          Concluir work items vinculados
        </label>
        <Field label="Mensagem do commit de merge">
          <Textarea className="min-h-24" value={message} onChange={(e) => setMessage(e.target.value)} />
        </Field>
        {!auto && policyBlock && (
          <div className="flex flex-col gap-2 rounded-sm border border-border p-2.5">
            <div className="text-[12px] text-progress-ink">{policyBlock}</div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={bypass} onChange={(e) => setBypass(e.target.checked)} className="accent-[var(--color-accent)]" />
              Ignorar as políticas e concluir mesmo assim
            </label>
            {bypass && (
              <Field label="Motivo (obrigatório)">
                <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Por que as políticas estão sendo ignoradas?" />
              </Field>
            )}
          </div>
        )}
        {hardBlock && <div className="text-[12px] text-fail-ink">{hardBlock}</div>}
        {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      </div>
    </Modal>
  )
}
