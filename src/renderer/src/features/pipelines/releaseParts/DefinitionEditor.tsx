// Editar (definição) dentro do app: leitura de Pipeline, Tasks, Retenção, Opções e Histórico; edição de variáveis, gatilhos e aprovadores
// por PUT _apis/release/definitions. O editor gráfico de tasks abre no portal.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { Button, Empty, ErrorBox, Field, Input, Loading, Modal, Person, Section, StateLabel, Table, Tabs, TimeAgo, cx, type Column } from '@/components/ui'
import { ado, openExternal, adoList, type IdentityRef } from '@/lib/api'
import { InlineNote } from '../common'
import { errorText } from '../errors'
import { useDefinitionRevisions, useFullDefinition, useVariableGroupsByIds } from './hooks'
import {
  MASK,
  artifactInfo,
  portalDefinitionEditor,
  triggersOnRelease,
  vsrmPath,
  type RCondition,
  type RDef,
  type RDefApproval,
  type RDefEnv,
  type RDefRevision,
  type RDefVariable
} from './model'

type TabKey = 'pipeline' | 'tasks' | 'variables' | 'retention' | 'options' | 'history'

const TABS: { key: TabKey; label: string }[] = [
  { key: 'pipeline', label: 'Pipeline' },
  { key: 'tasks', label: 'Tasks' },
  { key: 'variables', label: 'Variáveis' },
  { key: 'retention', label: 'Retenção' },
  { key: 'options', label: 'Opções' },
  { key: 'history', label: 'Histórico' }
]

const AUTO_APPROVAL: RDefApproval = { rank: 1, isAutomated: true, isNotificationOn: false, id: 0 }

const approversOf = (a?: { approvals?: RDefApproval[] }) => (a?.approvals ?? []).filter((x) => !x.isAutomated)

export function DefinitionEditor({ org, project, definitionId, onClose }: { org: string; project: string; definitionId: number; onClose: () => void }) {
  const qc = useQueryClient()
  const q = useFullDefinition(org, project, definitionId)
  const [tab, setTab] = useState<TabKey>('pipeline')
  const [draft, setDraft] = useState<RDef | null>(null)
  const [note, setNote] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [comment, setComment] = useState('')
  const loadedRev = useRef<string>('')

  // Carrega (ou recarrega após salvar) o rascunho a partir da definição do servidor.
  useEffect(() => {
    if (!q.data) return
    const key = `${q.data.id}:${q.data.revision}`
    if (loadedRev.current === key) return
    loadedRev.current = key
    setDraft(structuredClone(q.data))
  }, [q.data])

  const dirty = useMemo(() => !!draft && !!q.data && JSON.stringify(draft) !== JSON.stringify(q.data), [draft, q.data])

  const update = (fn: (d: RDef) => void) =>
    setDraft((d) => {
      if (!d) return d
      const n = structuredClone(d)
      fn(n)
      return n
    })

  const varNames = Object.keys(draft?.variables ?? {})
  const invalidVars = varNames.some((n) => !n.trim())

  const save = useMutation({
    mutationFn: () => {
      const body = { ...draft!, comment: comment || 'Alterado pelo DevOps Desktop' }
      return ado<RDef>({ org, host: 'vsrm', path: vsrmPath(project, 'definitions'), method: 'PUT', body })
    },
    onSuccess: () => {
      setConfirm(false)
      setComment('')
      setNote({ kind: 'ok', text: 'Definição salva.' })
      qc.invalidateQueries({ queryKey: [org, project, 'releases'] })
    },
    onError: (e) => {
      setConfirm(false)
      setNote({ kind: 'err', text: errorText(e) })
    }
  })

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface px-6 py-2">
        <Button variant="ghost" icon={<AdoIcon name="Back" size={14} />} onClick={onClose}>Voltar às releases</Button>
        <span className="text-xl font-semibold tracking-[-0.02em]">Editar · {draft?.name ?? '…'}</span>
        {draft?.revision !== undefined && <span className="narrow text-[12px] text-muted">revisão {draft.revision}</span>}
        <div className="flex-1" />
        <Button icon={<AdoIcon name="NavigateExternalInline" size={14} />} onClick={() => openExternal(portalDefinitionEditor(org, project, definitionId))}>
          Editor gráfico no portal
        </Button>
        <Button variant="primary" icon={<AdoIcon name="Save" size={14} />} disabled={!dirty || invalidVars} onClick={() => setConfirm(true)}>
          Salvar
        </Button>
      </div>
      <div className="border-b border-border bg-surface px-6">
        <Tabs tabs={TABS} value={tab} onChange={setTab} />
      </div>
      {note && <InlineNote kind={note.kind}>{note.text}</InlineNote>}
      {q.isLoading && <Loading label="Lendo a definição…" />}
      {q.isError && <ErrorBox error={q.error} onRetry={() => q.refetch()} />}
      {draft && (
        <div className="min-h-0 flex-1 overflow-auto p-6">
          {tab === 'pipeline' && <PipelineTab org={org} draft={draft} update={update} />}
          {tab === 'tasks' && <TasksTab org={org} project={project} draft={draft} definitionId={definitionId} />}
          {tab === 'variables' && <VariablesTab org={org} project={project} draft={draft} update={update} />}
          {tab === 'retention' && <RetentionTab draft={draft} />}
          {tab === 'options' && <OptionsTab org={org} project={project} draft={draft} definitionId={definitionId} />}
          {tab === 'history' && <HistoryTab org={org} project={project} definitionId={definitionId} />}
        </div>
      )}

      <Modal
        open={confirm}
        onClose={() => !save.isPending && setConfirm(false)}
        title="Salvar definição"
        width={480}
        footer={
          <>
            <Button onClick={() => setConfirm(false)} disabled={save.isPending}>Cancelar</Button>
            <Button variant="primary" loading={save.isPending} onClick={() => save.mutate()}>Salvar</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-sm">
          <p>Gravar a nova revisão de <b>{draft?.name}</b> na organização (PUT release/definitions). Variáveis secretas deixadas em branco mantêm o valor atual.</p>
          <Field label="Comentário da revisão (opcional)">
            <Input value={comment} onChange={(e) => setComment(e.target.value)} />
          </Field>
        </div>
      </Modal>
    </div>
  )
}

