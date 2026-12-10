// Rail direito da PR: políticas e checks, revisores (votar, adicionar, remover), work items,
// labels e opções de conclusão com as ações de estado (concluir, auto-complete, abandonar, rascunho).
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { Button, Empty, ErrorBox, Field, Input, Loading, Modal, Persona, Section, Select, StatusIcon, Textarea } from '@/components/ui'
import { ado, adoList } from '@/lib/api'
import { isMe, useMe } from '@/lib/context'
import { voteLabel, voteZone, type Zone } from '@/lib/zones'
import { ChecksSection } from './prParts/PoliciesPanel'
import { TagsSection } from './prParts/TagsPanel'
import { WorkItemsSection } from './prParts/WorkItemsPanel'
import { allowedMergeStrategies } from './prParts/prApi'
import { repoKey, shortRef, useRepoMutation, type GitPullRequest, type PrReviewer } from './repoApi'
import {
  MERGE_OPTIONS,
  VOTES,
  concludeBlockReason,
  patchPrReq,
  policyZone,
  prPath,
  putReviewerReq,
  statusZone,
  usePrPolicies,
  usePrStatuses,
  usePrWorkItems,
  wiZone
} from './prData'

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function PrRail({ org, project, pr }: { org: string; project: string; pr: GitPullRequest }) {
  return (
    <aside className="scroll flex w-[360px] shrink-0 flex-col gap-4 overflow-auto p-4">
      <ChecksSection org={org} project={project} pr={pr} />
      <ReviewersSection org={org} project={project} pr={pr} />
      <WorkItemsSection org={org} project={project} pr={pr} />
      <TagsSection org={org} project={project} pr={pr} />
      <div id="pr-completion">
        <CompletionSection org={org} project={project} pr={pr} />
      </div>
    </aside>
  )
}

/** Voto do usuário atual na PR (PUT reviewers/{meu id}). Usado no rail e no botão Aprovar do cabeçalho. */
export function useVoteMutation(org: string, project: string, pr: GitPullRequest) {
  const me = useMe(org)
  const repo = pr.repository.name
  return useRepoMutation(org, project, (v: number) => {
    if (!me.data) throw new Error('Usuário não identificado.')
    return ado({ org, ...putReviewerReq(project, repo, pr.pullRequestId, me.data.id, { vote: v }) })
  })
}

function ReviewersSection({ org, project, pr }: { org: string; project: string; pr: GitPullRequest }) {
  const me = useMe(org)
  const [adding, setAdding] = useState(false)
  const repo = pr.repository.name
  const myReviewer = pr.reviewers.find((r) => isMe(me.data, r))
  const remove = useRepoMutation(org, project, (id: string) =>
    ado({ org, method: 'DELETE', path: `${prPath(project, repo, pr.pullRequestId)}/reviewers/${id}` })
  )
  const vote = useVoteMutation(org, project, pr)
  const toggle = useRepoMutation(org, project, (r: PrReviewer) =>
    ado({ org, ...putReviewerReq(project, repo, pr.pullRequestId, r.id, { id: r.id, isRequired: !r.isRequired, vote: r.vote }) })
  )
  const [err, setErr] = useState<string | null>(null)
  return (
    <Section
      title="Revisores"
      actions={
        <Button size="sm" variant="ghost" icon={<AdoIcon name="PeopleAdd" size={14} />} onClick={() => setAdding(true)}>
          Adicionar
        </Button>
      }
    >
      {pr.reviewers.length === 0 && <div className="px-3 py-2 text-[12px] text-muted">Sem revisores.</div>}
      {[
        { title: 'Obrigatórios', list: pr.reviewers.filter((r) => r.isRequired) },
        { title: 'Opcionais', list: pr.reviewers.filter((r) => !r.isRequired) }
      ].map(
        (g) =>
          g.list.length > 0 && (
            <div key={g.title}>
              <div className="border-b border-border bg-surface-2 px-3 py-1 text-[12px] font-semibold text-muted">{g.title}</div>
              {g.list.map((r) => (
                <ReviewerRow
                  key={r.id}
                  r={r}
                  onRemove={() => remove.mutate(r.id, { onError: (e) => setErr(errMsg(e)) })}
                  onToggleRequired={() => toggle.mutate(r, { onError: (e) => setErr(errMsg(e)) })}
                />
              ))}
            </div>
          )
      )}
      {myReviewer && (
        <div className="flex flex-wrap gap-1.5 border-t border-border px-3 py-2">
          {VOTES.map((v) => (
            <Button
              key={v.value}
              size="sm"
              variant={myReviewer.vote === v.value ? 'primary' : 'default'}
              loading={vote.isPending && vote.variables === v.value}
              onClick={() => vote.mutate(v.value, { onError: (e) => setErr(errMsg(e)) })}
            >
              {v.label}
            </Button>
          ))}
        </div>
      )}
      {err && <div className="border-t border-border px-3 py-1.5 text-[12px] text-fail-ink">{err}</div>}
      <AddReviewerModal open={adding} onClose={() => setAdding(false)} org={org} project={project} pr={pr} />
    </Section>
  )
}

