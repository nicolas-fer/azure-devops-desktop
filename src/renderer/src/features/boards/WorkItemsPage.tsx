// Work items: hub Boards > Work items com as 8 abas do portal, barra de comandos, filtros, seleção múltipla e Lixeira.
import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { ado, adoList, openExternal, seg, type Team } from '@/lib/api'
import { useMe, isMe, useScope } from '@/lib/context'
import { Button, Empty, ExternalButton, MineToggle, PageHeader, QueryView, SidePanel, Standings, Tabs, Toolbar, ToolbarGroup, ToolbarSearch } from '@/components/ui'
import { areaClause, asIdentity, teamPath, useStateZones, useWiqlItems, useWorkItemTypes, webItemUrl, wiKey, WI_FIELDS, type TeamAreas, type WorkItem } from './lib'
import { WorkItemForm } from './WorkItemForm'
import { NewWorkItemModal } from './NewWorkItemModal'
import { AssignModal, ChangeTypeModal, DeleteModal, MoveModal } from './hubParts/ActionModals'
import { ColumnOptionsModal } from './hubParts/ColumnOptionsModal'
import { WI_COLUMNS, defaultColumns, plainValue, sanitizeColumns } from './hubParts/columns'
import { ImportModal } from './hubParts/ImportModal'
import { FloatingMenu, MenuButton, type MenuItem } from './hubParts/Menu'
import { MultiSelect } from './hubParts/MultiSelect'
import { RecycleBinModal } from './hubParts/RecycleBinModal'
import { usePersisted } from './hubParts/storage'
import { VIEWS, buildWiql, type ViewKey } from './hubParts/views'
import { WiTable, type Sort } from './hubParts/WiTable'

const NO_ASSIGNEE = '__sem_atribuicao__'

const EMPTY_FILTERS = {
  text: '',
  types: [] as string[],
  assignees: [] as string[],
  states: [] as string[],
  areas: [] as string[],
  tags: [] as string[],
  showDone: false,
  mineOnly: false
}
type Filters = typeof EMPTY_FILTERS

type Dialog = null | { kind: 'assign' | 'type' | 'move' | 'delete'; ids: number[] }

const tagsOf = (w: WorkItem) =>
  String(w.fields['System.Tags'] ?? '')
    .split(';')
    .map((t) => t.trim())
    .filter(Boolean)

