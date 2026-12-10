import { AdoIcon } from '@/components/AdoIcon'
// Painel de work items da PR: lista, adiciona por busca (título ou número) e remove o vínculo.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button, Empty, ErrorBox, Field, Input, Loading, Modal, Section, ZoneSquare } from '@/components/ui'
import { ado, adoList, seg } from '@/lib/api'
import { repoKey, useRepoMutation, type GitPullRequest } from '../repoApi'
import { usePrWorkItems, wiZone } from '../prData'
import { errMsg } from './prApi'

const artifactUrl = (pr: GitPullRequest) => `vstfs:///Git/PullRequestId/${pr.repository.project.id}%2F${pr.repository.id}%2F${pr.pullRequestId}`
const PATCH = 'application/json-patch+json'

interface Hit {
  id: number
  fields: Record<string, unknown>
}

function useAddWorkItem(org: string, project: string, pr: GitPullRequest) {
  return useRepoMutation(org, project, (id: number) =>
    ado({
      org,
      method: 'PATCH',
      path: `_apis/wit/workitems/${id}`,
      contentType: PATCH,
      body: [{ op: 'add', path: '/relations/-', value: { rel: 'ArtifactLink', url: artifactUrl(pr), attributes: { name: 'Pull Request' } } }]
    })
  )
}

function useRemoveWorkItem(org: string, project: string, pr: GitPullRequest) {
  return useRepoMutation(org, project, async (id: number) => {
    const wi = await ado<{ relations?: { rel: string; url: string }[] }>({ org, path: `_apis/wit/workitems/${id}`, query: { $expand: 'relations' } })
    const target = decodeURIComponent(artifactUrl(pr)).toLowerCase()
    const idx = (wi.relations ?? []).findIndex((r) => r.rel === 'ArtifactLink' && decodeURIComponent(r.url).toLowerCase() === target)
    if (idx < 0) throw new Error('O vínculo não foi encontrado no work item.')
    await ado({ org, method: 'PATCH', path: `_apis/wit/workitems/${id}`, contentType: PATCH, body: [{ op: 'remove', path: `/relations/${idx}` }] })
  })
}

function AddWorkItemModal({ open, onClose, org, project, pr, linked }: { open: boolean; onClose: () => void; org: string; project: string; pr: GitPullRequest; linked: Set<number> }) {
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const add = useAddWorkItem(org, project, pr)
  const hits = useQuery({
    queryKey: repoKey(org, project, 'wi-search', term),
    enabled: open && term.length >= 1,
    queryFn: async (): Promise<Hit[]> => {
      const ids: number[] = /^\d+$/.test(term)
        ? [Number(term)]
        : ((
            await ado<{ workItems?: { id: number }[] }>({
              org,
              method: 'POST',
              path: `${seg(project)}/_apis/wit/wiql`,
              query: { $top: 15 },
              body: { query: `SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.Title] CONTAINS '${term.replace(/'/g, "''")}' ORDER BY [System.ChangedDate] DESC` }
            })
          ).workItems?.map((w) => w.id) ?? [])
      if (!ids.length) return []
      return adoList<Hit>({ org, path: '_apis/wit/workitems', query: { ids: ids.join(','), fields: 'System.Id,System.Title,System.State' } })
    }
  })
  return (
    <Modal open={open} onClose={onClose} title="Vincular work item" footer={<Button onClick={onClose}>Fechar</Button>}>
      <div className="flex flex-col gap-3">
        <Field label="Work item">
          <Input value={q} autoFocus onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && setTerm(q.trim())} placeholder="Número ou título (Enter para buscar)" />
        </Field>
        {hits.isLoading && <Loading label="Buscando…" />}
        {hits.isError && <ErrorBox error={hits.error} />}
        {hits.data && hits.data.length === 0 && <Empty title="Nenhum work item encontrado" />}
        <ul className="max-h-64 overflow-auto rounded-sm border border-border">
          {hits.data?.map((h) => (
            <li key={h.id} className="flex items-center gap-2 border-b border-border px-3 py-1.5 last:border-b-0">
              <span className="narrow w-12 shrink-0 text-muted">#{h.id}</span>
              <span className="min-w-0 flex-1 truncate">{String(h.fields['System.Title'] ?? '')}</span>
              <Button size="sm" disabled={add.isPending || linked.has(h.id)} onClick={() => add.mutate(h.id, { onSuccess: onClose, onError: (e) => setErr(errMsg(e)) })}>
                {linked.has(h.id) ? 'Vinculado' : 'Vincular'}
              </Button>
            </li>
          ))}
        </ul>
        {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      </div>
    </Modal>
  )
}

export function WorkItemsSection({ org, project, pr }: { org: string; project: string; pr: GitPullRequest }) {
  const wis = usePrWorkItems(org, project, pr.repository.name, String(pr.pullRequestId))
  const remove = useRemoveWorkItem(org, project, pr)
  const [adding, setAdding] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  return (
    <Section
      title="Work items"
      actions={
        <Button size="sm" variant="ghost" icon={<AdoIcon name="CalculatorAddition" className="size-3.5" />} onClick={() => setAdding(true)}>
          Adicionar
        </Button>
      }
    >
      {wis.isLoading && <Loading label="Carregando work items…" />}
      {wis.isError && <ErrorBox error={wis.error} onRetry={() => wis.refetch()} />}
      {wis.data && wis.data.length === 0 && <div className="px-3 py-2 text-[12px] text-muted">Nenhum work item vinculado.</div>}
      {wis.data?.map((w) => (
        <div key={w.id} className="flex items-center border-b border-border last:border-b-0">
          <ZoneSquare zone={wiZone(w)} className="ml-3" />
          <span className="narrow w-14 shrink-0 pr-2 text-right text-muted">#{w.id}</span>
          <span className="min-w-0 flex-1 truncate px-2 py-1.5" title={String(w.fields['System.Title'] ?? '')}>{String(w.fields['System.Title'] ?? '')}</span>
          <button type="button" title="Remover vínculo" aria-label={`Remover vínculo do work item ${w.id}`} className="shrink-0 px-2 text-muted hover:text-fg" onClick={() => remove.mutate(w.id, { onError: (e) => setErr(errMsg(e)) })}>
            <AdoIcon name="RemoveLink" size={16} />
          </button>
        </div>
      ))}
      {err && <div className="border-t border-border px-3 py-1.5 text-[12px] text-fail-ink">{err}</div>}
      <AddWorkItemModal open={adding} onClose={() => setAdding(false)} org={org} project={project} pr={pr} linked={new Set((wis.data ?? []).map((w) => w.id))} />
    </Section>
  )
}