function ReviewerRow({ r, onRemove, onToggleRequired }: { r: PrReviewer; onRemove: () => void; onToggleRequired: () => void }) {
  const z: Zone = voteZone(r.vote)
  const toggleLabel = r.isRequired ? 'Tornar opcional' : 'Tornar obrigatório'
  // Ações só no hover ou foco da linha (focus-within mantém acessível por teclado); o grupo já diz se é obrigatório.
  const actionCls =
    'inline-flex size-6 items-center justify-center rounded-sm text-muted outline-none hover:bg-fill hover:text-fg focus-visible:bg-fill focus-visible:text-fg focus-visible:shadow-[0_0_0_2px_var(--color-focus)]'
  return (
    <div className="group flex items-center gap-2 border-b border-grid-line px-3 py-1.5 last:border-b-0">
      <div className="min-w-0 flex-1">
        <Persona name={r.displayName} secondary={voteLabel(r.vote)} imageUrl={r.imageUrl} />
      </div>
      <StatusIcon zone={z} title={voteLabel(r.vote)} className="shrink-0" />
      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
        <button type="button" title={toggleLabel} aria-label={toggleLabel} className={actionCls} onClick={onToggleRequired}>
          <AdoIcon name="AsteriskSolid" size={14} />
        </button>
        <button type="button" title="Remover revisor" aria-label="Remover revisor" className={actionCls} onClick={onRemove}>
          <AdoIcon name="UserRemove" size={14} />
        </button>
      </div>
    </div>
  )
}

interface IdentityHit {
  id: string
  providerDisplayName: string
  properties?: { Account?: { $value?: string } }
}

/** Busca identidades no vssps e adiciona como revisor (obrigatório ou opcional). */
function AddReviewerModal({ open, onClose, org, project, pr }: { open: boolean; onClose: () => void; org: string; project: string; pr: GitPullRequest }) {
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  const [required, setRequired] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const repo = pr.repository.name
  const hits = useQuery({
    queryKey: repoKey(org, project, 'identities', term),
    enabled: open && term.length >= 2,
    queryFn: () =>
      adoList<IdentityHit>({ org, host: 'vssps', path: '_apis/identities', query: { searchFilter: 'General', filterValue: term, queryMembership: 'None' } })
  })
  const add = useRepoMutation(org, project, (id: string) =>
    ado({ org, ...putReviewerReq(project, repo, pr.pullRequestId, id, { id, isRequired: required, vote: 0 }) })
  )
  return (
    <Modal open={open} onClose={onClose} title="Adicionar revisor" footer={<Button onClick={onClose}>Fechar</Button>}>
      <div className="flex flex-col gap-3">
        <Field label="Pessoa ou grupo">
          <Input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && setTerm(q.trim())} placeholder="Nome ou e-mail (Enter para buscar)" autoFocus />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={required} onChange={(e) => setRequired(e.target.checked)} className="accent-[var(--color-accent)]" />
          Revisor obrigatório
        </label>
        {hits.isLoading && <Loading label="Buscando…" />}
        {hits.isError && <ErrorBox error={hits.error} />}
        {hits.data && hits.data.length === 0 && <Empty title="Ninguém encontrado" />}
        <ul className="max-h-64 overflow-auto rounded-md bg-surface-2">
          {hits.data?.map((h) => (
            <li key={h.id} className="flex items-center gap-2 border-b border-border px-3 py-1.5 last:border-b-0">
              <span className="flex-1 truncate">{h.providerDisplayName}</span>
              <Button
                size="sm"
                disabled={add.isPending}
                onClick={() => add.mutate(h.id, { onSuccess: onClose, onError: (e) => setErr(errMsg(e)) })}
              >
                Adicionar
              </Button>
            </li>
          ))}
        </ul>
        {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      </div>
    </Modal>
  )
}

