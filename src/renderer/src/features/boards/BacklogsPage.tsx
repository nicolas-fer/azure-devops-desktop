// Backlogs do time (Boards > Backlogs): árvore pai→filho, filtros, colunas por time/nível, previsão,
// painéis de Planejamento e Mapeamento, reordenar por arrastar e ações por linha (menu "…" e botão direito).
import { useMemo, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent, type DragMoveEvent } from '@dnd-kit/core'
import { AdoIcon } from '@/components/AdoIcon'
import { seg } from '@/lib/api'
import { useScope, useMe, isMe } from '@/lib/context'
import { Button, Empty, ErrorBox, ExternalButton, IconButton, Input, Loading, PageHeader, Select, SidePanel, MineToggle, Toolbar, ToolbarGroup } from '@/components/ui'
import {
  areaClause,
  asIdentity,
  fieldOps,
  patchWorkItem,
  sq,
  useBacklogLevels,
  useCurrentTeam,
  useStateZones,
  useTeamAreas,
  useTeamIterations,
  wiKey,
  type WorkItem
} from './lib'
import { WorkItemForm } from './WorkItemForm'
import {
  buildTree,
  colDef,
  createWorkItem,
  DEFAULT_COLUMNS,
  DEFAULT_OPTIONS,
  deleteWorkItem,
  eachItem,
  errMsg,
  filtersActive,
  NO_FILTERS,
  reorderItems,
  sanitizeColumns,
  setParent,
  useBacklogData,
  useParentCandidates,
  usePersisted,
  useTeamSettings,
  type BNode,
  type DisplayOptions,
  type Filters
} from './backlogParts/model'
import { ContextMenu, Popover, type MenuEntry } from './backlogParts/menus'
import { FilterBar } from './backlogParts/FilterBar'
import { AssignDialog, BranchDialog, ColumnOptionsDialog, DeleteDialog, ParentDialog, PositionDialog } from './backlogParts/dialogs'
import { NewItemPanel, type Where } from './backlogParts/NewItemPanel'
import { MappingPanel, PlanningPanel } from './backlogParts/panels'
import { BacklogRow, ForecastRow, GroupRow, HeaderRow, rowTemplate, type DropHint } from './backlogParts/Row'

const EMPTY: WorkItem[] = []
const FILTER_NOTICE = 'A reordenação está desabilitada enquanto houver filtros aplicados. Limpe os filtros para reordenar ou mudar o pai arrastando.'

type DialogState = { kind: 'position' | 'parent' | 'assign' | 'branch' | 'delete'; ids: number[] } | null

