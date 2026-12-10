import { useMemo, useState, type MutableRefObject } from 'react'
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { ado, seg } from '@/lib/api'
import { isMe, useMe } from '@/lib/context'
import { Badge, Button, Empty, ErrorBox, IdCell, Input, Loading, Modal, Person, Select, SidePanel, Standings, StateLabel, Table, Toolbar, ToolbarGroup, formatDate, type Column } from '@/components/ui'
import { asIdentity, fetchWorkItems, patchWorkItem, runWiql, typeIcon, useStateZones, wiKey, type WiqlResult, type WorkItem } from '../lib'
import { WorkItemForm } from '../WorkItemForm'
import { useClassPaths, usePeople, useTypeInfo, type RelType } from './hooks'
import { csvEscape, downloadText } from './model'

export type PanelMode = 'right' | 'bottom' | 'off'
export interface RunData {
  items: WorkItem[]
  cols: { referenceName: string; name: string }[]
  relations?: WiqlResult['workItemRelations']
  queryType: string
}
export interface Row {
  key: string
  wi: WorkItem
  depth: number
  rel?: string | null
  kids: number
}
type Sort = { key: string; dir: 'asc' | 'desc' } | null

const ESSENTIAL = ['System.Id', 'System.WorkItemType', 'System.State', 'System.AssignedTo', 'System.Title']

export function useRunQuery(org: string, project: string, ran: string | null, extra: string[]) {
  return useQuery({
    queryKey: [...wiKey(org, project), 'query-run', ran, extra.join(',')],
    enabled: ran !== null,
    queryFn: async (): Promise<RunData> => {
      const r = await runWiql(org, project, ran!, 500)
      const ids = [...new Set(r.workItemRelations ? r.workItemRelations.flatMap((x) => [x.source?.id, x.target?.id]).filter((x): x is number => !!x) : (r.workItems ?? []).map((w) => w.id))]
      const cols = r.columns ?? []
      const fields = [...new Set([...ESSENTIAL, ...cols.map((c) => c.referenceName), ...extra])]
      const items = await fetchWorkItems(org, project, ids, fields)
      return { items, cols, relations: r.workItemRelations, queryType: r.queryType ?? (r.workItemRelations ? 'tree' : 'flat') }
    }
  })
}

export const fieldText = (v: unknown): string => {
  if (v === null || v === undefined) return ''
  if (typeof v === 'object') {
    const o = v as { displayName?: string }
    return o.displayName ?? JSON.stringify(v)
  }
  return String(v)
}

const sortVal = (w: WorkItem, key: string): string | number => {
  if (key === 'System.Id') return w.id
  const v = w.fields[key]
  if (typeof v === 'number') return v
  return fieldText(v)
}
const cmp = (a: string | number, b: string | number) => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'pt-BR', { numeric: true }))

export function buildRows(d: RunData, sort: Sort, collapsed: Set<string>): Row[] {
  const byId = new Map(d.items.map((w) => [w.id, w] as const))
  const order = <T,>(arr: T[], get: (t: T) => WorkItem | undefined): T[] => {
    if (!sort) return arr
    return [...arr].sort((x, y) => {
      const a = get(x)
      const b = get(y)
      if (!a || !b) return 0
      const r = cmp(sortVal(a, sort.key), sortVal(b, sort.key))
      return sort.dir === 'asc' ? r : -r
    })
  }
  if (!d.relations) return order(d.items, (w) => w).map((w) => ({ key: String(w.id), wi: w, depth: 0, kids: 0 }))
  const kids = new Map<number, { id: number; rel: string | null }[]>()
  let roots: number[] = []
  const seen = new Set<number>()
  for (const r of d.relations) {
    if (!r.target) continue
    if (!r.source) roots.push(r.target.id)
    else {
      const l = kids.get(r.source.id) ?? []
      l.push({ id: r.target.id, rel: r.rel ?? null })
      kids.set(r.source.id, l)
    }
  }
  if (!roots.length) roots = [...kids.keys()]
  const rows: Row[] = []
  const walk = (id: number, depth: number, rel: string | null, parent: string, path: Set<number>) => {
    const wi = byId.get(id)
    if (!wi) return
    const key = parent + '/' + id
    const ch = kids.get(id) ?? []
    rows.push({ key, wi, depth, rel, kids: ch.length })
    if (collapsed.has(key) || path.has(id)) return
    const next = new Set(path).add(id)
    for (const c of order(ch, (x) => byId.get(x.id))) walk(c.id, depth + 1, c.rel, key, next)
  }
  for (const id of order([...new Set(roots)], (x) => byId.get(x))) {
    if (seen.has(id) && false) continue
    seen.add(id)
    walk(id, 0, null, '', new Set())
  }
  return rows
}

