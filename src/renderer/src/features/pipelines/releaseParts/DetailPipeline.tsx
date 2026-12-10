// Aba Pipeline da release: artefatos e stages com estado, aprovações pré/pós-implantação, gates e ações no stage.
import { useMemo, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { Button, Field, StateLabel, Textarea, ZoneSquare, TimeAgo, cx } from '@/components/ui'
import { ado } from '@/lib/api'
import { ConfirmModal, InlineNote } from '../common'
import { zoneBgFor } from '../lib'
import { errorText } from '../errors'
import {
  APPROVAL_LABEL,
  GATE_LABEL,
  approvalZone,
  artifactInfo,
  gateZone,
  lastStep,
  pendingApprovals,
  stageState,
  vsrmPath,
  type RApproval,
  type REnv,
  type RGates,
  type RRelease
} from './model'

type Pending = { kind: 'deploy' | 'redeploy' | 'cancel'; env: REnv } | { kind: 'approve' | 'reject'; env: REnv; approval: RApproval }

function ApprovalLine({ a }: { a: RApproval }) {
  const who = a.status === 'pending' ? a.approver?.displayName : (a.approvedBy ?? a.approver)?.displayName
  return (
    <div className="flex items-start gap-1.5 text-[12px]">
      <ZoneSquare zone={approvalZone(a.status)} className="mt-1" />
      <span className="min-w-0">
        <span className="font-medium">{APPROVAL_LABEL[a.status] ?? a.status}</span>
        {a.isAutomated ? <span className="text-muted"> · automática</span> : who && <span className="text-muted"> · {who}</span>}
        {a.comments && <span className="block truncate text-muted" title={a.comments}>“{a.comments}”</span>}
      </span>
    </div>
  )
}

function GateLine({ g, label }: { g?: RGates; label: string }) {
  if (!g || !g.status || g.status === 'none') return null
  return (
    <div className="flex items-center gap-1.5 text-[12px]">
      <ZoneSquare zone={gateZone(g.status)} />
      <span className="font-medium">{label}: {GATE_LABEL[g.status] ?? g.status}</span>
    </div>
  )
}

export function DetailPipeline({
  org,
  project,
  rel,
  onChanged,
  openLogs
}: {
  org: string
  project: string
  rel: RRelease
  onChanged: () => void
  openLogs: (envId: number) => void
}) {
  const [pending, setPending] = useState<Pending | null>(null)
  const [comment, setComment] = useState('')
  const [note, setNote] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  const envs = rel.environments ?? []
  const columns = useMemo(() => {
    const m = new Map<number, REnv[]>()
    envs.forEach((e) => m.set(e.rank ?? 0, [...(m.get(e.rank ?? 0) ?? []), e]))
    return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v)
  }, [envs])

  const run = useMutation({
    mutationFn: async (p: Pending) => {
      if (p.kind === 'approve' || p.kind === 'reject') {
        return ado({ org, host: 'vsrm', path: vsrmPath(project, `approvals/${p.approval.id}`), method: 'PATCH', body: { status: p.kind === 'approve' ? 'approved' : 'rejected', comments: comment } })
      }
      return ado({
        org,
        host: 'vsrm',
        path: vsrmPath(project, `releases/${rel.id}/environments/${p.env.id}`),
        method: 'PATCH',
        body: { status: p.kind === 'cancel' ? 'canceled' : 'inProgress', comment }
      })
    },
    onSuccess: (_r, p) => {
      setPending(null)
      setComment('')
      setNote({ kind: 'ok', text: p.kind === 'approve' ? 'Aprovação registrada.' : p.kind === 'reject' ? 'Rejeição registrada.' : p.kind === 'cancel' ? 'Cancelamento solicitado.' : 'Implantação iniciada.' })
      onChanged()
    },
    onError: (e) => {
      setPending(null)
      setNote({ kind: 'err', text: errorText(e) })
    }
  })

  const titles: Record<Pending['kind'], string> = {
    deploy: 'Implantar stage',
    redeploy: 'Reimplantar stage',
    cancel: 'Cancelar implantação',
    approve: 'Aprovar',
    reject: 'Rejeitar'
  }

  return (
    <div className="flex flex-col gap-3 p-6">
      {note && <InlineNote kind={note.kind}>{note.text}</InlineNote>}
      <div className="flex items-stretch gap-3 overflow-auto pb-2">
        <div className="flex w-56 shrink-0 flex-col gap-2">
          <div className="text-base font-semibold border-b border-border pb-1">Artefatos</div>
          {(rel.artifacts ?? []).length === 0 && <div className="text-[12px] text-muted">Sem artefatos.</div>}
          {(rel.artifacts ?? []).map((a) => {
            const i = artifactInfo(a)
            return (
              <div key={a.alias} className="rounded-md bg-surface shadow-sm px-3 py-2 text-sm">
                <div className="truncate font-semibold" title={a.alias}>{a.alias}</div>
                <div className="truncate text-[12px] text-muted">{a.type}{i.source ? ` · ${i.source}` : ''}</div>
                {i.version && <div className="truncate text-[12px]" title={i.version}>{i.version}</div>}
                {i.branch && <div className="truncate text-[12px] text-muted">{i.branch}</div>}
              </div>
            )
          })}
        </div>
        {columns.map((col, ci) => (
          <div key={ci} className="flex shrink-0 items-stretch gap-3">
            <AdoIcon name="ChevronRight" className="mt-8 shrink-0 self-start text-muted" aria-hidden />
            <div className="flex w-72 flex-col gap-3">
              <div className="text-base font-semibold border-b border-border pb-1">Stage{col.length > 1 ? 's' : ''}</div>
              {col.map((e) => {
                const st = stageState(e)
                const step = lastStep(e)
                const pend = pendingApprovals(e)
                const finished = ['succeeded', 'rejected', 'partiallySucceeded', 'canceled'].includes(e.status)
                const running = e.status === 'inProgress' || e.status === 'queued' || e.status === 'scheduled'
                const pre = (e.preDeployApprovals ?? []).filter((a) => !a.isAutomated || a.status !== 'approved')
                const post = (e.postDeployApprovals ?? []).filter((a) => !a.isAutomated || a.status !== 'approved')
                return (
                  <div key={e.id} className={cx('flex rounded-md bg-surface shadow-sm')}>
                    <span className={cx('w-1 shrink-0', zoneBgFor(st.zone))} />
                    <div className="flex min-w-0 flex-1 flex-col gap-2 p-3">
                      <div className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate font-semibold" title={e.name}>{e.name}</span>
                        <StateLabel zone={st.zone}>{st.label}</StateLabel>
                      </div>
                      {step && (
                        <div className="text-[12px] text-muted">
                          Tentativa {step.attempt}
                          {step.queuedOn && <> · <TimeAgo date={step.queuedOn} /></>}
                          {step.requestedFor && <> · {step.requestedFor.displayName}</>}
                        </div>
                      )}
                      {pre.length > 0 && (
                        <div className="flex flex-col gap-1 border-t border-border pt-2">
                          <div className="text-[12px] font-semibold text-muted">Pré-implantação</div>
                          {pre.map((a) => <ApprovalLine key={a.id} a={a} />)}
                          <GateLine g={e.preDeploymentGates} label="Gates" />
                        </div>
                      )}
                      {pre.length === 0 && e.preDeploymentGates?.status && e.preDeploymentGates.status !== 'none' && (
                        <div className="flex flex-col gap-1 border-t border-border pt-2">
                          <div className="text-[12px] font-semibold text-muted">Pré-implantação</div>
                          <GateLine g={e.preDeploymentGates} label="Gates" />
                        </div>
                      )}
                      {post.length > 0 && (
                        <div className="flex flex-col gap-1 border-t border-border pt-2">
                          <div className="text-[12px] font-semibold text-muted">Pós-implantação</div>
                          {post.map((a) => <ApprovalLine key={a.id} a={a} />)}
                          <GateLine g={e.postDeploymentGates} label="Gates" />
                        </div>
                      )}
                      {pend.map(({ a }) => (
                        <div key={a.id} className="flex gap-2">
                          <Button size="sm" variant="success" icon={<AdoIcon name="Completed" size={14} />} onClick={() => { setComment(''); setPending({ kind: 'approve', env: e, approval: a }) }}>Aprovar</Button>
                          <Button size="sm" variant="danger" icon={<AdoIcon name="Cancel" size={14} />} onClick={() => { setComment(''); setPending({ kind: 'reject', env: e, approval: a }) }}>Rejeitar</Button>
                        </div>
                      ))}
                      <div className="flex flex-wrap gap-2 border-t border-border pt-2">
                        {e.status === 'notStarted' && pend.length === 0 && (
                          <Button size="sm" variant="primary" icon={<AdoIcon name="Play" size={14} />} onClick={() => { setComment(''); setPending({ kind: 'deploy', env: e }) }}>Implantar</Button>
                        )}
                        {finished && (
                          <Button size="sm" icon={<AdoIcon name="Refresh" size={14} />} onClick={() => { setComment(''); setPending({ kind: 'redeploy', env: e }) }}>Reimplantar</Button>
                        )}
                        {running && (
                          <Button size="sm" variant="danger" icon={<AdoIcon name="Stop" size={14} />} onClick={() => { setComment(''); setPending({ kind: 'cancel', env: e }) }}>Cancelar</Button>
                        )}
                        <Button size="sm" variant="ghost" icon={<AdoIcon name="TextDocument" size={14} />} onClick={() => openLogs(e.id)}>Logs</Button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ))}
      </div>

      <ConfirmModal
        open={!!pending}
        title={pending ? `${titles[pending.kind]} · ${pending.env.name}` : ''}
        message={
          <div className="flex flex-col gap-3">
            <span>
              {pending?.kind === 'deploy' && 'Iniciar a implantação deste stage nesta release?'}
              {pending?.kind === 'redeploy' && 'Implantar este stage novamente? Cria uma nova tentativa.'}
              {pending?.kind === 'cancel' && 'Cancelar a implantação em andamento deste stage?'}
              {(pending?.kind === 'approve' || pending?.kind === 'reject') && 'Registrar a decisão sobre esta aprovação.'}
            </span>
            <Field label="Comentário (opcional)">
              <Textarea value={comment} onChange={(e) => setComment(e.target.value)} />
            </Field>
          </div>
        }
        confirmLabel={pending ? titles[pending.kind].split(' ')[0]! : 'Confirmar'}
        danger={pending?.kind === 'cancel' || pending?.kind === 'reject'}
        pending={run.isPending}
        onConfirm={() => pending && run.mutate(pending)}
        onClose={() => setPending(null)}
      />
    </div>
  )
}