// ---------------------------------------------------------------- Pipeline

type Upd = (fn: (d: RDef) => void) => void

function triggerValue(e: RDefEnv): string {
  const c = e.conditions ?? []
  if (triggersOnRelease(c)) return 'release'
  const st = c.find((x) => x.conditionType === 'environmentState')
  return st ? `stage:${st.name}` : 'manual'
}

function PipelineTab({ org, draft, update }: { org: string; draft: RDef; update: Upd }) {
  const [adding, setAdding] = useState<{ envId: number; kind: 'pre' | 'post' } | null>(null)
  const envs = (draft.environments ?? []).slice().sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
  const cd = (alias: string) => (draft.triggers ?? []).some((t) => t.triggerType === 'artifactSource' && t.artifactAlias === alias)

  const setApprovers = (envId: number, kind: 'pre' | 'post', list: RDefApproval[]) =>
    update((d) => {
      const env = d.environments?.find((x) => x.id === envId)
      if (!env) return
      const slot = { approvals: list.length ? list : [{ ...AUTO_APPROVAL }] }
      const prev = (kind === 'pre' ? env.preDeployApprovals : env.postDeployApprovals) as Record<string, unknown> | undefined
      if (kind === 'pre') env.preDeployApprovals = { ...prev, ...slot }
      else env.postDeployApprovals = { ...prev, ...slot }
    })

  const setTrigger = (envId: number, v: string) =>
    update((d) => {
      const env = d.environments?.find((x) => x.id === envId)
      if (!env) return
      let c: RCondition[] = []
      if (v === 'release') c = [{ name: 'ReleaseStarted', conditionType: 'event', value: '' }]
      else if (v.startsWith('stage:')) c = [{ name: v.slice(6), conditionType: 'environmentState', value: '4' }]
      env.conditions = c
    })

  return (
    <div className="flex flex-col gap-6">
      <Section title="Artefatos">
        {(draft.artifacts ?? []).length === 0 && <div className="px-3 py-3 text-[12px] text-muted">Nenhum artefato.</div>}
        {(draft.artifacts ?? []).map((a) => {
          const i = artifactInfo(a)
          return (
            <div key={a.alias} className="flex items-center gap-4 border-b border-border px-3 py-2 last:border-b-0">
              <span className="w-48 min-w-0 shrink-0 truncate font-semibold">{a.alias}{a.isPrimary && <span className="ml-2 text-[12px] text-muted">Primário</span>}</span>
              <span className="w-24 shrink-0 text-muted">{a.type}</span>
              <span className="min-w-0 flex-1 truncate">{i.source || '—'}</span>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={cd(a.alias)}
                  onChange={(e) =>
                    update((d) => {
                      const rest = (d.triggers ?? []).filter((t) => !(t.triggerType === 'artifactSource' && t.artifactAlias === a.alias))
                      d.triggers = e.target.checked ? [...rest, { triggerType: 'artifactSource', artifactAlias: a.alias, triggerConditions: [] }] : rest
                    })
                  }
                />
                Implantação contínua
              </label>
            </div>
          )
        })}
        {(draft.triggers ?? []).filter((t) => t.triggerType === 'schedule').map((t, k) => (
          <div key={k} className="border-t border-border px-3 py-2 text-sm text-muted">
            Agendamento: {String(t.schedule?.startHours ?? 0).padStart(2, '0')}:{String(t.schedule?.startMinutes ?? 0).padStart(2, '0')} {t.schedule?.timeZoneId ?? ''} (edite no portal)
          </div>
        ))}
      </Section>

      <div className="flex flex-col gap-3">
        {envs.map((e) => (
          <Section key={e.id} title={e.name}>
            <div className="flex flex-col gap-3 px-3 py-3 text-sm">
              <div className="flex items-center gap-3">
                <span className="w-44 shrink-0 text-muted">Gatilho do stage</span>
                <select
                  aria-label={`Gatilho do stage ${e.name}`}
                  className="h-7 rounded-sm border border-field-border bg-field px-2 text-sm focus:border-accent focus:shadow-[0_0_0_3px_var(--color-focus-halo),0_0_0_1px_var(--color-focus)]"
                  value={triggerValue(e)}
                  onChange={(ev) => setTrigger(e.id, ev.target.value)}
                >
                  <option value="release">Após a release</option>
                  {envs.filter((x) => x.id !== e.id).map((x) => (
                    <option key={x.id} value={`stage:${x.name}`}>Após o stage {x.name}</option>
                  ))}
                  <option value="manual">Somente manual</option>
                </select>
              </div>
              {(['pre', 'post'] as const).map((kind) => {
                const list = approversOf(kind === 'pre' ? e.preDeployApprovals : e.postDeployApprovals)
                return (
                  <div key={kind} className="flex items-start gap-3">
                    <span className="w-44 shrink-0 pt-1 text-muted">{kind === 'pre' ? 'Aprovação pré-implantação' : 'Aprovação pós-implantação'}</span>
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      {list.length === 0 && <span className="pt-1 text-muted">Sem aprovação (automática)</span>}
                      {list.map((ap, k) => (
                        <div key={`${ap.approver?.id ?? k}`} className="flex items-center gap-2">
                          <Person identity={ap.approver ? ({ id: ap.approver.id, displayName: ap.approver.displayName, uniqueName: ap.approver.uniqueName } as IdentityRef) : null} size={18} />
                          <button
                            type="button"
                            title="Remover aprovador"
                            aria-label={`Remover aprovador ${ap.approver?.displayName ?? ''}`}
                            className="text-muted hover:text-fail-ink"
                            onClick={() => setApprovers(e.id, kind, list.filter((_, j) => j !== k))}
                          >
                            <AdoIcon name="Delete" size={14} />
                          </button>
                        </div>
                      ))}
                      <div>
                        <Button size="sm" icon={<AdoIcon name="PeopleAdd" size={14} />} onClick={() => setAdding({ envId: e.id, kind })}>Adicionar aprovador</Button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </Section>
        ))}
      </div>

      {adding && (
        <AddApprover
          org={org}
          onClose={() => setAdding(null)}
          onPick={(p) => {
            const env = draft.environments?.find((x) => x.id === adding.envId)
            const cur = approversOf(adding.kind === 'pre' ? env?.preDeployApprovals : env?.postDeployApprovals)
            if (!cur.some((x) => x.approver?.id === p.id)) setApprovers(adding.envId, adding.kind, [...cur, { rank: 1, isAutomated: false, isNotificationOn: false, id: 0, approver: p }])
            setAdding(null)
          }}
        />
      )}
    </div>
  )
}

interface IdentityHit {
  id: string
  providerDisplayName?: string
  properties?: { Account?: { $value?: string } }
}

function AddApprover({ org, onPick, onClose }: { org: string; onPick: (p: { id: string; displayName: string; uniqueName?: string }) => void; onClose: () => void }) {
  const [text, setText] = useState('')
  const [term, setTerm] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setTerm(text.trim()), 350)
    return () => clearTimeout(t)
  }, [text])
  const res = useQuery({
    queryKey: [org, 'releases', 'identities', term],
    enabled: term.length >= 3,
    queryFn: () => adoList<IdentityHit>({ org, host: 'vssps', path: '_apis/identities', query: { searchFilter: 'General', filterValue: term } })
  })
  return (
    <Modal open onClose={onClose} title="Adicionar aprovador" width={460} footer={<Button onClick={onClose}>Cancelar</Button>}>
      <div className="flex flex-col gap-3 text-sm">
        <Field label="Buscar pessoa ou grupo" hint="Digite ao menos 3 letras.">
          <Input autoFocus value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
        {res.isFetching && <Loading label="Buscando…" />}
        {res.isError && <ErrorBox className="mx-0" error={res.error} />}
        {res.data && res.data.length === 0 && <div className="text-muted">Ninguém encontrado.</div>}
        <ul>
          {(res.data ?? []).map((h) => (
            <li key={h.id}>
              <button
                type="button"
                className="flex w-full flex-col px-2 py-1.5 text-left hover:bg-fill"
                onClick={() => onPick({ id: h.id, displayName: h.providerDisplayName ?? h.id, uniqueName: h.properties?.Account?.$value })}
              >
                <span>{h.providerDisplayName ?? h.id}</span>
                <span className="text-[12px] text-muted">{h.properties?.Account?.$value}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  )
}

// ---------------------------------------------------------------- Tasks

const SENSITIVE = /(password|secret|token|key|pat|credential)/i

function TasksTab({ org, project, draft, definitionId }: { org: string; project: string; draft: RDef; definitionId: number }) {
  const envs = (draft.environments ?? []).slice().sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
  return (
    <div className="flex flex-col gap-4">
      <InlineNote kind="ok">
        Leitura. Para editar jobs e tasks use o editor gráfico:{' '}
        <button type="button" className="text-link hover:text-link-hover hover:underline" onClick={() => openExternal(portalDefinitionEditor(org, project, definitionId))}>abrir no portal</button>
      </InlineNote>
      {envs.map((e) => (
        <Section key={e.id} title={e.name}>
          {(e.deployPhases ?? []).length === 0 && <div className="px-3 py-3 text-[12px] text-muted">Sem jobs neste stage.</div>}
          {(e.deployPhases ?? []).map((ph, pi) => (
            <div key={pi} className="border-b border-border last:border-b-0">
              <div className="bg-surface-2 px-3 py-1.5 text-sm font-semibold">
                {ph.name} <span className="font-normal text-muted">· {ph.phaseType === 2 ? 'Grupo de implantação' : ph.phaseType === 4 ? 'Sem agente' : 'Agent job'}</span>
              </div>
              {(ph.workflowTasks ?? []).map((t, ti) => (
                <details key={ti} className="border-t border-border px-3 py-1.5">
                  <summary className="flex cursor-pointer items-center gap-2 text-sm">
                    <span className={cx('truncate', t.enabled === false && 'text-muted line-through')}>{t.name}</span>
                    <span className="narrow text-[12px] text-muted">v{t.version}</span>
                    {t.enabled === false && <span className="text-[12px] font-semibold text-muted">Desabilitada</span>}
                  </summary>
                  <table className="mt-1 mb-2 w-full text-[12px]">
                    <tbody>
                      {Object.entries(t.inputs ?? {}).map(([k, v]) => (
                        <tr key={k} className="border-t border-grid-line align-top">
                          <td className="w-56 py-1 pr-3 text-muted">{k}</td>
                          <td className="py-1 font-mono break-all whitespace-pre-wrap">{SENSITIVE.test(k) ? MASK : String(v)}</td>
                        </tr>
                      ))}
                      {t.condition && (
                        <tr className="border-t border-grid-line"><td className="py-1 pr-3 text-muted">Condição</td><td className="py-1 font-mono">{t.condition}</td></tr>
                      )}
                    </tbody>
                  </table>
                </details>
              ))}
              {(ph.workflowTasks ?? []).length === 0 && <div className="px-3 py-2 text-[12px] text-muted">Sem tasks.</div>}
            </div>
          ))}
        </Section>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------- Variáveis

function VariablesTab({ org, project, draft, update }: { org: string; project: string; draft: RDef; update: Upd }) {
  const entries = Object.entries(draft.variables ?? {})
  const groups = useVariableGroupsByIds(org, project, draft.variableGroups ?? [])

  const setVar = (name: string, patch: Partial<RDefVariable>) =>
    update((d) => {
      d.variables = { ...d.variables, [name]: { ...d.variables?.[name], ...patch } }
    })
  const rename = (from: string, to: string) =>
    update((d) => {
      const out: Record<string, RDefVariable> = {}
      for (const [k, v] of Object.entries(d.variables ?? {})) out[k === from ? to : k] = v
      d.variables = out
    })
  const add = () =>
    update((d) => {
      let n = 'NovaVariavel'
      let i = 1
      while (d.variables && n in d.variables) n = `NovaVariavel${i++}`
      d.variables = { ...d.variables, [n]: { value: '', isSecret: false, allowOverride: true } }
    })
  const remove = (name: string) =>
    update((d) => {
      const out = { ...d.variables }
      delete out[name]
      d.variables = out
    })

  const dup = (n: string) => entries.filter(([k]) => k === n).length > 1

  return (
    <div className="flex flex-col gap-6">
      <Section title="Variáveis do pipeline" actions={<Button size="sm" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={add}>Adicionar</Button>}>
        <table className="w-full text-sm">
          <thead>
            <tr className="colhead border-b border-grid-line text-left">
              <th className="px-3 py-1.5">Nome</th>
              <th className="px-3 py-1.5">Valor</th>
              <th className="w-24 px-3 py-1.5">Secreta</th>
              <th className="w-44 px-3 py-1.5">Alterável ao criar release</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {entries.length === 0 && (
              <tr><td colSpan={5} className="px-3 py-3 text-[12px] text-muted">Nenhuma variável de pipeline.</td></tr>
            )}
            {entries.map(([name, v]) => (
              <tr key={name} className="border-b border-grid-line">
                <td className="px-3 py-1">
                  <Input aria-label="Nome da variável" value={name} onChange={(e) => rename(name, e.target.value)} className={cx(dup(name) && 'border-zone-fail')} />
                </td>
                <td className="px-3 py-1">
                  <Input
                    aria-label={`Valor de ${name}`}
                    type={v.isSecret ? 'password' : 'text'}
                    value={v.value ?? ''}
                    placeholder={v.isSecret ? 'vazio mantém o valor atual' : ''}
                    onChange={(e) => setVar(name, { value: e.target.value })}
                  />
                </td>
                <td className="px-3 py-1"><input type="checkbox" aria-label={`${name} é secreta`} checked={!!v.isSecret} onChange={(e) => setVar(name, { isSecret: e.target.checked })} /></td>
                <td className="px-3 py-1"><input type="checkbox" aria-label={`${name} alterável`} checked={v.allowOverride !== false} onChange={(e) => setVar(name, { allowOverride: e.target.checked })} /></td>
                <td className="px-1 py-1">
                  <button type="button" title="Remover variável" aria-label={`Remover ${name}`} className="text-muted hover:text-fail-ink" onClick={() => remove(name)}>
                    <AdoIcon name="Delete" size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {entries.some(([k]) => !k.trim() || dup(k)) && <div className="px-3 py-2 text-[12px] text-fail-ink">Nomes de variável não podem ficar vazios nem repetidos.</div>}
      </Section>

      <Section title="Grupos de variáveis vinculados">
        {(draft.variableGroups ?? []).length === 0 && <div className="px-3 py-3 text-[12px] text-muted">Nenhum grupo vinculado.</div>}
        {groups.isLoading && <Loading label="Lendo grupos…" />}
        {groups.isError && <ErrorBox error={groups.error} />}
        {(groups.data ?? []).map((g) => (
          <div key={g.id} className="border-b border-border px-3 py-2 last:border-b-0">
            <div className="font-semibold">{g.name}</div>
            <div className="text-[12px] text-muted">
              {Object.entries(g.variables ?? {}).map(([k, v]) => `${k}${v.isSecret ? ' (secreta)' : ''}`).join(' · ') || 'Sem variáveis'}
            </div>
          </div>
        ))}
        <div className="px-3 py-2 text-[12px] text-muted">Os vínculos com grupos são alterados no portal.</div>
      </Section>

      <Section title="Variáveis por stage (leitura)">
        {(draft.environments ?? []).map((e) => (
          <div key={e.id} className="border-b border-border px-3 py-2 last:border-b-0">
            <div className="font-semibold">{e.name}</div>
            <div className="text-[12px] text-muted">
              {Object.entries(e.variables ?? {}).map(([k, v]) => `${k}=${v.isSecret ? MASK : (v.value ?? '')}`).join(' · ') || 'Sem variáveis'}
            </div>
          </div>
        ))}
      </Section>
    </div>
  )
}

// ---------------------------------------------------------------- Retenção e Opções

function RetentionTab({ draft }: { draft: RDef }) {
  return (
    <Section title="Política de retenção por stage (leitura)">
      <table className="w-full text-sm">
        <thead>
          <tr className="colhead border-b border-grid-line text-left">
            <th className="px-3 py-1.5">Stage</th>
            <th className="px-3 py-1.5">Dias para manter</th>
            <th className="px-3 py-1.5">Releases a manter</th>
            <th className="px-3 py-1.5">Reter build</th>
          </tr>
        </thead>
        <tbody>
          {(draft.environments ?? []).map((e) => (
            <tr key={e.id} className="border-b border-grid-line">
              <td className="px-3 py-1.5 font-semibold">{e.name}</td>
              <td className="px-3 py-1.5">{e.retentionPolicy?.daysToKeep ?? '—'}</td>
              <td className="px-3 py-1.5">{e.retentionPolicy?.releasesToKeep ?? '—'}</td>
              <td className="px-3 py-1.5">{e.retentionPolicy?.retainBuild === undefined ? '—' : e.retentionPolicy.retainBuild ? 'Sim' : 'Não'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  )
}

function OptionsTab({ org, project, draft, definitionId }: { org: string; project: string; draft: RDef; definitionId: number }) {
  const rows: [string, React.ReactNode][] = [
    ['Nome', draft.name],
    ['Pasta', draft.path],
    ['Descrição', draft.description || '—'],
    ['Formato do nome da release', draft.releaseNameFormat || '—'],
    ['Tags', (draft.tags ?? []).join(', ') || '—'],
    ['Origem', draft.source || '—'],
    ['Criada', draft.createdOn ? <span>{draft.createdBy?.displayName} · <TimeAgo date={draft.createdOn} /></span> : '—'],
    ['Modificada', draft.modifiedOn ? <span>{draft.modifiedBy?.displayName} · <TimeAgo date={draft.modifiedOn} /></span> : '—'],
    ['Último comentário', draft.comment || '—']
  ]
  return (
    <Section title="Opções da definição (leitura)">
      <dl>
        {rows.map(([k, v]) => (
          <div key={k} className="flex gap-4 border-b border-border px-3 py-1.5 text-sm last:border-b-0">
            <dt className="w-56 shrink-0 text-muted">{k}</dt>
            <dd className="min-w-0 flex-1 break-words">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="border-t border-border px-3 py-2">
        <Button size="sm" icon={<AdoIcon name="NavigateExternalInline" size={14} />} onClick={() => openExternal(portalDefinitionEditor(org, project, definitionId))}>Alterar opções no portal</Button>
      </div>
    </Section>
  )
}

function HistoryTab({ org, project, definitionId }: { org: string; project: string; definitionId: number }) {
  const q = useDefinitionRevisions(org, project, definitionId)
  const rows = (q.data ?? []).slice().sort((a, b) => b.revision - a.revision)
  const cols: Column<RDefRevision>[] = [
    { key: 'rev', header: 'Revisão', width: 90, render: (r) => <span className="narrow font-semibold">{r.revision}</span> },
    { key: 'type', header: 'Alteração', width: 130, render: (r) => <StateLabel zone={r.changeType === 'delete' ? 'fail' : r.changeType === 'add' ? 'done' : 'progress'}>{r.changeType === 'add' ? 'Criada' : r.changeType === 'delete' ? 'Excluída' : 'Atualizada'}</StateLabel> },
    { key: 'by', header: 'Por', width: 220, render: (r) => <Person identity={r.changedBy ?? null} size={18} /> },
    { key: 'when', header: 'Quando', width: 140, render: (r) => <span className="text-[12px] text-muted"><TimeAgo date={r.changedDate} /></span> },
    { key: 'comment', header: 'Comentário', render: (r) => <span className="truncate">{r.comment || '—'}</span> }
  ]
  if (q.isLoading) return <Loading label="Carregando histórico…" />
  if (q.isError) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />
  if (!rows.length) return <Empty title="Sem histórico de revisões" />
  return <Table persistKey="pipelines.releases.defhistory" rows={rows} rowKey={(r) => r.revision} columns={cols} />
}
