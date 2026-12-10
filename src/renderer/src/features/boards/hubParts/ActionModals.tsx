// Diálogos das ações em massa: atribuir, mudar tipo, mover para outro projeto e excluir.
import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ado, adoList, seg, type IdentityRef, type Project } from '@/lib/api'
import { Button, ErrorBox, Field, Input, Loading, Modal, Select } from '@/components/ui'
import { patchWorkItem, useClassification, useWorkItemTypes, wiKey, type WorkItem } from '../lib'

/** Roda a ação em cada item e junta as falhas (uma falha não interrompe as demais). */
export async function runBulk(ids: number[], fn: (id: number) => Promise<unknown>) {
  const res = await Promise.allSettled(ids.map((id) => fn(id)))
  const errors = res.flatMap((r, i) => (r.status === 'rejected' ? [`#${ids[i]}: ${(r.reason as Error)?.message ?? 'erro'}`] : []))
  return { ok: res.length - errors.length, errors }
}

type Common = { org: string; project: string; ids: number[]; onClose: () => void; onDone: (msg: string) => void }

function useApply(org: string, project: string, onClose: () => void, onDone: (msg: string) => void) {
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const apply = async (ids: number[], fn: (id: number) => Promise<unknown>, okMsg: (n: number) => string) => {
    setBusy(true)
    setErrors([])
    const r = await runBulk(ids, fn)
    await qc.invalidateQueries({ queryKey: wiKey(org, project) })
    setBusy(false)
    if (r.errors.length) {
      setErrors(r.errors)
      if (r.ok) onDone(okMsg(r.ok))
      return
    }
    onDone(okMsg(r.ok))
    onClose()
  }
  return { busy, errors, apply }
}

const Errors = ({ list }: { list: string[] }) =>
  list.length ? (
    <div className="max-h-28 overflow-auto text-[12px] text-fail-ink">
      {list.map((e) => (
        <div key={e}>{e}</div>
      ))}
    </div>
  ) : null

// ------------------------------------------------------------------ Atribuir a

interface IdentityHit {
  id: string
  providerDisplayName?: string
  properties?: { Mail?: { $value?: string }; Account?: { $value?: string } }
}