/** Work items: lista por aba, com filtros, comandos e painel de detalhe. */
export function WorkItemsPage() {
  const { org, project } = useScope()
  const me = useMe(org)
  const navigate = useNavigate()
  const qc = useQueryClient()
  const types = useWorkItemTypes(org, project)
  const [view, setView] = useState<ViewKey>('mine')
  const [openId, setOpenId] = useState<number | null>(null)
  const [newType, setNewType] = useState<string | null>(null)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [columnsOpen, setColumnsOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [binOpen, setBinOpen] = useState(false)
  const [sort, setSort] = useState<Sort>(null)
  const [sel, setSel] = useState<Set<number>>(new Set())
  const anchor = useRef<number | null>(null)
  const [ctx, setCtx] = useState<{ x: number; y: number; ids: number[] } | null>(null)
  const [notice, setNotice] = useState('')

  // Filtros valem para todas as abas e ficam salvos; colunas ficam salvas por aba
  const [filtersRaw, setFilters] = usePersisted<Filters>(`devops.wi.filters:${org}/${project}`, EMPTY_FILTERS)
  const filters: Filters = useMemo(() => ({ ...EMPTY_FILTERS, ...filtersRaw }), [filtersRaw])
  const patchFilters = (p: Partial<Filters>) => setFilters((prev) => ({ ...EMPTY_FILTERS, ...prev, ...p }))
  const [colsRaw, setCols] = usePersisted<string[]>(`devops.wi.columns:${org}/${project}:${view}`, defaultColumns(view))
  const cols = useMemo(() => sanitizeColumns(colsRaw, view), [colsRaw, view])

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(''), 5000)
    return () => clearTimeout(t)
  }, [notice])

  // Estados "Concluído" de todos os tipos (aba Recentemente concluídos) e áreas dos meus times (aba Meus times)
  const typeNames = (types.data ?? []).map((t) => t.name)
  const catalog = useStateZones(org, project, typeNames)
  const doneStates = useMemo(() => {
    if (types.isLoading || catalog.loading) return null
    const s = new Set<string>()
    for (const t of typeNames) for (const st of catalog.states(t)) if (st.category === 'Completed') s.add(st.name)
    return [...s]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [types.isLoading, catalog.loading, typeNames.join('|')])

  const teamsQ = useQuery({
    queryKey: [...wiKey(org, project), 'my-teams-areas'],
    enabled: view === 'teams',
    queryFn: async () => {
      const teams = await adoList<Team>({ org, path: `_apis/projects/${seg(project)}/teams`, query: { $mine: true } })
      const areas = await Promise.all(
        teams.map((t) => ado<TeamAreas>({ org, path: `${teamPath(project, t.name)}/_apis/work/teamsettings/teamfieldvalues` }).catch(() => undefined))
      )
      const parts = [...new Set(areas.map((a) => areaClause(a)).filter((c): c is string => !!c))]
      // Várias cláusulas viram uma só: (a OR b) OR (c) → lista plana
      return parts.length ? '(' + parts.map((p) => p.slice(1, -1)).join(' OR ') + ')' : null
    }
  })
  const wiql = buildWiql(view, { teamsClause: teamsQ.isSuccess ? teamsQ.data : undefined, doneStates })
  const items = useWiqlItems(org, project, view, wiql, WI_FIELDS, 200)
  const data = items.data ?? []
  const stateZones = useStateZones(org, project, data.map((w) => w.fields['System.WorkItemType']))
  const zoneOf = (w: WorkItem) => stateZones.zone(w.fields['System.WorkItemType'], w.fields['System.State'])
  const isMine = (w: WorkItem) => isMe(me.data, asIdentity(w.fields['System.AssignedTo']))
  const assigneeOf = (w: WorkItem) => asIdentity(w.fields['System.AssignedTo'])?.displayName ?? NO_ASSIGNEE

  // Opções dos filtros a partir do que a aba trouxe
  const opts = useMemo(() => {
    const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
    const people = uniq(data.map((w) => asIdentity(w.fields['System.AssignedTo'])?.displayName ?? ''))
    return {
      types: uniq([...typeNames, ...data.map((w) => String(w.fields['System.WorkItemType'] ?? ''))]).map((v) => ({ value: v, label: v })),
      assignees: [{ value: NO_ASSIGNEE, label: 'Não atribuído' }, ...people.map((v) => ({ value: v, label: v }))],
      states: uniq(data.map((w) => String(w.fields['System.State'] ?? ''))).map((v) => ({ value: v, label: v })),
      areas: uniq(data.map((w) => String(w.fields['System.AreaPath'] ?? ''))).map((v) => ({ value: v, label: v })),
      tags: uniq(data.flatMap(tagsOf)).map((v) => ({ value: v, label: v }))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, typeNames.join('|')])

  const shown = useMemo(() => {
    const f = filters
    const t = f.text.trim().toLowerCase().replace(/^#/, '')
    const rows = data.filter((w) => {
      const fl = w.fields
      const z = zoneOf(w)
      if (!f.showDone && view !== 'completed' && (z === 'done' || z === 'idle')) return false
      if (f.mineOnly && !isMine(w)) return false
      if (f.types.length && !f.types.includes(fl['System.WorkItemType'])) return false
      if (f.assignees.length && !f.assignees.includes(assigneeOf(w))) return false
      if (f.states.length && !f.states.includes(fl['System.State'])) return false
      if (f.areas.length && !f.areas.includes(fl['System.AreaPath'])) return false
      if (f.tags.length && !tagsOf(w).some((x) => f.tags.includes(x))) return false
      if (t && !String(fl['System.Title'] ?? '').toLowerCase().includes(t) && String(w.id) !== t) {
        const hay = [fl['System.Tags'], fl['System.AreaPath'], assigneeOf(w), fl['System.State']].join(' ').toLowerCase()
        if (!hay.includes(t)) return false
      }
      return true
    })
    const col = sort && WI_COLUMNS.find((c) => c.key === sort.key)
    if (!sort || !col) return rows
    return [...rows].sort((a, b) => {
      const va = col.sort(a) ?? ''
      const vb = col.sort(b) ?? ''
      const r = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'pt-BR', { numeric: true })
      return sort.dir === 'asc' ? r : -r
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, filters, sort, view, me.data, stateZones])

  // Linha de classificação: contagem por estado (nome) com a zona do tipo.
  const standings = useMemo(() => {
    const m = new Map<string, { key: string; label: string; zone: ReturnType<typeof stateZones.zone>; count: number }>()
    for (const w of data) {
      const s = String(w.fields['System.State'] ?? '—')
      const cur = m.get(s)
      if (cur) cur.count++
      else m.set(s, { key: s, label: s, zone: stateZones.zone(w.fields['System.WorkItemType'], s), count: 1 })
    }
    return [...m.values()]
  }, [data, stateZones])

  const filtersOn =
    !!filters.text.trim() || filters.mineOnly || filters.showDone || [filters.types, filters.assignees, filters.states, filters.areas, filters.tags].some((l) => l.length > 0)

  // ---- Seleção (Ctrl alterna, Shift seleciona o intervalo)
  const selected = useMemo(() => new Set(shown.filter((w) => sel.has(w.id)).map((w) => w.id)), [shown, sel])
  const selectedIds = shown.filter((w) => selected.has(w.id)).map((w) => w.id)

  const onRowClick = (w: WorkItem, e: ReactMouseEvent) => {
    if (e.shiftKey && anchor.current != null) {
      const a = shown.findIndex((x) => x.id === anchor.current)
      const b = shown.findIndex((x) => x.id === w.id)
      if (a >= 0 && b >= 0) {
        const [lo, hi] = a < b ? [a, b] : [b, a]
        setSel(new Set(shown.slice(lo, hi + 1).map((x) => x.id)))
        return
      }
    }
    if (e.ctrlKey || e.metaKey) {
      setSel((s) => {
        const n = new Set(s)
        if (n.has(w.id)) n.delete(w.id)
        else n.add(w.id)
        return n
      })
      anchor.current = w.id
      return
    }
    anchor.current = w.id
    setSel(new Set([w.id]))
    setOpenId(w.id)
  }

  /** Itens do menu; valem para toda a seleção. */
  const menuFor = (ids: number[]): MenuItem[] => {
    const n = ids.length
    const sfx = n > 1 ? ` (${n})` : ''
    return [
      { key: 'open', label: 'Abrir', icon: <AdoIcon name="NavigateExternalInline" className="size-3.5" />, onClick: () => setOpenId(ids[0] ?? null) },
      { key: 'assign', label: `Atribuir a…${sfx}`, icon: <AdoIcon name="PersonAdd" size={16} />, onClick: () => setDialog({ kind: 'assign', ids }) },
      { key: 'copy', label: `Copiar para a área de transferência${sfx}`, icon: <AdoIcon name="Copy" className="size-3.5" />, onClick: () => copy(ids) },
      { key: 'follow', label: `Seguir (abre o portal)${sfx}`, icon: <AdoIcon name="FavoriteStar" className="size-3.5" />, onClick: () => follow(ids) },
      { key: 'type', label: `Mudar tipo…${sfx}`, icon: <AdoIcon name="ArrowRepeat" size={16} />, onClick: () => setDialog({ kind: 'type', ids }) },
      { key: 'move', label: `Mover para outro projeto…${sfx}`, icon: <AdoIcon name="FolderArrowRight" size={16} />, onClick: () => setDialog({ kind: 'move', ids }) },
      { key: 'sep', separator: true },
      { key: 'delete', label: `Excluir…${sfx}`, icon: <AdoIcon name="Delete" className="size-3.5" />, danger: true, onClick: () => setDialog({ kind: 'delete', ids }) }
    ]
  }

  const copy = async (ids: number[]) => {
    const text = shown
      .filter((w) => ids.includes(w.id))
      .map((w) => cols.map((k) => plainValue(k, w)).join('\t'))
      .join('\n')
    try {
      await navigator.clipboard.writeText(text)
      setNotice(`${ids.length} item(ns) copiado(s).`)
    } catch {
      setNotice('Não foi possível copiar para a área de transferência.')
    }
  }

  // Seguir não tem API pública: abre o item no portal, onde o botão Seguir existe.
  const follow = (ids: number[]) => {
    ids.slice(0, 5).forEach((id) => openExternal(webItemUrl(org, project, id)))
    setNotice(`O portal não tem API pública para seguir: abrimos ${Math.min(ids.length, 5)} item(ns) no navegador.`)
  }

  const openMenuAt = (w: WorkItem, x: number, y: number) => {
    const ids = selected.has(w.id) ? selectedIds : [w.id]
    if (!selected.has(w.id)) {
      setSel(new Set([w.id]))
      anchor.current = w.id
    }
    setCtx({ x, y, ids })
  }

  const peopleInList = useMemo(() => {
    const m = new Map<string, NonNullable<ReturnType<typeof asIdentity>>>()
    for (const w of data) {
      const p = asIdentity(w.fields['System.AssignedTo'])
      if (p) m.set(p.id || p.displayName, p)
    }
    return [...m.values()]
  }, [data])

  const dialogItems = dialog ? data.filter((w) => dialog.ids.includes(w.id)) : []
  const dialogCommon = { org, project, ids: dialog?.ids ?? [], onClose: () => setDialog(null), onDone: (m: string) => setNotice(m) }

  const newMenu: MenuItem[] = (types.data ?? []).map((t) => ({ key: t.name, label: t.name, onClick: () => setNewType(t.name) }))

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Work items"
        subtitle={project}
        actions={<ExternalButton url={`https://dev.azure.com/${org}/${encodeURIComponent(project)}/_workitems`} />}
      >
        <Tabs
          tabs={VIEWS.map((x) => ({ key: x.key, label: x.label }))}
          value={view}
          onChange={(k) => {
            setView(k)
            setSel(new Set())
            setSort(null)
          }}
        />
      </PageHeader>

      {/* Barra de comandos */}
      <Toolbar variant="command">
        <MenuButton variant="primary" label="Novo work item" icon={<AdoIcon name="CalculatorAddition" className="size-3.5" />} items={newMenu} disabled={newMenu.length === 0} />
        <Button
          disabled={!wiql}
          icon={<AdoIcon name="NavigateExternalInline" className="size-3.5" />}
          onClick={() => wiql && navigate(`../queries?wiql=${encodeURIComponent(wiql)}`)}
        >
          Abrir em Queries
        </Button>
        <Button icon={<AdoIcon name="Columns" size={16} />} onClick={() => setColumnsOpen(true)}>
          Opções de coluna
        </Button>
        <Button icon={<AdoIcon name="Upload" className="size-3.5" />} onClick={() => setImportOpen(true)}>
          Importar work items
        </Button>
        <Button icon={<AdoIcon name="Delete" className="size-3.5" />} onClick={() => setBinOpen(true)}>
          Lixeira
        </Button>
        {selectedIds.length > 0 && (
          <>
            <span className="h-5 w-px bg-border" />
            <MenuButton label={`Ações (${selectedIds.length})`} icon={<AdoIcon name="CheckList" size={16} />} items={menuFor(selectedIds)} />
          </>
        )}
        {notice && (
          <ToolbarGroup end>
            <span role="status" className="text-[12px] text-muted">
              {notice}
            </span>
          </ToolbarGroup>
        )}
      </Toolbar>

      {/* Barra de filtros */}
      <Toolbar>
        <ToolbarGroup>
          {items.isSuccess && standings.length > 0 && (
            <>
              <Standings items={standings} value={filters.states.length === 1 ? (filters.states[0] ?? null) : null} onSelect={(k) => patchFilters({ states: k ? [String(k)] : [] })} />
              <span className="h-5 w-px bg-border" />
            </>
          )}
          <MineToggle active={filters.mineOnly} onChange={(v) => patchFilters({ mineOnly: v })} count={data.filter(isMine).length} />
        </ToolbarGroup>
        {/* Busca e dropdowns andam juntos: se não couberem ao lado dos contadores, descem como um bloco só */}
        <div className="flex flex-1 basis-[56rem] items-center gap-2">
          <ToolbarSearch value={filters.text} onChange={(e) => patchFilters({ text: e.target.value })} placeholder="Filtrar por palavra-chave" aria-label="Filtrar por palavra-chave" />
          <ToolbarGroup end>
            <MultiSelect label="Tipos" options={opts.types} value={filters.types} onChange={(v) => patchFilters({ types: v })} />
            <MultiSelect label="Atribuído a" options={opts.assignees} value={filters.assignees} onChange={(v) => patchFilters({ assignees: v })} />
            <MultiSelect label="Estados" options={opts.states} value={filters.states} onChange={(v) => patchFilters({ states: v })} />
            <MultiSelect label="Área" options={opts.areas} value={filters.areas} onChange={(v) => patchFilters({ areas: v })} width={340} />
            <MultiSelect label="Tags" options={opts.tags} value={filters.tags} onChange={(v) => patchFilters({ tags: v })} />
            <label className="flex h-8 cursor-pointer items-center gap-1.5 text-sm whitespace-nowrap">
              <input type="checkbox" className="size-3.5 accent-accent" checked={filters.showDone} disabled={view === 'completed'} onChange={(e) => patchFilters({ showDone: e.target.checked })} />
              Exibir itens concluídos
            </label>
            {filtersOn && (
              <Button variant="ghost" onClick={() => setFilters(EMPTY_FILTERS)}>
                Limpar filtros
              </Button>
            )}
          </ToolbarGroup>
        </div>
      </Toolbar>

      <div className="min-h-0 flex-1 overflow-auto">
        <QueryView query={items} emptyTitle="Nenhum work item nesta aba">
          {() =>
            shown.length === 0 ? (
              <Empty title="Nenhum work item com esses filtros" />
            ) : (
              <WiTable
                persistKey="boards.workitems"
                rows={shown}
                columns={cols}
                sort={sort}
                onSort={setSort}
                selected={selected}
                openId={openId}
                zone={zoneOf}
                mine={isMine}
                onRowClick={onRowClick}
                onContext={(w, e) => openMenuAt(w, e.clientX, e.clientY)}
                onMore={(w, e) => {
                  const r = e.currentTarget.getBoundingClientRect()
                  openMenuAt(w, r.right - 220, r.bottom + 2)
                }}
              />
            )
          }
        </QueryView>
      </div>

      {ctx && <FloatingMenu x={ctx.x} y={ctx.y} items={menuFor(ctx.ids)} onClose={() => setCtx(null)} />}

      <SidePanel
        open={openId !== null}
        onClose={() => setOpenId(null)}
        title={openId ? `#${openId}` : ''}
        actions={openId ? <ExternalButton url={webItemUrl(org, project, openId)} label="Abrir no navegador" /> : null}
      >
        {openId !== null && (
          <WorkItemForm org={org} project={project} id={openId} onOpen={(id) => setOpenId(id)} onDeleted={() => setOpenId(null)} />
        )}
      </SidePanel>

      <NewWorkItemModal
        org={org}
        project={project}
        open={newType !== null}
        defaultType={newType ?? undefined}
        lockType
        onClose={() => setNewType(null)}
        onCreated={(id) => {
          setNewType(null)
          setOpenId(id)
          setSel(new Set([id]))
        }}
      />

      {columnsOpen && (
        <ColumnOptionsModal
          view={view}
          value={cols}
          onClose={() => setColumnsOpen(false)}
          onSave={(keys) => {
            setCols(sanitizeColumns(keys, view))
            setColumnsOpen(false)
          }}
        />
      )}
      <ImportModal org={org} project={project} open={importOpen} onClose={() => setImportOpen(false)} onDone={setNotice} />
      <RecycleBinModal org={org} project={project} open={binOpen} onClose={() => setBinOpen(false)} />

      {dialog?.kind === 'assign' && <AssignModal {...dialogCommon} people={peopleInList} />}
      {dialog?.kind === 'type' && <ChangeTypeModal {...dialogCommon} items={dialogItems} />}
      {dialog?.kind === 'move' && <MoveModal {...dialogCommon} />}
      {dialog?.kind === 'delete' && <DeleteModal {...dialogCommon} />}
    </div>
  )
}

/** Rota workitems/:id: mesma tela do painel, em página inteira. */
export function WorkItemRoute() {
  const { org, project } = useScope()
  const { id } = useParams()
  const navigate = useNavigate()
  const num = Number(id)
  if (!num) return <Empty title="ID inválido" />
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-5 pt-3">
        <Button variant="ghost" size="sm" icon={<AdoIcon name="ArrowLeft" size={16} />} onClick={() => navigate(-1)}>
          Voltar
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto bg-surface">
        <WorkItemForm org={org} project={project} id={num} onOpen={(n) => navigate(`../${n}`)} onDeleted={() => navigate('../workitems')} />
      </div>
    </div>
  )
}