export function exportCsv(rows: Row[], cols: RunData['cols'], name: string) {
  const head = cols.map((c) => csvEscape(c.name)).join(';')
  const body = rows.map((r) => cols.map((c) => csvEscape(c.referenceName === 'System.Id' ? r.wi.id : fieldText(r.wi.fields[c.referenceName]))).join(';'))
  downloadText(name.replace(/[^\w\-]+/g, '_') + '.csv', [head, ...body].join('\r\n'))
}

function Cell({ w, refName, zones }: { w: WorkItem; refName: string; zones: ReturnType<typeof useStateZones> }) {
  const v = w.fields[refName]
  if (refName === 'System.Title') {
    const t = typeIcon(w.fields['System.WorkItemType'])
    return (
      <span className="flex min-w-0 items-center gap-2">
        <AdoIcon name={t.icon} size={14} className="shrink-0" style={{ color: t.color }} />
        <span className="truncate">{String(v ?? '')}</span>
      </span>
    )
  }
  if (refName === 'System.State') return <StateLabel zone={zones.zone(w.fields['System.WorkItemType'], v)}>{String(v ?? '')}</StateLabel>
  if (refName === 'System.WorkItemType') {
    const t = typeIcon(String(v ?? ''))
    return (
      <span className="flex items-center gap-1.5">
        <AdoIcon name={t.icon} size={14} style={{ color: t.color }} />
        {String(v ?? '')}
      </span>
    )
  }
  if (v && typeof v === 'object') {
    const id = asIdentity(v)
    return id ? <Person identity={id} /> : <span>{fieldText(v)}</span>
  }
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return <span>{formatDate(v)}</span>
  if (refName === 'System.Tags' && typeof v === 'string' && v) {
    return (
      <span className="flex flex-wrap gap-1">
        {v.split(';').map((t) => (
          <Badge key={t}>{t.trim()}</Badge>
        ))}
      </span>
    )
  }
  return <span className="truncate">{v === undefined || v === null ? '' : String(v)}</span>
}

type BatchKind = 'assign' | 'state' | 'iteration'

