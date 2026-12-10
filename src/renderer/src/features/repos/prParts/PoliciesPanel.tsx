import { AdoIcon } from '@/components/AdoIcon'
// Painel "Políticas e checks": validação de build (link para a execução e Reenfileirar), revisores mínimos,
// comentários resolvidos, work items vinculados e status checks externos, cada um com seu detalhe.
import { useState } from 'react'
import { Button, ErrorBox, Loading, Section, StatusIcon } from '@/components/ui'
import { ado, openExternal, seg, webUrl } from '@/lib/api'
import { useRepoMutation, type GitPullRequest, type PrPolicyEvaluation } from '../repoApi'
import { policyZone, statusZone, usePrPolicies, usePrStatuses } from '../prData'
import { errMsg } from './prApi'

const STATUS_TEXT: Record<string, string> = { approved: 'Aprovado', rejected: 'Rejeitado', running: 'Em execução', queued: 'Na fila', broken: 'Com erro', notApplicable: 'Não se aplica' }

/** Detalhe específico de cada tipo de política, a partir das configurações da avaliação. */
function policyDetail(p: PrPolicyEvaluation): string | null {
  const s = (p.configuration.settings ?? {}) as unknown as Record<string, unknown>
  const name = p.configuration.type.displayName.toLowerCase()
  if (typeof s.minimumApproverCount === 'number') {
    return `Mínimo de ${s.minimumApproverCount} ${s.minimumApproverCount === 1 ? 'revisor' : 'revisores'}${s.creatorVoteCounts ? ' (o autor conta)' : ''}`
  }
  if (p.context?.buildId || name.includes('build')) {
    return [typeof s.displayName === 'string' ? s.displayName : null, p.context?.buildNumber ? `execução ${p.context.buildNumber}` : null, p.context?.isExpired ? 'expirada' : null].filter(Boolean).join(' · ') || null
  }
  if (name.includes('comment')) return 'Todos os comentários precisam estar resolvidos'
  if (name.includes('work item')) return 'É preciso vincular ao menos um work item'
  if (name.includes('merge strategy')) return 'Limita os tipos de merge permitidos'
  if (typeof s.statusName === 'string') return `Status ${s.statusGenre ? s.statusGenre + '/' : ''}${s.statusName}`
  return null
}

function PolicyRow({ org, project, pr, p }: { org: string; project: string; pr: GitPullRequest; p: PrPolicyEvaluation }) {
  const [err, setErr] = useState<string | null>(null)
  const requeue = useRepoMutation(org, project, () =>
    ado({ org, method: 'PATCH', host: 'dev', path: `${seg(project)}/_apis/policy/evaluations/${p.evaluationId}`, apiVersion: '7.1-preview.1' })
  )
  const buildId = p.context?.buildId
  const isBuild = !!buildId || p.configuration.type.displayName.toLowerCase().includes('build')
  const detail = policyDetail(p)
  const canRequeue = isBuild && pr.status === 'active' && p.status !== 'running' && p.status !== 'queued'
  return (
    <div className="flex border-b border-border last:border-b-0">
      <StatusIcon zone={policyZone(p.status)} className="mt-2.5 ml-3" />
      <div className="min-w-0 flex-1 py-1.5 pr-3 pl-2">
        <div className="truncate font-medium" title={p.configuration.type.displayName}>{p.configuration.type.displayName}</div>
        <div className="truncate text-[12px] text-muted">
          {STATUS_TEXT[p.status] ?? p.status}
          {p.configuration.isBlocking ? ' · obrigatório' : ' · opcional'}
        </div>
        {detail && <div className="truncate text-[12px] text-muted" title={detail}>{detail}</div>}
        {(buildId || canRequeue) && (
          <div className="mt-1 flex gap-1.5">
            {buildId && (
              <Button size="sm" variant="ghost" icon={<AdoIcon name="NavigateExternalInline" className="size-3.5" />} onClick={() => openExternal(webUrl(org, `${seg(project)}/_build/results?buildId=${buildId}`))}>
                Ver execução
              </Button>
            )}
            {canRequeue && (
              <Button size="sm" variant="ghost" icon={<AdoIcon name="Refresh" className="size-3.5" />} loading={requeue.isPending} onClick={() => requeue.mutate(undefined, { onError: (e) => setErr(errMsg(e)) })}>
                Reenfileirar
              </Button>
            )}
          </div>
        )}
        {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      </div>
    </div>
  )
}

export function ChecksSection({ org, project, pr }: { org: string; project: string; pr: GitPullRequest }) {
  const policies = usePrPolicies(org, project, pr)
  const statuses = usePrStatuses(org, project, pr.repository.name, String(pr.pullRequestId))
  // Com a query de políticas em erro não há o que contar: mostra só o erro (sem "0/0" nem "Nenhuma política").
  if (policies.isError) {
    return (
      <Section title="Políticas e checks">
        <ErrorBox className="!mx-2 !my-2" error={policies.error} onRetry={() => policies.refetch()} />
      </Section>
    )
  }
  const evaluations = (policies.data ?? []).filter((p) => p.status !== 'notApplicable' && p.configuration.isEnabled)
  const stats = statuses.data ?? []
  const done = evaluations.filter((p) => policyZone(p.status) === 'done').length + stats.filter((s) => statusZone(s.state) === 'done').length
  const total = evaluations.length + stats.length
  const hasData = !!policies.data && !!statuses.data
  return (
    <Section title="Políticas e checks" actions={hasData ? <span className="narrow shrink-0 font-semibold">{done}/{total}</span> : undefined}>
      {(policies.isLoading || statuses.isLoading) && <Loading label="Carregando checks…" />}
      {statuses.isError && <ErrorBox className="!mx-2 !my-2" error={statuses.error} onRetry={() => statuses.refetch()} />}
      {hasData && total === 0 && <div className="px-3 py-2 text-[12px] text-muted">Nenhuma política ou check para este PR.</div>}
      {evaluations.map((p) => (
        <PolicyRow key={p.evaluationId} org={org} project={project} pr={pr} p={p} />
      ))}
      {stats.map((s) => (
        <div key={`s${s.id}`} className="flex border-b border-border last:border-b-0">
          <StatusIcon zone={statusZone(s.state)} className="mt-2.5 ml-3" />
          <div className="min-w-0 flex-1 py-1.5 pr-3 pl-2">
            <div className="truncate font-medium" title={s.context?.name ?? 'Status'}>{s.context?.name ?? 'Status'}</div>
            <div className="truncate text-[12px] text-muted">{s.description ?? s.state}</div>
            {(s as { targetUrl?: string }).targetUrl && (
              <Button size="sm" variant="ghost" icon={<AdoIcon name="NavigateExternalInline" className="size-3.5" />} onClick={() => openExternal((s as { targetUrl?: string }).targetUrl!)}>
                Ver detalhes
              </Button>
            )}
          </div>
        </div>
      ))}
    </Section>
  )
}