function CompletionSection({ org, project, pr }: { org: string; project: string; pr: GitPullRequest }) {
  const me = useMe(org)
  const repo = pr.repository.name
  const id = pr.pullRequestId
  const active = pr.status === 'active'
  const [strategy, setStrategy] = useState(pr.completionOptions?.mergeStrategy ?? 'squash')
  const [deleteBranch, setDeleteBranch] = useState(pr.completionOptions?.deleteSourceBranch ?? true)
  const [transition, setTransition] = useState(pr.completionOptions?.transitionWorkItems ?? true)
  const [message, setMessage] = useState(`Merge pull request ${id} de ${shortRef(pr.sourceRefName)} em ${shortRef(pr.targetRefName)}: ${pr.title}`)
  const [err, setErr] = useState<string | null>(null)
  const policies = usePrPolicies(org, project, pr)
  const allowedStrategies = allowedMergeStrategies(policies.data)
  const effStrategy = allowedStrategies.includes(strategy) ? strategy : (allowedStrategies[0] ?? strategy)
  const completion = { mergeStrategy: effStrategy, deleteSourceBranch: deleteBranch, transitionWorkItems: transition, mergeCommitMessage: message }
  const blocked = pr.mergeStatus === 'conflicts' || pr.mergeStatus === 'failure' || pr.isDraft
  const concludeBlock = concludeBlockReason(pr, policies.data)

  const act = useRepoMutation(org, project, (body: Record<string, unknown>) => ado({ org, ...patchPrReq(project, repo, id, body) }))
  const run = (body: Record<string, unknown>) => {
    setErr(null)
    act.mutate(body, { onError: (e) => setErr(errMsg(e)) })
  }

  return (
    <Section title="Opções de conclusão">
      <div className="flex flex-col gap-2.5 p-3">
        <Field label="Mesclagem">
          <Select value={effStrategy} onChange={(e) => setStrategy(e.target.value)} disabled={!active}>
            {MERGE_OPTIONS.filter((o) => allowedStrategies.includes(o.value)).map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </Field>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={deleteBranch} onChange={(e) => setDeleteBranch(e.target.checked)} className="accent-[var(--color-accent)]" disabled={!active} />
          Excluir branch de origem
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={transition} onChange={(e) => setTransition(e.target.checked)} className="accent-[var(--color-accent)]" disabled={!active} />
          Concluir work items vinculados
        </label>
        <Field label="Mensagem do merge">
          <Textarea value={message} onChange={(e) => setMessage(e.target.value)} disabled={!active} />
        </Field>
        {pr.mergeStatus === 'conflicts' && <div className="text-[12px] text-fail-ink">Há conflitos: resolva antes de concluir.</div>}
        <div className="flex flex-wrap gap-2 border-t border-border pt-2">
          <Button
            variant="success"
            disabled={concludeBlock !== null}
            title={concludeBlock ?? undefined}
            loading={act.isPending}
            onClick={() => run({ status: 'completed', lastMergeSourceCommit: pr.lastMergeSourceCommit, completionOptions: completion })}
          >
            <AdoIcon name="CheckMark" size={16} /> Concluir
          </Button>
          <Button
            disabled={!active || blocked}
            onClick={() => run({ autoCompleteSetBy: { id: me.data?.id }, completionOptions: completion })}
          >
            Definir auto-complete
          </Button>
          {active && (
            <Button variant="danger" onClick={() => run({ status: 'abandoned' })}>
              <AdoIcon name="Blocked" size={16} /> Abandonar
            </Button>
          )}
          {!active && pr.status === 'abandoned' && (
            <Button icon={<AdoIcon name="ArrowCounterclockwise" size={16} />} onClick={() => run({ status: 'active' })}>
              Reativar
            </Button>
          )}
          {active && (
            <Button onClick={() => run({ isDraft: !pr.isDraft })}>{pr.isDraft ? 'Publicar rascunho' : 'Marcar como rascunho'}</Button>
          )}
        </div>
        {err && <div className="text-[12px] text-fail-ink">{err}</div>}
        {pr.autoCompleteSetBy && (
          <div className="flex items-center gap-2 text-[12px] text-muted">
            <span className="min-w-0 flex-1">Auto-complete definido por {pr.autoCompleteSetBy.displayName}.</span>
            <Button size="sm" onClick={() => run({ autoCompleteSetBy: { id: '00000000-0000-0000-0000-000000000000' } })}>
              Cancelar auto-complete
            </Button>
          </div>
        )}
      </div>
    </Section>
  )
}
