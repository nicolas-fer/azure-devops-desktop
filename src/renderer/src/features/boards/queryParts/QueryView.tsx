import { useMemo, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Columns3, Copy, Play, Save, SaveAll } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
import { ado, openExternal, seg, webUrl } from '@/lib/api'
import { CodeEditor } from '@/components/CodeEditor'
import { Button, ErrorBox, ExternalButton, Field, Input, Modal, PageHeader, Select, Tabs, Toolbar } from '@/components/ui'
import { ChartsView, chartFields } from './Charts'
import { ColumnOptions } from './ColumnOptions'
import { flattenTree, queryTreeKey, useClassPaths, useFieldsInfo, usePeople, useRelationTypes, useTypeInfo, type QNode } from './hooks'
import { buildWiql, chartKey, parseWiql, readCharts, writeCharts, type ChartDef, type QueryDef, type SortSpec } from './model'
import { ResultsView, useRunQuery, type PanelMode } from './Results'
import { VisualEditor, type Suggest } from './VisualEditor'

export type QueryTab = 'results' | 'editor' | 'charts'
export interface OpenQuery {
  node: QNode | null
  wiql: string
  tab: QueryTab
  autoRun: boolean
  nonce: number
}

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function QueryView({ org, project, initial, tree, isFav, onToggleFav, onBack, onNodeChange, onDeleted }: { org: string; project: string; initial: OpenQuery; tree: QNode[]; isFav: (id: string) => boolean; onToggleFav: (id: string) => void; onBack: () => void; onNodeChange: (n: QNode) => void; onDeleted: () => void }) {
  const qc = useQueryClient()
  const [node, setNode] = useState<QNode | null>(initial.node)
  const [wiql, setWiql] = useState(initial.wiql)
  const [savedWiql, setSavedWiql] = useState(initial.wiql)
  const [def, setDef] = useState<QueryDef | null>(() => parseWiql(initial.wiql))
  const [mode, setMode] = useState<'visual' | 'text'>(() => (parseWiql(initial.wiql) ? 'visual' : 'text'))
  const [tab, setTab] = useState<QueryTab>(initial.tab)
  const [ran, setRan] = useState<string | null>(initial.autoRun ? initial.wiql : null)
  const [panel, setPanel] = useState<PanelMode>('right')
  const [dialog, setDialog] = useState<null | 'saveAs' | 'rename' | 'columns'>(null)
  const [dialogName, setDialogName] = useState('')
  const [folder, setFolder] = useState('Shared Queries')
  const [err, setErr] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const exportRef = useRef<(() => void) | null>(null)
  const ckey = chartKey(org, project, node?.id ?? null)
  const [charts, setCharts] = useState<ChartDef[]>(() => readCharts(chartKey(org, project, initial.node?.id ?? null)))

  const fields = useFieldsInfo(org, project)
  const rel = useRelationTypes(org)
  const typeInfo = useTypeInfo(org, project)
  const people = usePeople(org, project)
  const areas = useClassPaths(org, project, 'Areas')
  const iterations = useClassPaths(org, project, 'Iterations')
  const suggest: Suggest = { states: typeInfo.states, types: typeInfo.types, people: people.data ?? [], areas: areas.data ?? [], iterations: iterations.data ?? [] }
  const run = useRunQuery(org, project, ran, chartFields(charts))
  const dirty = wiql !== savedWiql
  const folders = useMemo(() => flattenTree(tree, true).filter((n) => n.isFolder), [tree])

  const changeDef = (d: QueryDef) => {
    setDef(d)
    setWiql(buildWiql(d, fields.map))
  }
  const changeText = (t: string) => {
    setWiql(t)
    setDef(parseWiql(t))
  }
  const execute = () => {
    if (!wiql.trim()) return
    setTab('results')
    if (ran === wiql) run.refetch()
    else setRan(wiql)
  }
  const revert = () => {
    setWiql(savedWiql)
    setDef(parseWiql(savedWiql))
    setErr(null)
  }
  const changeCharts = (c: ChartDef[]) => {
    setCharts(c)
    writeCharts(ckey, c)
  }
  const refreshTree = () => qc.invalidateQueries({ queryKey: queryTreeKey(org, project) })

  const save = useMutation({
    mutationFn: () => ado({ org, path: seg(project) + '/_apis/wit/queries/' + node!.id, method: 'PATCH', body: { wiql } }),
    onSuccess: () => {
      setSavedWiql(wiql)
      setErr(null)
      refreshTree()
    },
    onError: (e) => setErr(errMsg(e))
  })
  const saveAs = useMutation({
    mutationFn: (name: string) => ado<QNode>({ org, path: seg(project) + '/_apis/wit/queries/' + encodeURIComponent(folder), method: 'POST', body: { name, wiql, isFolder: false } }),
    onSuccess: (q) => {
      setDialog(null)
      setErr(null)
      const prev = readCharts(ckey)
      setNode(q)
      setSavedWiql(wiql)
      if (prev.length) writeCharts(chartKey(org, project, q.id), prev)
      onNodeChange(q)
      refreshTree()
    },
    onError: (e) => setErr(errMsg(e))
  })
  const rename = useMutation({
    mutationFn: (name: string) => ado<QNode>({ org, path: seg(project) + '/_apis/wit/queries/' + node!.id, method: 'PATCH', body: { name } }),
    onSuccess: (_r, name) => {
      setDialog(null)
      setErr(null)
      setNode((n) => (n ? { ...n, name } : n))
      refreshTree()
    },
    onError: (e) => setErr(errMsg(e))
  })
  const remove = useMutation({
    mutationFn: () => ado({ org, path: seg(project) + '/_apis/wit/queries/' + node!.id, method: 'DELETE' }),
    onSuccess: () => {
      refreshTree()
      onDeleted()
    },
    onError: (e) => setErr(errMsg(e))
  })

  const queryUrl = node ? webUrl(org, seg(project) + '/_queries/query/' + node.id + '/') : webUrl(org, seg(project) + '/_queries/query/?wiql=' + encodeURIComponent(wiql))
  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(queryUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setErr('Não foi possível copiar: ' + queryUrl)
    }
  }
  const openSaveAs = () => {
    setDialogName(node ? node.name + ' (cópia)' : '')
    setFolder(node ? node.path.split('/').slice(0, -1).join('/') || 'Shared Queries' : 'Shared Queries')
    setDialog('saveAs')
  }
  const colsDef = def ?? null

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <PageHeader
        title={node?.name ?? 'Nova query'}
        subtitle={dirty ? 'Alterações não salvas' : node?.path}
        breadcrumb={
          <Button size="sm" variant="ghost" icon={<ArrowLeft className="size-3.5" />} onClick={() => (dirty && !window.confirm('Descartar as alterações não salvas?') ? undefined : onBack())}>
            Queries
          </Button>
        }
        actions={
          <>
            {node && (
              <Button size="sm" icon={<AdoIcon name={isFav(node.id) ? 'FavoriteStarFill' : 'FavoriteStar'} size={14} />} onClick={() => onToggleFav(node.id)}>
                {isFav(node.id) ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
              </Button>
            )}
            <Button size="sm" icon={<AdoIcon name="Edit" size={14} />} disabled={!node} onClick={() => (setDialogName(node?.name ?? ''), setDialog('rename'))}>
              Renomear
            </Button>
            <Button size="sm" variant="danger" icon={<AdoIcon name="Delete" size={14} />} disabled={!node} loading={remove.isPending} onClick={() => window.confirm('Excluir a query "' + node?.name + '"?') && remove.mutate()}>
              Excluir
            </Button>
            <ExternalButton url={queryUrl} />
          </>
        }
      />
      <Toolbar>
        <Button size="sm" variant="primary" icon={<AdoIcon name="Play" size={14} />} disabled={!wiql.trim()} onClick={execute}>
          Executar query
        </Button>
        <Button size="sm" icon={<AdoIcon name="Save" size={14} />} loading={save.isPending} disabled={node ? !dirty : !wiql.trim()} onClick={() => (node ? save.mutate() : openSaveAs())}>
          Salvar
        </Button>
        <Button size="sm" icon={<SaveAll className="size-3.5" />} disabled={!wiql.trim()} onClick={openSaveAs}>
          Salvar como
        </Button>
        <Button size="sm" icon={<AdoIcon name="Undo" size={14} />} disabled={!dirty} onClick={revert}>
          Reverter
        </Button>
        <Button size="sm" icon={<Columns3 className="size-3.5" />} disabled={!colsDef} title={colsDef ? undefined : 'Disponível quando o WIQL puder ser lido pelo editor visual'} onClick={() => setDialog('columns')}>
          Opções de coluna
        </Button>
        <Button size="sm" icon={<AdoIcon name="Download" size={14} />} disabled={!run.data || ran === null} onClick={() => exportRef.current?.()}>
          Exportar para CSV
        </Button>
        <Button size="sm" icon={copied ? <AdoIcon name="Copy" size={14} /> : <AdoIcon name="Link" size={14} />} onClick={copyUrl}>
          {copied ? 'URL copiada' : 'Copiar URL da query'}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => openExternal(queryUrl)}>
          Abrir no portal
        </Button>
      </Toolbar>
      {err && <ErrorBox error={err} onRetry={() => setErr(null)} />}
      <div className="px-3">
        <Tabs
          tabs={[
            { key: 'results' as QueryTab, label: 'Resultados', count: run.data ? new Set(run.data.items.map((w) => w.id)).size : undefined },
            { key: 'editor' as QueryTab, label: 'Editor' },
            { key: 'charts' as QueryTab, label: 'Gráficos', count: charts.length || undefined }
          ]}
          value={tab}
          onChange={setTab}
        />
      </div>
      {tab === 'results' && <ResultsView org={org} project={project} run={run} ran={ran} relTypes={rel.data ?? []} panel={panel} onPanel={setPanel} exportRef={exportRef} />}
      {tab === 'editor' && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center gap-2 border-b border-border px-3 py-1.5">
            <Button size="sm" variant={mode === 'visual' ? 'primary' : 'default'} disabled={!def} onClick={() => setMode('visual')}>
              Editor visual
            </Button>
            <Button size="sm" variant={mode === 'text' ? 'primary' : 'default'} onClick={() => setMode('text')}>
              Texto (WIQL)
            </Button>
            {!def && <span className="text-[12px] text-muted">Este WIQL usa recursos que o editor visual não representa; edite pelo texto.</span>}
          </div>
          {mode === 'visual' && def ? (
            <>
              <VisualEditor def={def} onChange={changeDef} fields={fields.map} fieldList={fields.list} relTypes={rel.data ?? []} suggest={suggest} />
              <details className="border-t border-border bg-surface-2 px-3 py-1 text-[12px]">
                <summary className="cursor-pointer text-muted">WIQL gerado</summary>
                <pre className="max-h-32 overflow-auto py-1 font-mono text-[12.5px]">{wiql}</pre>
              </details>
            </>
          ) : (
            <div className="min-h-0 flex-1">
              <CodeEditor value={wiql} onChange={changeText} language="sql" height="100%" />
            </div>
          )}
        </div>
      )}
      {tab === 'charts' && (
        <>
          {ran === null && (
            <p className="px-3 pt-2 text-[12px] text-muted">
              Execute a query para alimentar os gráficos.{' '}
              <button type="button" className="font-semibold underline" onClick={execute}>
                Executar agora
              </button>
            </p>
          )}
          <ChartsView items={run.data?.items ?? []} fieldList={fields.list} charts={charts} onChange={changeCharts} loading={run.isFetching} />
        </>
      )}
      {colsDef && <ColumnOptions open={dialog === 'columns'} onClose={() => setDialog(null)} columns={colsDef.columns} sort={colsDef.sort} fieldList={fields.list} onApply={(columns: string[], sort: SortSpec[]) => changeDef({ ...colsDef, columns, sort })} />}
      <Modal
        open={dialog === 'saveAs' || dialog === 'rename'}
        onClose={() => setDialog(null)}
        title={dialog === 'rename' ? 'Renomear query' : 'Salvar query como'}
        width={440}
        footer={
          <>
            <Button onClick={() => setDialog(null)}>Cancelar</Button>
            <Button variant="primary" disabled={!dialogName.trim()} loading={saveAs.isPending || rename.isPending} onClick={() => (dialog === 'rename' ? rename.mutate(dialogName.trim()) : saveAs.mutate(dialogName.trim()))}>
              Salvar
            </Button>
          </>
        }
      >
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (!dialogName.trim()) return
            if (dialog === 'rename') rename.mutate(dialogName.trim())
            else saveAs.mutate(dialogName.trim())
          }}
        >
          <Field label="Nome da query">
            <Input autoFocus value={dialogName} onChange={(e) => setDialogName(e.target.value)} aria-label="Nome da query" />
          </Field>
          {dialog === 'saveAs' && (
            <Field label="Pasta">
              <Select value={folder} onChange={(e) => setFolder(e.target.value)} aria-label="Pasta">
                {!folders.some((f) => f.path === folder) && <option value={folder}>{folder}</option>}
                {folders.map((f) => (
                  <option key={f.id} value={f.path}>
                    {f.path}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </form>
      </Modal>
    </div>
  )
}