export function AssignModal({ org, project, ids, people, onClose, onDone }: Common & { people: IdentityRef[] }) {
  const { busy, errors, apply } = useApply(org, project, onClose, onDone)
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 350)
    return () => clearTimeout(t)
  }, [q])

  const search = useQuery({
    queryKey: [org, 'wi-identity-search', term],
    enabled: term.length >= 2,
    queryFn: () => adoList<IdentityHit>({ org, host: 'vssps', path: '_apis/identities', query: { searchFilter: 'General', filterValue: term, queryMembership: 'None' } })
  })

  const local = people.filter((p) => !term || p.displayName.toLowerCase().includes(term.toLowerCase()) || (p.uniqueName ?? '').toLowerCase().includes(term.toLowerCase()))
  const remote = (search.data ?? []).map((h) => ({
    key: h.id,
    name: h.providerDisplayName ?? '',
    value: h.properties?.Mail?.$value || h.properties?.Account?.$value || h.providerDisplayName || '',
    sub: h.properties?.Mail?.$value || h.properties?.Account?.$value || ''
  }))
  const options = [
    ...local.map((p) => ({ key: p.id, name: p.displayName, value: p.uniqueName || p.displayName, sub: p.uniqueName ?? '' })),
    ...remote.filter((r) => !local.some((p) => p.id === r.key))
  ].filter((o) => o.name)

  const assign = (value: string) =>
    apply(ids, (id) => patchWorkItem(org, project, id, [{ op: 'add', path: '/fields/System.AssignedTo', value }]), (n) => (value ? `${n} item(ns) atribuído(s).` : `Atribuição removida de ${n} item(ns).`))

  return (
    <Modal
      open
      onClose={onClose}
      title={`Atribuir a — ${ids.length} item(ns)`}
      width={480}
      footer={
        <>
          <Button onClick={() => assign('')} disabled={busy}>
            Remover atribuição
          </Button>
          <Button onClick={onClose}>Fechar</Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar pessoa por nome ou e-mail" aria-label="Buscar pessoa" />
        {search.isFetching && <Loading label="Buscando…" />}
        {search.isError && <div className="text-[12px] text-fail-ink">Não foi possível buscar na organização; use as pessoas da lista.</div>}
        <div className="max-h-64 overflow-auto rounded-sm border border-border">
          {options.length === 0 && <div className="px-3 py-3 text-[12px] text-muted">Digite ao menos 2 letras para buscar.</div>}
          {options.map((o) => (
            <button key={o.key} type="button" disabled={busy} onClick={() => assign(o.value)} className="flex h-9 w-full flex-col justify-center px-3 text-left hover:bg-surface-2 disabled:opacity-50">
              <span className="text-sm leading-4">{o.name}</span>
              {o.sub && <span className="text-[11px] leading-3 text-muted">{o.sub}</span>}
            </button>
          ))}
        </div>
        <Errors list={errors} />
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------ Mudar tipo

export function ChangeTypeModal({ org, project, ids, items, onClose, onDone }: Common & { items: WorkItem[] }) {
  const { busy, errors, apply } = useApply(org, project, onClose, onDone)
  const types = useWorkItemTypes(org, project)
  const [type, setType] = useState('')
  const current = new Set(items.map((w) => w.fields['System.WorkItemType']))
  const chosen = type || (types.data ?? []).find((t) => !current.has(t.name))?.name || ''
  return (
    <Modal
      open
      onClose={onClose}
      title={`Mudar tipo — ${ids.length} item(ns)`}
      width={460}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            variant="primary"
            loading={busy}
            disabled={!chosen}
            onClick={() => apply(ids, (id) => patchWorkItem(org, project, id, [{ op: 'add', path: '/fields/System.WorkItemType', value: chosen }]), (n) => `Tipo alterado em ${n} item(ns).`)}
          >
            Mudar tipo
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {types.isLoading && <Loading label="Carregando tipos…" />}
        {types.isError && <ErrorBox error={types.error} onRetry={() => types.refetch()} />}
        {types.data && (
          <Field label="Novo tipo" hint="O estado atual precisa existir no novo tipo; itens que não puderem mudar aparecem abaixo com o motivo.">
            <Select value={chosen} onChange={(e) => setType(e.target.value)}>
              {types.data.map((t) => (
                <option key={t.name} value={t.name}>
                  {t.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Errors list={errors} />
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------ Mover para outro projeto

export function MoveModal({ org, project, ids, onClose, onDone }: Common) {
  const { busy, errors, apply } = useApply(org, project, onClose, onDone)
  const projects = useQuery({
    queryKey: [org, 'wi-move-projects'],
    queryFn: () => adoList<Project>({ org, path: '_apis/projects', query: { $top: 500 } })
  })
  const [target, setTarget] = useState('')
  const [area, setArea] = useState('')
  const [iteration, setIteration] = useState('')
  const others = (projects.data ?? []).filter((p) => p.name !== project)
  const dest = target || others[0]?.name || ''
  const areas = useClassification(org, dest, 'Areas')
  const iterations = useClassification(org, dest, 'Iterations')
  const areaPath = area && areas.data?.some((a) => a.path === area) ? area : areas.data?.[0]?.path || dest
  const iterPath = iteration && iterations.data?.some((a) => a.path === iteration) ? iteration : iterations.data?.[0]?.path || dest

  return (
    <Modal
      open
      onClose={onClose}
      title={`Mover para outro projeto — ${ids.length} item(ns)`}
      width={500}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            variant="primary"
            loading={busy}
            disabled={!dest || areas.isLoading || iterations.isLoading}
            onClick={() =>
              apply(
                ids,
                (id) =>
                  patchWorkItem(org, project, id, [
                    { op: 'add', path: '/fields/System.TeamProject', value: dest },
                    { op: 'add', path: '/fields/System.AreaPath', value: areaPath },
                    { op: 'add', path: '/fields/System.IterationPath', value: iterPath }
                  ]),
                (n) => `${n} item(ns) movido(s) para ${dest}.`
              )
            }
          >
            Mover
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {projects.isLoading && <Loading label="Carregando projetos…" />}
        {projects.isError && <ErrorBox error={projects.error} onRetry={() => projects.refetch()} />}
        {projects.data && others.length === 0 && <div className="text-sm text-muted">Não há outro projeto na organização.</div>}
        {others.length > 0 && (
          <>
            <Field label="Projeto de destino">
              <Select
                value={dest}
                onChange={(e) => {
                  setTarget(e.target.value)
                  setArea('')
                  setIteration('')
                }}
              >
                {others.map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Área">
              <Select value={areaPath} onChange={(e) => setArea(e.target.value)}>
                {(areas.data ?? []).map((a) => (
                  <option key={a.path} value={a.path}>
                    {'\u00a0\u00a0'.repeat(a.depth) + a.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Iteração">
              <Select value={iterPath} onChange={(e) => setIteration(e.target.value)}>
                {(iterations.data ?? []).map((a) => (
                  <option key={a.path} value={a.path}>
                    {'\u00a0\u00a0'.repeat(a.depth) + a.label}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        )}
        <Errors list={errors} />
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------ Excluir

export function DeleteModal({ org, project, ids, onClose, onDone }: Common) {
  const { busy, errors, apply } = useApply(org, project, onClose, onDone)
  return (
    <Modal
      open
      onClose={onClose}
      title="Excluir work items"
      width={440}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            variant="danger"
            loading={busy}
            onClick={() => apply(ids, (id) => ado({ org, path: `${seg(project)}/_apis/wit/workitems/${id}`, method: 'DELETE' }), (n) => `${n} item(ns) enviado(s) para a Lixeira.`)}
          >
            Excluir
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-sm">
        <p>
          {ids.length === 1 ? 'O work item #' + ids[0] : ids.length + ' work items'} será(ão) enviado(s) para a Lixeira. Dá para restaurar depois.
        </p>
        <Errors list={errors} />
      </div>
    </Modal>
  )
}