export function ResultsView({
  org,
  project,
  run,
  ran,
  relTypes,
  panel,
  onPanel,
  exportRef,
  initialSort
}: {
  org: string
  project: string
  run: UseQueryResult<RunData>
  ran: string | null
  relTypes: RelType[]
  panel: PanelMode
  onPanel: (p: PanelMode) => void
  exportRef: MutableRefObject<(() => void) | null>
  initialSort?: Sort
}) {
  const qc = useQueryClient()
  const me = useMe(org)
  const [sort, setSort] = useState<Sort>(initialSort ?? null)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [sel, setSel] = useState<Set<number>>(new Set())
  const [focus, setFocus] = useState<string | null>(null)
  const [stateF, setStateF] = useState<string | null>(null)
  const [mineOnly, setMineOnly] = useState(false)
  const [batch, setBatch] = useState<BatchKind | null>(null)
  const [batchVal, setBatchVal] = useState('')
  const [batchErr, setBatchErr] = useState<string | null>(null)
  const data = run.data
  const zones = useStateZones(org, project, [...new Set((data?.items ?? []).map((w) => w.fields['System.WorkItemType'] as string | undefined))])
  const people = usePeople(org, project)
  const iterations = useClassPaths(org, project, 'Iterations')
  const typeInfo = useTypeInfo(org, project)
  const relName = (r?: string | null) => (r ? relTypes.find((x) => x.referenceName === r)?.name ?? r.split('.').pop() ?? r : '')

  const allRows = useMemo(() => (data ? buildRows(data, sort, collapsed) : []), [data, sort, collapsed])
  const mine = (w: WorkItem) => isMe(me as never, asIdentity(w.fields['System.AssignedTo']) as never)
  const rows = allRows.filter((r) => (!stateF || r.wi.fields['System.State'] === stateF) && (!mineOnly || mine(r.wi)))
  const stateCounts = useMemo(() => {
    const m = new Map<string, { zone: ReturnType<typeof zones.zone>; count: number }>()
    for (const w of new Map((data?.items ?? []).map((x) => [x.id, x])).values()) {
      const s = String(w.fields['System.State'] ?? '')
      const cur = m.get(s) ?? { zone: zones.zone(w.fields['System.WorkItemType'], s), count: 0 }
      cur.count++
      m.set(s, cur)
    }
    return [...m.entries()].map(([key, v]) => ({ key, label: key, zone: v.zone, count: v.count }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, zones.loading])

  exportRef.current = data ? () => exportCsv(allRows, [...(data.cols.some((c) => c.referenceName === 'System.Id') ? [] : [{ referenceName: 'System.Id', name: 'ID' }]), ...data.cols], 'query') : null

  const toggleSort = (key: string) => setSort((s) => (s?.key === key ? (s.dir === 'asc' ? { key, dir: 'desc' } : null) : { key, dir: 'asc' }))
  const hier = !!data?.relations
  const focusRow = rows.find((r) => r.key === focus) ?? allRows.find((r) => r.key === focus)
  const selIds = [...sel]
  const stateOptions = useMemo(() => {
    const types = new Set((data?.items ?? []).filter((w) => sel.has(w.id)).map((w) => String(w.fields['System.WorkItemType'])))
    const all = [...types].map((t) => typeInfo.statesOf(t).map((s) => s.name))
    return all.length ? all.reduce((a, b) => a.filter((x) => b.includes(x))) : []
  }, [data, sel, typeInfo])

  const doBatch = useMutation({
    mutationFn: async () => {
      const errors: string[] = []
      for (const id of selIds) {
        try {
          if (batch === 'assign') await patchWorkItem(org, project, id, [{ op: 'add', path: '/fields/System.AssignedTo', value: batchVal }])
          else if (batch === 'state') await patchWorkItem(org, project, id, [{ op: 'add', path: '/fields/System.State', value: batchVal }])
          else if (batch === 'iteration') await patchWorkItem(org, project, id, [{ op: 'add', path: '/fields/System.IterationPath', value: batchVal }])
        } catch (e) {
          errors.push('#' + id + ': ' + (e instanceof Error ? e.message : String(e)))
        }
      }
      if (errors.length) throw new Error(errors.join('\n'))
    },
    onSuccess: () => {
      setBatch(null)
      setBatchErr(null)
      setSel(new Set())
      run.refetch()
      qc.invalidateQueries({ queryKey: wiKey(org, project) })
    },
    onError: (e) => {
      setBatchErr(e instanceof Error ? e.message : String(e))
      run.refetch()
    }
  })
  const doDelete = useMutation({
    mutationFn: async () => {
      for (const id of selIds) await ado({ org, path: seg(project) + '/_apis/wit/workitems/' + id, method: 'DELETE' })
    },
    onSuccess: () => {
      setSel(new Set())
      setFocus(null)
      run.refetch()
    },
    onError: (e) => setBatchErr(e instanceof Error ? e.message : String(e))
  })

  const header = (key: string, label: string) => (
    <button type="button" className="inline-flex items-center gap-1 hover:text-fg" onClick={() => toggleSort(key)}>
      {label}
      {sort?.key === key && (sort.dir === 'asc' ? <AdoIcon name="ChevronDown" size={12} className="rotate-180" /> : <AdoIcon name="ChevronDown" size={12} />)}
    </button>
  )
  const allSelected = rows.length > 0 && rows.every((r) => sel.has(r.wi.id))
  const columns: Column<Row>[] = [
    {
      key: '__sel',
      width: 40,
      header: <input type="checkbox" aria-label="Selecionar todos" checked={allSelected} onChange={(e) => setSel(e.target.checked ? new Set(rows.map((r) => r.wi.id)) : new Set())} />,
      render: (r) => <input type="checkbox" aria-label={'Selecionar #' + r.wi.id} checked={sel.has(r.wi.id)} onClick={(e) => e.stopPropagation()} onChange={() => setSel((p) => (p.has(r.wi.id) ? new Set([...p].filter((x) => x !== r.wi.id)) : new Set([...p, r.wi.id])))} />
    },
    {
      key: 'System.Id',
      header: header('System.Id', 'ID'),
      width: hier ? 130 : 90,
      align: 'right',
      render: (r) => (
        <span className="flex items-center justify-end gap-1" style={{ paddingLeft: r.depth * 14 }}>
          {r.kids > 0 ? (
            <button
              type="button"
              aria-label={collapsed.has(r.key) ? 'Expandir' : 'Recolher'}
              className="text-muted hover:text-fg"
              onClick={(e) => {
                e.stopPropagation()
                setCollapsed((p) => (p.has(r.key) ? new Set([...p].filter((x) => x !== r.key)) : new Set([...p, r.key])))
              }}
            >
              {collapsed.has(r.key) ? <AdoIcon name="ChevronRight" size={14} /> : <AdoIcon name="ChevronDown" size={14} />}
            </button>
          ) : (
            hier && <span className="inline-block w-3.5" />
          )}
          <IdCell>#{r.wi.id}</IdCell>
        </span>
      )
    },
    ...(data?.cols ?? [])
      .filter((c) => c.referenceName !== 'System.Id')
      .map<Column<Row>>((c) => ({
        key: c.referenceName,
        header: header(c.referenceName, c.name),
        width: c.referenceName === 'System.Title' ? 360 : undefined,
        render: (r) => <Cell w={r.wi} refName={c.referenceName} zones={zones} />
      })),
    ...(data?.queryType === 'oneHop' ? [{ key: '__link', header: 'Tipo de link', width: 160, render: (r: Row) => <span className="text-muted">{relName(r.rel)}</span> }] : [])
  ]

  // Com a coluna Estado na tabela, o estado já aparece na linha: sem bolinha extra
  const hasStateCol = !!data?.cols.some((c) => c.referenceName === 'System.State')

  const form = focusRow ? <WorkItemForm key={focusRow.wi.id} org={org} project={project} id={focusRow.wi.id} onOpen={(n) => setFocus(String(n))} onDeleted={() => (setFocus(null), run.refetch())} /> : null

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Toolbar>
        {run.isFetching && <Loading label="Executando…" />}
        {/* Contadores direto na Toolbar: ocupam uma linha própria que quebra; o resto fica na linha de baixo */}
        {data && <Standings items={stateCounts} value={stateF} onSelect={(k) => setStateF(k)} />}
        {data && (
          <ToolbarGroup wrap>
            <span className="text-[12px] font-semibold text-fg" aria-live="polite">
              {rows.length} {rows.length === 1 ? 'item' : 'itens'}
            </span>
            <span className="h-5 w-px bg-border" />
            <button type="button" aria-pressed={mineOnly} onClick={() => setMineOnly((v) => !v)} className={'h-8 rounded-sm px-2 text-[12px] ' + (mineOnly ? 'bg-tint font-semibold text-fg' : 'text-muted hover:bg-fill')}>
              Atribuídos a mim
            </button>
            {data.queryType !== 'flat' && <span className="text-[12px] text-muted">{data.queryType === 'tree' ? 'Árvore de work items' : 'Work items e links diretos'}</span>}
          </ToolbarGroup>
        )}
        <ToolbarGroup end wrap>
          <span className="text-[12px] text-muted">Painel de triagem</span>
          <Button variant={panel === 'right' ? 'primary' : 'default'} title="Formulário à direita" icon={<AdoIcon name="DockRight" size={16} />} onClick={() => onPanel('right')} />
          <Button variant={panel === 'bottom' ? 'primary' : 'default'} title="Formulário embaixo" icon={<AdoIcon name="PanelBottom" size={16} />} onClick={() => onPanel('bottom')} />
          <Button variant={panel === 'off' ? 'primary' : 'default'} title="Ocultar painel" icon={<AdoIcon name="PanelRightContract" size={16} />} onClick={() => onPanel('off')} />
        </ToolbarGroup>
      </Toolbar>
      {sel.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface-2 px-3 py-1.5">
          <span className="text-[12px] font-semibold">{sel.size} selecionado(s)</span>
          <Button icon={<AdoIcon name="Person" size={16} />} onClick={() => (setBatchVal(''), setBatchErr(null), setBatch('assign'))}>
            Atribuir a
          </Button>
          <Button icon={<AdoIcon name="Flag" size={16} />} onClick={() => (setBatchVal(stateOptions[0] ?? ''), setBatchErr(null), setBatch('state'))}>
            Mudar estado
          </Button>
          <Button icon={<AdoIcon name="CalendarRange" size={16} />} onClick={() => (setBatchVal(iterations.data?.[0] ?? ''), setBatchErr(null), setBatch('iteration'))}>
            Mover para iteração
          </Button>
          <Button variant="danger" icon={<AdoIcon name="Delete" size={16} />} loading={doDelete.isPending} onClick={() => window.confirm('Excluir ' + sel.size + ' work item(s)? Eles vão para a lixeira da organização.') && doDelete.mutate()}>
            Excluir
          </Button>
          <Button variant="ghost" icon={<AdoIcon name="Cancel" size={16} />} onClick={() => setSel(new Set())}>
            Limpar seleção
          </Button>
        </div>
      )}
      {doDelete.isError && <ErrorBox error={doDelete.error} />}
      <div className={'flex min-h-0 flex-1 ' + (panel === 'bottom' ? 'flex-col' : 'flex-row')}>
        <div className="min-h-0 min-w-0 flex-1 overflow-auto">
          {ran === null ? (
            <Empty title="Execute a query para ver os resultados" />
          ) : run.isError ? (
            <ErrorBox error={run.error} onRetry={() => run.refetch()} />
          ) : run.isLoading ? (
            <Loading label="Executando a query…" />
          ) : data && rows.length === 0 ? (
            <Empty title="Nenhum resultado" />
          ) : data ? (
            <Table persistKey="boards.queries.results" rows={rows} columns={columns} rowKey={(r) => r.key} selectedKey={focus} onRowClick={(r) => setFocus(r.key)} zone={hasStateCol ? undefined : (r) => zones.zone(r.wi.fields['System.WorkItemType'], r.wi.fields['System.State'])} mine={(r) => mine(r.wi)} />
          ) : null}
        </div>
        {panel !== 'off' && (
          <div className={'flex min-h-0 shrink-0 flex-col overflow-hidden bg-surface ' + (panel === 'right' ? 'w-[460px] border-l border-border' : 'h-[45%] border-t border-border')}>
            {form ? (
              <div className="min-h-0 flex-1 overflow-auto">{form}</div>
            ) : (
              <Empty title="Selecione um item para triagem" />
            )}
          </div>
        )}
      </div>
      {panel === 'off' && (
        <SidePanel open={!!focusRow} onClose={() => setFocus(null)} title={focusRow ? '#' + focusRow.wi.id : ''}>
          {form}
        </SidePanel>
      )}
      <Modal
        open={batch !== null}
        onClose={() => setBatch(null)}
        title={batch === 'assign' ? 'Atribuir a' : batch === 'state' ? 'Mudar estado' : 'Mover para iteração'}
        width={440}
        footer={
          <>
            <Button onClick={() => setBatch(null)}>Cancelar</Button>
            <Button variant="primary" loading={doBatch.isPending} disabled={batch !== 'assign' && !batchVal} onClick={() => doBatch.mutate()}>
              Aplicar a {sel.size} item(ns)
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-2">
          {batch === 'assign' && (
            <>
              <Input list="q-batch-people" autoFocus value={batchVal} onChange={(e) => setBatchVal(e.target.value)} placeholder="Nome ou e-mail (vazio remove a atribuição)" aria-label="Pessoa" />
              <datalist id="q-batch-people">
                {(people.data ?? []).map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </>
          )}
          {batch === 'state' && (
            <Select value={batchVal} onChange={(e) => setBatchVal(e.target.value)} aria-label="Estado">
              {stateOptions.length === 0 && <option value="">Sem estado em comum entre os tipos selecionados</option>}
              {stateOptions.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          )}
          {batch === 'iteration' && (
            <Select value={batchVal} onChange={(e) => setBatchVal(e.target.value)} aria-label="Iteração">
              {(iterations.data ?? []).map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          )}
          {batchErr && <ErrorBox error={batchErr} />}
        </div>
      </Modal>
    </div>
  )
}