export function BacklogsPage() {
  const { org, project } = useScope()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const me = useMe(org)
  const { teamName, teams, setTeam } = useCurrentTeam(org, project)
  const levels = useBacklogLevels(org, project, teamName)
  const [levelName, setLevelName] = useState<string | null>(null)
  const levelList = levels.data ?? []
  const level = levelList.find((l) => l.name === levelName) ?? levelList[0]
  const levelIdx = level ? levelList.findIndex((l) => l.id === level.id) : -1
  const above = levelIdx > 0 ? levelList[levelIdx - 1] : undefined
  const below = levelIdx >= 0 ? levelList[levelIdx + 1] : undefined
  // Filhos exibidos na árvore: níveis de portfólio/requisito abaixo; as tarefas ficam para o quadro de tarefas.
  const childLevel = below && below.type !== 'task' ? below : undefined
  const types = useMemo(() => level?.workItemTypes.map((t) => t.name) ?? [], [level])
  const childTypes = useMemo(() => childLevel?.workItemTypes.map((t) => t.name) ?? [], [childLevel])
  const belowTypes = useMemo(() => below?.workItemTypes.map((t) => t.name) ?? [], [below])
  const zoneTypes = useMemo(() => levelList.slice(0, Math.max(levelIdx, 0) + 2).flatMap((l) => l.workItemTypes.map((t) => t.name)), [levelList, levelIdx])
  const zones = useStateZones(org, project, zoneTypes)
  const iterations = useTeamIterations(org, project, teamName)
  const areas = useTeamAreas(org, project, teamName)
  const settings = useTeamSettings(org, project, teamName)

  const key = `${org}:${project}:${teamName}:${level?.name ?? ''}`
  const [colsRaw, setCols] = usePersisted<string[]>(`cols:${key}`, DEFAULT_COLUMNS)
  const cols = useMemo(() => sanitizeColumns(colsRaw), [colsRaw])
  const [opts, setOpts] = usePersisted<DisplayOptions>(`view:${key}`, DEFAULT_OPTIONS)
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [mineOnly, setMineOnly] = useState(false)
  const filtering = filtersActive(filters) || mineOnly
  const [open, setOpen] = useState<Map<number, boolean>>(new Map())
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [anchor, setAnchor] = useState<number | null>(null)
  const [openId, setOpenId] = useState<number | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [hint, setHint] = useState<DropHint>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; id: number } | null>(null)
  const [dialog, setDialog] = useState<DialogState>(null)
  const [colsOpen, setColsOpen] = useState(false)
  const [newOpen, setNewOpen] = useState(false)
  const [newParent, setNewParent] = useState<WorkItem | null>(null)
  const [newErr, setNewErr] = useState<string | null>(null)

  const { ids, items, ancestors, children } = useBacklogData(org, project, teamName, level, childTypes, opts.parents)
  const itemList = items.data ?? EMPTY
  const orderIds = ids.data ?? []
  const candidates = useParentCandidates(org, project, teamName, above, opts.mapping || dialog?.kind === 'parent')

  const iterList = iterations.data ?? []
  const tree = useMemo(
    () =>
      buildTree({
        items: itemList,
        ancestors: ancestors.data ?? EMPTY,
        children: children.data ?? EMPTY,
        opts,
        filters,
        mineOnly,
        isMine: (w) => isMe(me.data, asIdentity(w.fields['System.AssignedTo'])),
        zone: (w) => zones.zone(w.fields['System.WorkItemType'], w.fields['System.State']),
        open,
        iterations: iterList
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [itemList, ancestors.data, children.data, opts, filters, mineOnly, me.data, zones.loading, open, iterList]
  )

  const nodeIds = tree.nodes.map((n) => n.item.id)
  const selItems = tree.nodes.filter((n) => selected.has(n.item.id)).map((n) => n.item)
  const targetsFor = (id: number): WorkItem[] => (selected.has(id) ? selItems : [tree.byId.get(id)?.item].filter((w): w is WorkItem => !!w))
  const rankOf = (type: string) => levelList.find((l) => l.workItemTypes.some((t) => t.name === type))?.rank ?? 0

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await fn()
      setErr(null)
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
      qc.invalidateQueries({ queryKey: wiKey(org, project) })
    }
  }

  // ------------------------------------------------------------ Ações

  /** Reordena: insere "moving" na posição de inserção (índice entre os demais itens do backlog). */
  const place = (moving: number[], index: number) => {
    const others = orderIds.filter((i) => !moving.includes(i))
    const at = Math.max(0, Math.min(index, others.length))
    const previousId = others[at - 1]
    const nextId = others[at]
    if (previousId === undefined && nextId === undefined) return Promise.resolve()
    return reorderItems(org, project, teamName, { ids: moving, ...(previousId !== undefined ? { previousId } : {}), ...(nextId !== undefined ? { nextId } : {}) })
  }
  const indexBefore = (moving: number[], targetId: number) => orderIds.filter((i) => !moving.includes(i)).indexOf(targetId)
  const movable = (list: WorkItem[]) => list.filter((w) => orderIds.includes(w.id))

  const moveIteration = (list: WorkItem[], path: string) =>
    run(() => eachItem(list, (w) => patchWorkItem(org, project, w.id, fieldOps({ 'System.IterationPath': path }, w.fields))))
  const assign = (list: WorkItem[], who: string | null) => run(() => eachItem(list, (w) => patchWorkItem(org, project, w.id, fieldOps({ 'System.AssignedTo': who ?? '' }, w.fields))))
  const changeParent = (list: WorkItem[], parentId: number | null) => run(() => eachItem(list, (w) => setParent(org, project, w.id, parentId)))
  const moveTop = (list: WorkItem[]) => {
    const m = movable(list).map((w) => w.id)
    return m.length ? run(() => place(m, 0)) : undefined
  }
  const moveToPosition = (list: WorkItem[], pos: number) => {
    const m = movable(list).map((w) => w.id)
    return m.length ? run(() => place(m, pos - 1)) : undefined
  }

  const createItem = async (type: string, title: string, where: Where) => {
    setBusy(true)
    setNewErr(null)
    try {
      const id = await createWorkItem(org, project, {
        type,
        title,
        area: areas.data?.defaultValue,
        iteration: settings.data?.defaultIteration?.path ?? settings.data?.backlogIteration?.path,
        parentId: where === 'child' ? newParent?.id : undefined
      })
      if (where === 'top') await place([id], 0)
      else if (where === 'end') await place([id], orderIds.length)
      else if (where === 'selection') {
        const last = [...selItems].reverse().find((w) => orderIds.includes(w.id))
        await place([id], last ? orderIds.indexOf(last.id) + 1 : 0)
      }
    } catch (e) {
      setNewErr(errMsg(e))
    } finally {
      setBusy(false)
      qc.invalidateQueries({ queryKey: wiKey(org, project) })
    }
  }

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))
  const dropMode = (drag: WorkItem, node: BNode, rel: number): 'before' | 'into' | null => {
    const canInto = rankOf(node.item.fields['System.WorkItemType']) > rankOf(drag.fields['System.WorkItemType'])
    const canBefore = node.role === 'item'
    if (canInto && (!canBefore || (rel > 0.25 && rel < 0.75))) return 'into'
    return canBefore ? 'before' : null
  }
  const pointerRel = (e: DragMoveEvent | DragEndEvent) => {
    const over = e.over
    const ev = e.activatorEvent as PointerEvent
    if (!over || !ev) return 0.5
    return (ev.clientY + e.delta.y - over.rect.top) / Math.max(over.rect.height, 1)
  }
  const onDragMove = (e: DragMoveEvent) => {
    const over = e.over
    const drag = e.active.data.current?.item as WorkItem | undefined
    const node = over?.data.current?.kind === 'row' ? (over.data.current.node as BNode) : undefined
    const next: DropHint = drag && node && node.item.id !== drag.id && !filtering ? (() => {
      const mode = dropMode(drag, node, pointerRel(e))
      return mode ? { id: node.item.id, mode } : null
    })() : null
    setHint((h) => (h?.id === next?.id && h?.mode === next?.mode ? h : next))
  }
  const onDragEnd = (e: DragEndEvent) => {
    setHint(null)
    const drag = e.active.data.current?.item as WorkItem | undefined
    const data = e.over?.data.current as { kind?: string; node?: BNode; path?: string; id?: number } | undefined
    if (!drag || !data) return
    const list = selected.has(drag.id) ? selItems : [drag]
    if (data.kind === 'sprint' && data.path) {
      void moveIteration(list, data.path)
    } else if (data.kind === 'parent' && data.id) {
      if (!list.some((w) => w.id === data.id)) void changeParent(list, data.id)
    } else if (data.kind === 'row' && data.node) {
      if (filtering) {
        setErr(FILTER_NOTICE)
        return
      }
      const target = data.node
      if (list.some((w) => w.id === target.item.id)) return
      const mode = dropMode(drag, target, pointerRel(e))
      if (mode === 'into') {
        void changeParent(list, target.item.id)
      } else if (mode === 'before') {
        const m = movable(list).map((w) => w.id)
        if (!m.length) return
        const dragNode = tree.byId.get(drag.id)
        void run(async () => {
          if (opts.parents && dragNode && target.parent !== dragNode.parent) await eachItem(list, (w) => setParent(org, project, w.id, target.parent))
          await place(m, indexBefore(m, target.item.id))
        })
      }
    }
  }

  const toggleNode = (id: number, cur: boolean) =>
    setOpen((m) => {
      const n = new Map(m)
      n.set(id, !cur)
      return n
    })
  const expandOne = () => {
    const c = tree.toggles.filter((t) => !t.open)
    if (!c.length) return
    const depth = Math.min(...c.map((t) => t.depth))
    setOpen((m) => {
      const n = new Map(m)
      c.filter((t) => t.depth === depth).forEach((t) => n.set(t.id, true))
      return n
    })
  }
  const collapseOne = () => {
    const c = tree.toggles.filter((t) => t.open)
    if (!c.length) return
    const depth = Math.max(...c.map((t) => t.depth))
    setOpen((m) => {
      const n = new Map(m)
      c.filter((t) => t.depth === depth).forEach((t) => n.set(t.id, false))
      return n
    })
  }

  const select = (id: number, e: ReactMouseEvent) => {
    if (e.shiftKey && anchor !== null) {
      const a = nodeIds.indexOf(anchor)
      const b = nodeIds.indexOf(id)
      if (a >= 0 && b >= 0) return setSelected(new Set(nodeIds.slice(Math.min(a, b), Math.max(a, b) + 1)))
    }
    if (e.ctrlKey || e.metaKey) {
      setSelected((s) => {
        const n = new Set(s)
        n.has(id) ? n.delete(id) : n.add(id)
        return n
      })
    } else setSelected(new Set([id]))
    setAnchor(id)
  }
  const check = (id: number) => {
    setSelected((s) => {
      const n = new Set(s)
      n.has(id) ? n.delete(id) : n.add(id)
      return n
    })
    setAnchor(id)
  }

  const openMenu = (id: number, x: number, y: number) => {
    if (!selected.has(id)) {
      setSelected(new Set([id]))
      setAnchor(id)
    }
    setMenu({ x, y, id })
  }
  const menuEntries = (id: number): MenuEntry[] => {
    const list = targetsFor(id)
    const many = list.length > 1
    const isItem = list.every((w) => orderIds.includes(w.id))
    const ids = list.map((w) => w.id)
    const first = list[0]
    return [
      { key: 'open', label: 'Abrir', icon: <AdoIcon name="NavigateExternalInline" className="size-3.5" />, disabled: many, onClick: () => setOpenId(id) },
      {
        key: 'child',
        label: 'Adicionar filho',
        icon: <AdoIcon name="CalculatorAddition" className="size-3.5" />,
        disabled: many || belowTypes.length === 0,
        children: belowTypes.map((t) => ({
          key: t,
          label: t,
          onClick: () => {
            setNewParent(first ?? null)
            setNewErr(null)
            setNewOpen(true)
          }
        }))
      },
      {
        key: 'iter',
        label: 'Mover para iteração',
        icon: <AdoIcon name="FolderArrowRight" size={16} />,
        children: iterList.map((i) => ({ key: i.id, label: i.name, onClick: () => void moveIteration(list, i.path) }))
      },
      { key: 'sep1', separator: true },
      { key: 'top', label: 'Mover para o topo', icon: <AdoIcon name="ArrowUp" size={16} />, disabled: !isItem || filtering, onClick: () => void moveTop(list) },
      { key: 'pos', label: 'Mover para posição…', icon: <AdoIcon name="NumberedList" className="size-3.5" />, disabled: !isItem || filtering, onClick: () => setDialog({ kind: 'position', ids }) },
      { key: 'parent', label: 'Mudar pai…', icon: <AdoIcon name="FlowChart" size={16} />, onClick: () => setDialog({ kind: 'parent', ids }) },
      { key: 'assign', label: 'Atribuir a…', icon: <AdoIcon name="Person" size={16} />, onClick: () => setDialog({ kind: 'assign', ids }) },
      { key: 'branch', label: 'Nova branch…', icon: <AdoIcon name="OpenSource" className="size-3.5" />, onClick: () => setDialog({ kind: 'branch', ids }) },
      { key: 'sep2', separator: true },
      { key: 'del', label: 'Excluir', icon: <AdoIcon name="Delete" className="size-3.5" />, danger: true, onClick: () => setDialog({ kind: 'delete', ids }) }
    ]
  }

  const dialogItems = (dialog?.ids ?? []).map((i) => tree.byId.get(i)?.item).filter((w): w is WorkItem => !!w)
  const closeDialog = () => setDialog(null)

  const openAddRoot = () => {
    setNewParent(null)
    setNewErr(null)
    setNewOpen(true)
  }
  const goBoard = () => navigate(`/${org}/${seg(project)}/boards/board?team=${encodeURIComponent(teamName)}&level=${encodeURIComponent(level?.name ?? '')}`)
  const goQuery = () => {
    const closed = [...new Set(types.flatMap((t) => zones.states(t).filter((s) => s.category === 'Completed' || s.category === 'Removed').map((s) => s.name)))]
    const where = [
      '[System.TeamProject] = @project',
      `[System.WorkItemType] IN (${types.map((t) => `'${sq(t)}'`).join(', ')})`,
      ...(closed.length ? [`[System.State] NOT IN (${closed.map((s) => `'${sq(s)}'`).join(', ')})`] : []),
      ...[areaClause(areas.data)].filter((a): a is string => !!a)
    ]
    const wiql = `SELECT [System.Id], [System.WorkItemType], [System.Title], [System.State], [System.AssignedTo], [System.IterationPath], [System.Tags] FROM WorkItems WHERE ${where.join(' AND ')} ORDER BY [Microsoft.VSTS.Common.BacklogPriority] ASC, [System.Id] ASC`
    navigate(`/${org}/${seg(project)}/boards/queries?wiql=${encodeURIComponent(wiql)}`)
  }

  const setOpt = (patch: Partial<DisplayOptions>) => setOpts((o) => ({ ...o, ...patch }))
  const loading = levels.isLoading || ids.isLoading || items.isLoading
  const failed = levels.error ?? ids.error ?? items.error
  const minWidth = 4 + 52 + 36 + cols.reduce((s, k) => s + (Number(/(\d+)px/.exec(colDef(k)?.width ?? '')?.[1]) || 120), 0)
  const levelIterPaths = iterList.map((i) => ({ path: i.path, label: i.name }))

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader title="Backlogs" subtitle={teamName} actions={<ExternalButton url={`https://dev.azure.com/${org}/${encodeURIComponent(project)}/_backlogs`} />}>
        <div className="flex flex-wrap items-center gap-3">
          <Select value={teamName} onChange={(e) => setTeam(e.target.value)} className="h-8 w-auto min-w-44 font-semibold" aria-label="Time">
            {(teams.data ?? []).map((t) => (
              <option key={t.id} value={t.name}>
                {t.name}
              </option>
            ))}
          </Select>
          <Select value={level?.name ?? ''} onChange={(e) => (setLevelName(e.target.value), setOpen(new Map()), setSelected(new Set()))} className="h-8 w-auto min-w-40" aria-label="Nível de backlog">
            {levelList.map((l) => (
              <option key={l.id} value={l.name}>
                {l.name}
              </option>
            ))}
          </Select>
        </div>
      </PageHeader>

      <div role="toolbar" aria-label="Comandos do backlog">
        <Toolbar variant="command">
          <Button variant="primary" icon={<AdoIcon name="CalculatorAddition" className="size-3.5" />} disabled={!level} onClick={openAddRoot}>
            Novo work item
          </Button>
          <Button icon={<AdoIcon name="Grid" size={16} />} disabled={!level} onClick={goBoard}>
            Ver como quadro
          </Button>
          <Button icon={<AdoIcon name="Columns" size={16} />} onClick={() => setColsOpen(true)}>
            Opções de coluna
          </Button>
          <Button icon={<AdoIcon name="DocumentSearch" size={16} />} disabled={!types.length} onClick={goQuery}>
            Criar query
          </Button>
          <IconButton title="Expandir um nível" onClick={expandOne} disabled={!tree.toggles.some((t) => !t.open)}>
            <AdoIcon name="ChevronUnfold10" size={16} />
          </IconButton>
          <IconButton title="Recolher um nível" onClick={collapseOne} disabled={!tree.toggles.some((t) => t.open)}>
            <AdoIcon name="ChevronFold10" size={16} />
          </IconButton>
          <ToolbarGroup end>
            <Popover
              align="right"
              trigger={({ toggle }) => (
                <Button icon={<AdoIcon name="Settings" className="size-3.5" />} onClick={toggle} aria-haspopup="true">
                  Opções de exibição
                </Button>
              )}
            >
              <div className="flex w-64 flex-col gap-0.5 text-sm">
                {(
                  [
                    ['parents', 'Pais'],
                    ['forecast', 'Previsão'],
                    ['inProgress', 'Itens em andamento'],
                    ['completedChildren', 'Filhos concluídos']
                  ] as const
                ).map(([k, label]) => (
                  <label key={k} className="flex h-7 cursor-pointer items-center gap-2 px-1 hover:bg-fill">
                    <input type="checkbox" checked={opts[k]} onChange={(e) => setOpt({ [k]: e.target.checked })} />
                    {label}
                  </label>
                ))}
                {opts.forecast && (
                  <label className="flex items-center gap-2 px-1 py-1 text-[12px] text-muted">
                    Velocidade (pts por sprint)
                    <Input type="number" min={1} value={opts.velocity} onChange={(e) => setOpt({ velocity: Math.max(0, Number(e.target.value) || 0) })} className="w-16" aria-label="Velocidade" />
                  </label>
                )}
                <div className="my-1 border-t border-border" />
                <label className="flex h-7 cursor-pointer items-center gap-2 px-1 hover:bg-fill">
                  <input type="checkbox" checked={opts.planning} onChange={(e) => setOpt({ planning: e.target.checked, mapping: e.target.checked ? false : opts.mapping })} />
                  Planejamento
                </label>
                <label className="flex h-7 cursor-pointer items-center gap-2 px-1 hover:bg-fill">
                  <input type="checkbox" checked={opts.mapping} onChange={(e) => setOpt({ mapping: e.target.checked, planning: e.target.checked ? false : opts.planning })} />
                  Mapeamento
                </label>
              </div>
            </Popover>
          </ToolbarGroup>
        </Toolbar>
      </div>

      <FilterBar filters={filters} onChange={setFilters} extra={<MineToggle active={mineOnly} onChange={setMineOnly} />} items={[...itemList, ...(children.data ?? EMPTY)]} typeNames={[...types, ...childTypes]} iterationPaths={levelIterPaths} />
      <div className="border-b border-border px-6 py-1.5 text-[12px] text-muted">
        {filtering
          ? FILTER_NOTICE
          : selected.size > 1
            ? `${selected.size} itens selecionados: as ações do menu "…" valem para todos. Arraste um item para reordenar, mudar o pai ou mover para um sprint.`
            : 'Arraste um item para reordenar; solte no meio de outra linha para mudar o pai. Ctrl/Shift + clique seleciona vários.'}
      </div>
      {err && <ErrorBox error={err} onRetry={() => setErr(null)} />}

      <DndContext sensors={sensors} onDragMove={onDragMove} onDragEnd={onDragEnd} onDragCancel={() => setHint(null)}>
        <div className="flex min-h-0 flex-1">
          <div className="min-h-0 min-w-0 flex-1 overflow-auto">
            {loading ? (
              <Loading label="Carregando backlog…" />
            ) : failed ? (
              <ErrorBox error={failed} onRetry={() => (levels.refetch(), ids.refetch(), items.refetch())} />
            ) : !level ? (
              <Empty title="Nenhum nível de backlog" />
            ) : tree.rows.length === 0 ? (
              <Empty title="Backlog vazio">Crie um item com “Novo work item” ou ajuste os filtros.</Empty>
            ) : (
              <div style={{ minWidth }}>
                <HeaderRow cols={cols} allSelected={nodeIds.length > 0 && selected.size === nodeIds.length} onToggleAll={() => setSelected(selected.size === nodeIds.length ? new Set() : new Set(nodeIds))} />
                {tree.rows.map((r) =>
                  r.kind === 'group' ? (
                    <GroupRow key={r.key} label={r.label} count={r.count} open={r.open} cols={cols} onToggle={() => toggleNode(-1, r.open)} />
                  ) : r.kind === 'forecast' ? (
                    <ForecastRow key={r.key} label={r.label} dates={r.dates} pts={r.pts} velocity={opts.velocity} cols={cols} />
                  ) : (
                    <BacklogRow
                      key={r.node.item.id}
                      node={r.node}
                      zone={zones.zone(r.node.item.fields['System.WorkItemType'], r.node.item.fields['System.State'])}
                      mine={isMe(me.data, asIdentity(r.node.item.fields['System.AssignedTo']))}
                      cols={cols}
                      selected={selected.has(r.node.item.id)}
                      canDrag={r.node.role === 'item'}
                      hint={hint}
                      iterations={iterList}
                      onToggle={() => toggleNode(r.node.item.id, r.node.open)}
                      onOpen={setOpenId}
                      onSelect={(e) => select(r.node.item.id, e)}
                      onCheck={() => check(r.node.item.id)}
                      onMenu={(x, y) => openMenu(r.node.item.id, x, y)}
                      onMoveIteration={(path) => void moveIteration(targetsFor(r.node.item.id), path)}
                    />
                  )
                )}
              </div>
            )}
          </div>
          {opts.planning && <PlanningPanel iterations={iterList} items={itemList} loading={iterations.isLoading} />}
          {opts.mapping && <MappingPanel parents={candidates.data ?? EMPTY} children={itemList} hasLevelAbove={!!above} loading={candidates.isLoading} />}
        </div>
      </DndContext>
      {busy && <div className="sr-only" role="status">Aplicando alterações…</div>}

      {menu && <ContextMenu x={menu.x} y={menu.y} entries={menuEntries(menu.id)} onClose={() => setMenu(null)} />}

      <SidePanel open={openId !== null} onClose={() => setOpenId(null)} title={openId ? `#${openId}` : ''}>
        {openId !== null && <WorkItemForm org={org} project={project} id={openId} onOpen={setOpenId} onDeleted={() => setOpenId(null)} />}
      </SidePanel>

      <NewItemPanel
        open={newOpen}
        types={newParent ? belowTypes : types}
        parent={newParent}
        hasSelection={selItems.some((w) => orderIds.includes(w.id))}
        busy={busy}
        error={newErr}
        onClose={() => setNewOpen(false)}
        onCreate={(t, title, where) => void createItem(t, title, where)}
      />

      <ColumnOptionsDialog open={colsOpen} value={cols} onClose={() => setColsOpen(false)} onSave={(c) => (setCols(sanitizeColumns(c)), setColsOpen(false))} />
      <PositionDialog
        open={dialog?.kind === 'position'}
        count={dialogItems.length}
        total={orderIds.length}
        onClose={closeDialog}
        onConfirm={(pos) => (closeDialog(), void moveToPosition(dialogItems, pos))}
      />
      <ParentDialog
        open={dialog?.kind === 'parent'}
        candidates={candidates.data ?? EMPTY}
        loading={candidates.isLoading}
        hasLevelAbove={!!above}
        count={dialogItems.length}
        onClose={closeDialog}
        onPick={(p) => (closeDialog(), void changeParent(dialogItems, p))}
      />
      <AssignDialog open={dialog?.kind === 'assign'} org={org} me={me.data} count={dialogItems.length} onClose={closeDialog} onPick={(who) => (closeDialog(), void assign(dialogItems, who))} />
      <BranchDialog open={dialog?.kind === 'branch'} org={org} project={project} items={dialogItems} onClose={closeDialog} onDone={() => (closeDialog(), qc.invalidateQueries({ queryKey: wiKey(org, project) }))} />
      <DeleteDialog
        open={dialog?.kind === 'delete'}
        items={dialogItems}
        busy={busy}
        onClose={closeDialog}
        onConfirm={() => void run(() => eachItem(dialogItems, (w) => deleteWorkItem(org, project, w.id))).then(() => (closeDialog(), setSelected(new Set())))}
      />
    </div>
  )
}
