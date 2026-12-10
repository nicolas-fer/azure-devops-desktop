import { useMemo, useState } from 'react'
import { useMutation, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { FolderPlus, Search } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
import { ado, seg } from '@/lib/api'
import { Button, Empty, ErrorBox, Field, Input, Loading, Modal, Select, Table, Tabs, Toolbar, formatDate } from '@/components/ui'
import { flattenTree, queryTreeKey, type FlatQuery, type QNode } from './hooks'
import type { QueryTab } from './QueryView'

type HomeTab = 'favs' | 'all'
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))

function RowMenu({ items }: { items: { label: string; danger?: boolean; onClick: () => void }[] }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  return (
    <>
      <button
        type="button"
        aria-label="Mais ações"
        aria-haspopup="menu"
        className="rounded-sm p-1 text-muted hover:bg-surface-2 hover:text-fg"
        onClick={(e) => {
          e.stopPropagation()
          const r = e.currentTarget.getBoundingClientRect()
          setPos({ x: Math.max(8, r.right - 200), y: r.bottom + 2 })
        }}
      >
        <AdoIcon name="More" className="size-4" />
      </button>
      {pos && (
        <>
          <div className="fixed inset-0 z-40" onClick={(e) => (e.stopPropagation(), setPos(null))} />
          <div role="menu" className="fixed z-50 w-[200px] border border-border bg-surface py-1 shadow-lg" style={{ left: pos.x, top: pos.y }}>
            {items.map((it) => (
              <button
                key={it.label}
                type="button"
                role="menuitem"
                className={'flex h-8 w-full items-center px-3 text-left text-sm hover:bg-surface-2 ' + (it.danger ? 'text-fail-ink' : '')}
                onClick={(e) => {
                  e.stopPropagation()
                  setPos(null)
                  it.onClick()
                }}
              >
                {it.label}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  )
}

export function QueriesHome({ org, project, tree, favs, onToggleFav, onOpen, onNew }: { org: string; project: string; tree: UseQueryResult<QNode[]>; favs: string[]; onToggleFav: (id: string) => void; onOpen: (n: QNode, tab: QueryTab) => void; onNew: () => void }) {
  const qc = useQueryClient()
  const [tab, setTab] = useState<HomeTab>('favs')
  const [text, setText] = useState('')
  const [dialog, setDialog] = useState<null | { kind: 'rename' | 'folder'; node?: FlatQuery }>(null)
  const [name, setName] = useState('')
  const [parent, setParent] = useState('Shared Queries')
  const [err, setErr] = useState<string | null>(null)
  const all = useMemo(() => flattenTree(tree.data ?? [], true), [tree.data])
  const folders = all.filter((n) => n.isFolder)
  const rows = all.filter((n) => (tab === 'all' || (!n.isFolder && favs.includes(n.id))) && (!text.trim() || (n.name + ' ' + n.folder).toLowerCase().includes(text.trim().toLowerCase())))
  const refresh = () => qc.invalidateQueries({ queryKey: queryTreeKey(org, project) })
  const done = () => (setDialog(null), setErr(null), refresh())
  const rename = useMutation({
    mutationFn: (v: { id: string; name: string }) => ado({ org, path: seg(project) + '/_apis/wit/queries/' + v.id, method: 'PATCH', body: { name: v.name } }),
    onSuccess: done,
    onError: (e) => setErr(errMsg(e))
  })
  const createFolder = useMutation({
    mutationFn: (v: { name: string; parent: string }) => ado({ org, path: seg(project) + '/_apis/wit/queries/' + encodeURIComponent(v.parent), method: 'POST', body: { name: v.name, isFolder: true } }),
    onSuccess: () => (setTab('all'), done()),
    onError: (e) => setErr(errMsg(e))
  })
  const remove = useMutation({
    mutationFn: (n: FlatQuery) => ado({ org, path: seg(project) + '/_apis/wit/queries/' + n.id, method: 'DELETE' }),
    onSuccess: refresh,
    onError: (e) => setErr(errMsg(e))
  })
  const submit = () => {
    if (!name.trim()) return
    if (dialog?.kind === 'rename' && dialog.node) rename.mutate({ id: dialog.node.id, name: name.trim() })
    else if (dialog?.kind === 'folder') createFolder.mutate({ name: name.trim(), parent })
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-3 px-6 pb-2 pt-4">
        <h1 className="narrow flex-1 text-xl font-semibold">Queries</h1>
        <Button size="sm" variant="primary" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={onNew}>
          Nova query
        </Button>
        <Button size="sm" icon={<FolderPlus className="size-3.5" />} onClick={() => (setName(''), setParent('Shared Queries'), setErr(null), setDialog({ kind: 'folder' }))}>
          Nova pasta
        </Button>
      </div>
      <div className="px-6">
        <Tabs
          tabs={[
            { key: 'favs' as HomeTab, label: 'Favoritos', count: all.filter((n) => !n.isFolder && favs.includes(n.id)).length },
            { key: 'all' as HomeTab, label: 'Todos' }
          ]}
          value={tab}
          onChange={setTab}
        />
      </div>
      <Toolbar>
        <div className="relative w-72">
          <AdoIcon name="Search" className="pointer-events-none absolute left-2 top-2 size-3.5 text-muted" />
          <Input aria-label="Buscar queries" className="pl-7" placeholder="Filtrar por título ou pasta" value={text} onChange={(e) => setText(e.target.value)} />
        </div>
      </Toolbar>
      {err && <ErrorBox error={err} onRetry={() => setErr(null)} />}
      <div className="min-h-0 flex-1 overflow-auto">
        {tree.isLoading ? (
          <Loading label="Carregando queries…" />
        ) : tree.isError ? (
          <ErrorBox error={tree.error} onRetry={() => tree.refetch()} />
        ) : rows.length === 0 ? (
          <Empty title={tab === 'favs' ? 'Nenhuma query favorita' : 'Nenhuma query encontrada'}>{tab === 'favs' ? 'Use o menu "…" de uma query na aba Todos para adicioná-la aos favoritos.' : undefined}</Empty>
        ) : (
          <Table
            persistKey="boards.queries.home"
            rows={rows}
            rowKey={(n) => n.id}
            onRowClick={(n) => (n.isFolder ? setText(n.path) : onOpen(n, 'results'))}
            columns={[
              {
                key: 'name',
                header: 'Título',
                render: (n) => (
                  <span className="flex min-w-0 items-center gap-2">
                    {n.isFolder ? <AdoIcon name="FabricFolder" className="size-3.5 shrink-0 text-muted" /> : <AdoIcon name="TextDocument" className="size-3.5 shrink-0 text-muted" />}
                    <span className="truncate">{n.name}</span>
                    {favs.includes(n.id) && <AdoIcon name="FavoriteStarFill" size={12} className="shrink-0 text-progress-ink" />}
                  </span>
                )
              },
              { key: 'folder', header: 'Pasta', width: 280, render: (n) => <span className="truncate text-muted">{n.folder}</span> },
              { key: 'mod', header: 'Última modificação', width: 170, render: (n) => <span className="text-muted">{n.lastModifiedDate ? formatDate(n.lastModifiedDate) : ''}</span> },
              {
                key: 'menu',
                header: '',
                width: 48,
                render: (n) => (
                  <RowMenu
                    items={[
                      ...(n.isFolder ? [] : [{ label: 'Executar', onClick: () => onOpen(n, 'results') }, { label: 'Editar', onClick: () => onOpen(n, 'editor') }]),
                      { label: 'Renomear', onClick: () => (setName(n.name), setErr(null), setDialog({ kind: 'rename', node: n })) },
                      { label: 'Excluir', danger: true, onClick: () => window.confirm('Excluir ' + (n.isFolder ? 'a pasta' : 'a query') + ' "' + n.name + '"?') && remove.mutate(n) },
                      ...(n.isFolder ? [] : [{ label: favs.includes(n.id) ? 'Remover dos favoritos' : 'Adicionar aos favoritos', onClick: () => onToggleFav(n.id) }])
                    ]}
                  />
                )
              }
            ]}
          />
        )}
      </div>
      <Modal
        open={dialog !== null}
        onClose={() => setDialog(null)}
        title={dialog?.kind === 'rename' ? 'Renomear' : 'Nova pasta'}
        width={420}
        footer={
          <>
            <Button onClick={() => setDialog(null)}>Cancelar</Button>
            <Button variant="primary" disabled={!name.trim()} loading={rename.isPending || createFolder.isPending} onClick={submit}>
              Salvar
            </Button>
          </>
        }
      >
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <Field label="Nome">
            <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} aria-label="Nome" />
          </Field>
          {dialog?.kind === 'folder' && (
            <Field label="Pasta pai">
              <Select value={parent} onChange={(e) => setParent(e.target.value)} aria-label="Pasta pai">
                {!folders.some((f) => f.path === parent) && <option value={parent}>{parent}</option>}
                {folders.map((f) => (
                  <option key={f.id} value={f.path}>
                    {f.path}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {err && <ErrorBox error={err} />}
        </form>
      </Modal>
    </div>
  )
}
