// Quadro kanban do time (hub Boards > Quadros): colunas com WIP e divisão, raias, cartões configuráveis,
// filtros do portal, arraste (@dnd-kit) e diálogo de configurações. API REST 7.1 (_apis/work/boards/...).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { DndContext, PointerSensor, rectIntersection, useDroppable, useSensor, useSensors, type CollisionDetection, type DragEndEvent } from '@dnd-kit/core'
import { AdoIcon } from '@/components/AdoIcon'
import { ado, adoList, openExternal, seg, webUrl } from '@/lib/api'
import { useScope, useMe, isMe } from '@/lib/context'
import { workItemZone, type Zone } from '@/lib/zones'
import {
  Button,
  Empty,
  ExternalButton,
  IconButton,
  MineToggle,
  PageHeader,
  QueryView,
  Select,
  SidePanel,
  Standings,
  Tabs,
  Toolbar,
  ToolbarGroup,
  ZoneSquare,
  ErrorBox,
  Loading
} from '@/components/ui'
import {
  areaClause,
  asIdentity,
  fetchWorkItems,
  patchWorkItem,
  sq,
  teamPath,
  useBacklogConfig,
  useBacklogLevels,
  useCurrentTeam,
  useStateZones,
  useTeamAreas,
  useTeamIterations,
  useWiqlItems,
  webItemUrl,
  wiKey,
  WI_FIELDS,
  type WorkItem
} from './lib'
import { WorkItemForm } from './WorkItemForm'
import { NewWorkItemModal } from './NewWorkItemModal'
import { BoardCard, CompactRow, DEFAULT_DISPLAY, type CardActions, type ChildInfo, type DisplayOptions } from './boardParts/BoardCards'
import { BoardFilterBar, EMPTY_FILTERS, UNASSIGNED, type BoardFilters } from './boardParts/BoardFilterBar'
import { BoardSettingsDialog } from './boardParts/BoardSettingsDialog'
import { Popover } from './boardParts/Popover'
import {
  boardPath,
  extraFields,
  splitTags,
  useBoardDetail,
  useCardRules,
  useCardSettings,
  useFieldDefs,
  type BoardCol,
  type BoardRow
} from './boardParts/boardApi'

const PREFS_KEY = 'devops-desktop:board:prefs'
interface Prefs {
  display: DisplayOptions
  reorder: boolean
}
function loadPrefs(): Prefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Partial<Prefs>
    return { display: { ...DEFAULT_DISPLAY, ...(raw.display ?? {}) }, reorder: raw.reorder ?? true }
  } catch {
    return { display: DEFAULT_DISPLAY, reorder: true }
  }
}

const DISPLAY_LABELS: [keyof DisplayOptions, string][] = [
  ['id', 'ID'],
  ['assignee', 'Responsável'],
  ['tags', 'Tags'],
  ['effort', 'Esforço'],
  ['fields', 'Campos extras'],
  ['checklist', 'Checklist de tarefas filhas'],
  ['emptyLanes', 'Raias vazias']
]

const CHILD_FIELDS = ['System.Id', 'System.Title', 'System.State', 'System.Parent', 'System.WorkItemType']
const COL_W = 280
const SPLIT_W = 400
const COLLAPSED_W = 44

export function BoardPage() {
  const { org, project } = useScope()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const me = useMe(org)
  const { teamName, teams, setTeam } = useCurrentTeam(org, project)
  const levels = useBacklogLevels(org, project, teamName)
  const [levelName, setLevelName] = useState<string | null>(null)
  const level = levels.data?.find((l) => l.name === levelName) ?? levels.data?.find((l) => l.type === 'requirement') ?? levels.data?.[0]

  const boards = useQuery({
    queryKey: [org, project, 'wi-boards', teamName],
    enabled: !!teamName,
    queryFn: () => adoList<{ id: string; name: string }>({ org, path: `${teamPath(project, teamName)}/_apis/work/boards` })
  })
  const board = boards.data?.find((b) => b.name === level?.name)
  const detail = useBoardDetail(org, project, teamName, board?.id)
  const cardSettings = useCardSettings(org, project, teamName, board?.id)
  const rules = useCardRules(org, project, teamName, board?.id)
  const fieldDefs = useFieldDefs(org, project)
  const areas = useTeamAreas(org, project, teamName)
  const iterations = useTeamIterations(org, project, teamName, 'current')
  const allIterations = useTeamIterations(org, project, teamName)
  const curIter = iterations.data?.[0]
  const backlogCfg = useBacklogConfig(org, project, teamName)

  const [prefs, setPrefs] = useState<Prefs>(loadPrefs)
  const updatePrefs = (p: Prefs) => {
    setPrefs(p)
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(p))
    } catch {
      /* sem armazenamento: vale só nesta sessão */
    }
  }
  const display = prefs.display
  const [sprintOnly, setSprintOnly] = useState(false)
  const [filters, setFilters] = useState<BoardFilters>(EMPTY_FILTERS)
  const [mineOnly, setMineOnly] = useState(false)
  const [colF, setColF] = useState<string | null>(null)
  const [openId, setOpenId] = useState<number | null>(null)
  const [creating, setCreating] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [collapsedCols, setCollapsedCols] = useState<string[]>([])
  const [collapsedLanes, setCollapsedLanes] = useState<string[]>([])
  const [quickAdd, setQuickAdd] = useState(false)
  const [quickTitle, setQuickTitle] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)
  const [full, setFull] = useState(false)
  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === rootRef.current)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])
  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void rootRef.current?.requestFullscreen?.()
  }

  const types = useMemo(() => level?.workItemTypes.map((t) => t.name) ?? [], [level])
  const zones = useStateZones(org, project, types)
  const cf = detail.data?.fields?.columnField?.referenceName
  const rf = detail.data?.fields?.rowField?.referenceName
  const df = detail.data?.fields?.doneField?.referenceName
  const cols = detail.data?.columns ?? []
  const rows = detail.data?.rows ?? []
  const hasLanes = rows.length > 1
  const defaultRow = rows.find((r) => !r.name) ?? rows[0]

  const fields = useMemo(
    () => [...new Set([...WI_FIELDS, cf, rf, df, ...extraFields(cardSettings.data, rules.data)].filter((x): x is string => !!x))],
    [cf, rf, df, cardSettings.data, rules.data]
  )
  const areaWhere = areaClause(areas.data)
  const wiql =
    detail.isSuccess && level && areaWhere && types.length
      ? `SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.WorkItemType] IN (${types.map((t) => `'${sq(t)}'`).join(', ')}) AND ${areaWhere}` +
        (sprintOnly && curIter ? ` AND [System.IterationPath] UNDER '${sq(curIter.path)}'` : '') +
        ' ORDER BY [Microsoft.VSTS.Common.StackRank] ASC, [System.Id] ASC'
      : null
  const items = useWiqlItems(org, project, `board:${level?.name}:${teamName}:${sprintOnly}`, wiql, fields, 200)
  const all = items.data ?? []

  // Tarefas filhas (checklist n/m): só no nível de requisitos
  const taskTypes = backlogCfg.data?.taskTypes ?? []
  const wantChildren = display.checklist && level?.type === 'requirement' && !!areaWhere && taskTypes.length > 0
  const childZones = useStateZones(org, project, taskTypes)
  const childWiql = wantChildren
    ? `SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.WorkItemType] IN (${taskTypes.map((t) => `'${sq(t)}'`).join(', ')}) AND ${areaWhere} AND [System.State] <> 'Removed' ORDER BY [System.Id] DESC`
    : null
  const childItems = useWiqlItems(org, project, `board-children:${teamName}`, childWiql, CHILD_FIELDS, 1500)
  const childrenOf = useMemo(() => {
    const m = new Map<number, ChildInfo[]>()
    for (const c of childItems.data ?? []) {
      const p = Number(c.fields['System.Parent'])
      if (!p) continue
      const done = childZones.zone(c.fields['System.WorkItemType'], c.fields['System.State']) === 'done'
      m.set(p, [...(m.get(p) ?? []), { item: c, done }])
    }
    for (const l of m.values()) l.sort((a, b) => a.item.id - b.item.id)
    return m
  }, [childItems.data, childZones])

  // Item pai (filtro): títulos dos pais dos itens do quadro
  const parentIds = useMemo(() => [...new Set(all.map((w) => Number(w.fields['System.Parent'])).filter(Boolean))].slice(0, 200), [all])
  const parents = useQuery({
    queryKey: [...wiKey(org, project), 'board-parents', parentIds.join(',')],
    enabled: parentIds.length > 0,
    queryFn: () => fetchWorkItems(org, project, parentIds, ['System.Id', 'System.Title'])
  })

  const colOf = (w: WorkItem): BoardCol | undefined => {
    const v = cf ? w.fields[cf] : undefined
    const byName = v ? cols.find((c) => c.name === v) : undefined
    if (byName) return byName
    const t = w.fields['System.WorkItemType']
    const s = w.fields['System.State']
    return cols.find((c) => c.stateMappings?.[t] === s) ?? cols[0]
  }
  const laneOf = (w: WorkItem): BoardRow | undefined => (hasLanes && rf ? rows.find((r) => !!r.name && r.name === w.fields[rf]) : undefined) ?? defaultRow
  const isDone = (w: WorkItem) => !!df && w.fields[df] === true
  const colZone = (c: BoardCol): Zone => {
    const t = types.find((x) => c.stateMappings?.[x])
    return t ? zones.zone(t, c.stateMappings![t]) : workItemZone(undefined, c.name)
  }
  const isCompact = (c: BoardCol, i: number) => c.columnType === 'outgoing' && i === cols.length - 1
  const canCollapse = (i: number) => i === 0 || i === cols.length - 1
  const isMineW = (w: WorkItem) => isMe(me.data, asIdentity(w.fields['System.AssignedTo']))
  const personKey = (w: WorkItem) => asIdentity(w.fields['System.AssignedTo'])?.displayName ?? UNASSIGNED

  const options = useMemo(() => {
    const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
    return {
      types: types.map((t) => ({ value: t, label: t })),
      assignees: [{ value: UNASSIGNED, label: 'Não atribuído' }, ...uniq(all.map(personKey).filter((x) => x !== UNASSIGNED)).map((v) => ({ value: v, label: v }))],
      tags: uniq(all.flatMap((w) => splitTags(w.fields['System.Tags']))).map((v) => ({ value: v, label: v })),
      iterations: (allIterations.data ?? []).map((i) => ({ value: i.path, label: i.name })),
      areas: uniq(all.map((w) => String(w.fields['System.AreaPath'] ?? ''))).map((v) => ({ value: v, label: v })),
      parents: parentIds.map((id) => ({ value: String(id), label: `#${id} ${parents.data?.find((p) => p.id === id)?.fields['System.Title'] ?? ''}`.trim() }))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [types, all, allIterations.data, parentIds, parents.data])

  const shown = all.filter((w) => {
    const f = w.fields
    if (mineOnly && !isMineW(w)) return false
    if (filters.types.length && !filters.types.includes(f['System.WorkItemType'])) return false
    if (filters.assignees.length && !filters.assignees.includes(personKey(w))) return false
    if (filters.tags.length && !splitTags(f['System.Tags']).some((t) => filters.tags.includes(t))) return false
    if (filters.iterations.length && !filters.iterations.includes(f['System.IterationPath'])) return false
    if (filters.areas.length && !filters.areas.includes(f['System.AreaPath'])) return false
    if (filters.parents.length && !filters.parents.includes(String(f['System.Parent'] ?? ''))) return false
    if (filters.text.trim()) {
      const t = filters.text.trim().toLowerCase()
      const hay = [f['System.Title'], f['System.Tags'], asIdentity(f['System.AssignedTo'])?.displayName, f['System.State']].map((x) => String(x ?? '').toLowerCase()).join(' ')
      if (!hay.includes(t) && String(w.id) !== t.replace('#', '')) return false
    }
    return true
  })
  const countOf = (c: BoardCol) => all.filter((w) => colOf(w)?.name === c.name).length
  const standings = cols.map((c) => ({ key: c.name, label: c.name, zone: colZone(c), count: countOf(c) }))

  const refresh = () => qc.invalidateQueries({ queryKey: wiKey(org, project) })
  const fail = (e: unknown) => setErr(e instanceof Error ? e.message : String(e))

  // ---- escrita (cada ação grava só o item tocado)
  const place = useMutation({
    mutationFn: ({ w, col, lane, done }: { w: WorkItem; col: BoardCol; lane?: BoardRow; done?: boolean }) => {
      const ops: { op: string; path: string; value?: unknown }[] = []
      if (cf && w.fields[cf] !== col.name) ops.push({ op: 'add', path: `/fields/${cf}`, value: col.name })
      const st = col.stateMappings?.[w.fields['System.WorkItemType']]
      if (st && st !== w.fields['System.State']) ops.push({ op: 'add', path: '/fields/System.State', value: st })
      if (df) {
        const want = col.isSplit ? !!done : false
        if (want !== isDone(w) && (want || isDone(w))) ops.push({ op: 'add', path: `/fields/${df}`, value: want })
      }
      if (rf && lane) {
        const cur = w.fields[rf]
        if (lane.name) {
          if (cur !== lane.name) ops.push({ op: 'add', path: `/fields/${rf}`, value: lane.name })
        } else if (cur) ops.push({ op: 'remove', path: `/fields/${rf}` })
      }
      if (!ops.length) return Promise.resolve(null)
      return patchWorkItem(org, project, w.id, ops)
    },
    onSuccess: () => {
      setErr(null)
      void refresh()
    },
    onError: fail
  })
  const patch = useMutation({
    mutationFn: ({ w, ops }: { w: WorkItem; ops: { op: string; path: string; value?: unknown }[] }) => patchWorkItem(org, project, w.id, ops),
    onSuccess: () => {
      setErr(null)
      void refresh()
    },
    onError: fail
  })
  const reorder = useMutation({
    mutationFn: ({ w, nextId, previousId }: { w: WorkItem; nextId?: number; previousId?: number }) =>
      ado({ org, path: `${teamPath(project, teamName)}/_apis/work/workitemsorder`, method: 'PATCH', body: { ids: [w.id], parentId: 0, previousId: previousId ?? 0, nextId: nextId ?? 0 } }),
    onSuccess: () => {
      setErr(null)
      void refresh()
    },
    onError: fail
  })
  const createItem = useMutation({
    mutationFn: async ({ title, type, parent }: { title: string; type: string; parent?: WorkItem }) => {
      const ops: { op: string; path: string; value: unknown }[] = [{ op: 'add', path: '/fields/System.Title', value: title }]
      const area = parent?.fields['System.AreaPath'] ?? areas.data?.defaultValue
      const iter = parent?.fields['System.IterationPath'] ?? (sprintOnly ? curIter?.path : curIter?.path)
      if (area) ops.push({ op: 'add', path: '/fields/System.AreaPath', value: area })
      if (iter) ops.push({ op: 'add', path: '/fields/System.IterationPath', value: iter })
      if (parent) ops.push({ op: 'add', path: '/relations/-', value: { rel: 'System.LinkTypes.Hierarchy-Reverse', url: parent.url } })
      return ado<{ id: number }>({ org, path: `${seg(project)}/_apis/wit/workitems/$${seg(type)}`, method: 'POST', contentType: 'application/json-patch+json', body: ops })
    },
    onSuccess: () => {
      setErr(null)
      void refresh()
    },
    onError: fail
  })
  const remove = useMutation({
    mutationFn: (w: WorkItem) => ado({ org, path: `${seg(project)}/_apis/wit/workitems/${w.id}`, method: 'DELETE' }),
    onSuccess: () => {
      setErr(null)
      void refresh()
    },
    onError: fail
  })

  const firstItemOfColumn = (w: WorkItem) => {
    const c = colOf(w)
    const l = laneOf(w)
    return all.find((x) => x.id !== w.id && colOf(x)?.name === c?.name && (!hasLanes || laneOf(x)?.id === l?.id))
  }

  const actions: CardActions = {
    onOpen: setOpenId,
    onRename: (w, title) => patch.mutate({ w, ops: [{ op: 'add', path: '/fields/System.Title', value: title }] }),
    onMoveIteration: (w, path) => patch.mutate({ w, ops: [{ op: 'add', path: '/fields/System.IterationPath', value: path }] }),
    onMoveColumn: (w, col) => place.mutate({ w, col, lane: hasLanes ? laneOf(w) : undefined, done: false }),
    onMoveTop: (w) => {
      const first = firstItemOfColumn(w)
      if (first) reorder.mutate({ w, nextId: first.id })
    },
    onAddChild: async (w, title) => {
      const type = taskTypes[0]
      if (type) await createItem.mutateAsync({ title, type, parent: w }).catch(() => undefined)
    },
    onToggleChild: (c, done) => {
      const type = c.fields['System.WorkItemType']
      const states = childZones.states(type)
      const target = done ? states.find((s) => s.category === 'Completed') : states.find((s) => s.category === 'Proposed') ?? states.find((s) => s.category === 'InProgress')
      if (!target) return setErr(`Não encontrei o estado ${done ? 'concluído' : 'inicial'} do tipo ${type}.`)
      patch.mutate({ w: c, ops: [{ op: 'add', path: '/fields/System.State', value: target.name }] })
    },
    onDelete: (w) => {
      if (window.confirm(`Excluir o item #${w.id} "${w.fields['System.Title']}"? Ele vai para a lixeira do Azure DevOps.`)) remove.mutate(w)
    },
    onNewBranch: (w) => openExternal(webItemUrl(org, project, w.id))
  }

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))
  // O cartão arrastado também é uma área de soltar: ignora a si mesmo para não "cair" no próprio lugar
  const collide: CollisionDetection = (args) =>
    rectIntersection({ ...args, droppableContainers: args.droppableContainers.filter((c) => c.id !== `card-${String(args.active.id).replace('wi-', '')}`) })
  const onDragEnd = (e: DragEndEvent) => {
    const w = e.active.data.current?.item as WorkItem | undefined
    const o = e.over?.data.current as { col?: BoardCol; lane?: BoardRow; done?: boolean; before?: WorkItem } | undefined
    if (!w || !o?.col) return
    if (o.before?.id === w.id) return
    const sameCol = colOf(w)?.name === o.col.name
    const sameLane = !hasLanes || laneOf(w)?.id === o.lane?.id
    const sameDone = !o.col.isSplit || isDone(w) === !!o.done
    if (sameCol && sameLane && sameDone) {
      if (prefs.reorder && o.before) reorder.mutate({ w, nextId: o.before.id })
      return
    }
    place.mutate({ w, col: o.col, lane: hasLanes ? o.lane : undefined, done: o.done })
  }

  const visibleCols = cols.filter((c) => !colF || c.name === colF)
  const boardUrl = board ? webUrl(org, `${seg(project)}/${seg(teamName)}/_boards/board/t/${seg(teamName)}/${seg(board.name)}`) : null
  const colWidth = (c: BoardCol) => (collapsedCols.includes(c.id) ? COLLAPSED_W : c.isSplit ? SPLIT_W : COL_W)
  const toggleIn = (list: string[], set: (v: string[]) => void, id: string) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id])

  const quickCreate = () => {
    const t = quickTitle.trim()
    const type = level?.workItemTypes[0]?.name
    if (!t || !type) return setQuickAdd(false)
    setQuickTitle('')
    setQuickAdd(false)
    createItem.mutate({ title: t, type })
  }

  const cardFor = (w: WorkItem, lane: BoardRow | undefined) => (
    <BoardCard
      key={w.id}
      w={w}
      zone={zones.zone(w.fields['System.WorkItemType'], w.fields['System.State'])}
      mine={isMineW(w)}
      cols={cols}
      col={colOf(w)}
      lane={lane}
      done={isDone(w)}
      iterations={allIterations.data ?? []}
      cardSettings={cardSettings.data}
      rules={rules.data}
      fieldDefs={fieldDefs.data}
      display={display}
      subtasks={childrenOf.get(w.id) ?? []}
      canAddChild={level?.type === 'requirement' && taskTypes.length > 0}
      actions={actions}
    />
  )

  const renderCell = (c: BoardCol, i: number, lane: BoardRow | undefined) => {
    const inCell = shown.filter((w) => colOf(w)?.name === c.name && (!hasLanes || laneOf(w)?.id === lane?.id))
    if (collapsedCols.includes(c.id)) {
      return (
        <DropCell key={`${c.id}-${lane?.id ?? 'all'}`} id={`cell-${c.id}-${lane?.id ?? 'all'}`} data={{ col: c, lane, done: false }} width={COLLAPSED_W} className="items-center py-2 text-muted">
          <span className="narrow text-[12px] font-semibold">{inCell.length}</span>
        </DropCell>
      )
    }
    if (isCompact(c, i)) {
      return (
        <DropCell key={`${c.id}-${lane?.id ?? 'all'}`} id={`cell-${c.id}-${lane?.id ?? 'all'}`} data={{ col: c, lane, done: false }} width={colWidth(c)}>
          {inCell.map((w) => (
            <CompactRow key={w.id} w={w} zone={zones.zone(w.fields['System.WorkItemType'], w.fields['System.State'])} mine={isMineW(w)} onOpen={setOpenId} />
          ))}
          {inCell.length === 0 && <div className="py-3 text-center text-[12px] text-muted">Vazio</div>}
        </DropCell>
      )
    }
    const sub = (done: boolean | undefined) => {
      const list = c.isSplit ? inCell.filter((w) => isDone(w) === !!done) : inCell
      return (
        <DropCell key={`${c.id}-${lane?.id ?? 'all'}-${done}`} id={`cell-${c.id}-${lane?.id ?? 'all'}-${done}`} data={{ col: c, lane, done }} width={c.isSplit ? SPLIT_W / 2 - 4 : COL_W}>
          {i === 0 && !done && (!hasLanes || lane?.id === rows[0]?.id) && quickAdd && (
            <input
              autoFocus
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              onBlur={() => !quickTitle.trim() && setQuickAdd(false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') quickCreate()
                if (e.key === 'Escape') setQuickAdd(false)
              }}
              placeholder="Digite o título e tecle Enter"
              aria-label="Título do novo item"
              className="h-8 w-full rounded-sm border border-focus bg-surface px-2 text-sm text-fg outline-none"
            />
          )}
          {list.map((w) => cardFor(w, lane))}
          {list.length === 0 && !(quickAdd && i === 0) && <div className="py-3 text-center text-[12px] text-muted">Vazio</div>}
        </DropCell>
      )
    }
    return c.isSplit ? (
      <div key={`${c.id}-${lane?.id ?? 'all'}`} className="flex shrink-0 gap-2" style={{ width: SPLIT_W }}>
        {sub(false)}
        {sub(true)}
      </div>
    ) : (
      sub(undefined)
    )
  }

  const renderHeader = (c: BoardCol, i: number) => {
    const n = countOf(c)
    const limit = c.itemLimit ?? 0
    const state = limit > 0 ? (n > limit ? 'over' : n === limit ? 'full' : 'ok') : 'none'
    const collapsed = collapsedCols.includes(c.id)
    if (collapsed) {
      return (
        <button
          key={c.id}
          type="button"
          title={`Expandir ${c.name}`}
          aria-label={`Expandir coluna ${c.name}`}
          onClick={() => toggleIn(collapsedCols, setCollapsedCols, c.id)}
          style={{ width: COLLAPSED_W }}
          className="flex h-32 shrink-0 flex-col items-center gap-1 border-b border-border pt-1 hover:bg-fill"
        >
          <AdoIcon name="ChevronRight" className="size-3.5 text-muted" />
          <span className="text-sm font-semibold [writing-mode:vertical-rl]">{c.name}</span>
        </button>
      )
    }
    return (
      <div key={c.id} style={{ width: colWidth(c) }} className="shrink-0">
        <div className="flex h-8 items-center gap-2 border-b border-border">
          <ZoneSquare zone={colZone(c)} />
          <span className="truncate text-sm font-semibold" title={c.name}>
            {c.name}
          </span>
          <span className="narrow text-[15px] font-semibold">{n}</span>
          {limit > 0 && (
            <span
              className={`narrow rounded-sm px-1 text-[12px] font-semibold ${state === 'over' ? 'bg-zone-fail/15 text-fail-ink' : state === 'full' ? 'bg-zone-progress/20 text-progress-ink' : 'text-muted'}`}
              title={`Limite de WIP: ${limit}`}
            >
              {n}/{limit}
            </span>
          )}
          {c.description && (
            <Popover
              trigger={({ toggle }) => (
                <IconButton title="Definição de pronto" onClick={toggle} className="size-6">
                  <AdoIcon name="Info" className="size-3.5" />
                </IconButton>
              )}
              width={260}
            >
              {() => (
                <div className="px-3 py-2 text-sm whitespace-pre-wrap">
                  <div className="text-sm font-semibold mb-1">Definição de pronto</div>
                  {c.description}
                </div>
              )}
            </Popover>
          )}
          <span className="flex-1" />
          {i === 0 && (
            <IconButton title="Novo item no topo da coluna" onClick={() => setQuickAdd(true)} disabled={!level} className="size-6">
              <AdoIcon name="CalculatorAddition" className="size-3.5" />
            </IconButton>
          )}
          {canCollapse(i) && (
            <IconButton title="Recolher coluna" onClick={() => toggleIn(collapsedCols, setCollapsedCols, c.id)} className="size-6">
              <AdoIcon name="ChevronDown" className="size-3.5 rotate-90" />
            </IconButton>
          )}
        </div>
        {c.isSplit && (
          <div className="flex gap-2 pt-1 text-[12px] text-muted">
            <span className="flex-1">Fazendo</span>
            <span className="flex-1">Concluído</span>
          </div>
        )}
      </div>
    )
  }

  const header = (
    <PageHeader
      title="Quadro"
      subtitle={
        // Seletor de time nunca encolhe nem quebra (sempre visível); o sprint atual é o que cede, com reticências
        <span className="flex min-w-0 flex-nowrap items-center gap-3">
          <Select value={teamName} onChange={(e) => setTeam(e.target.value)} className="h-8 w-auto min-w-44 shrink-0 font-semibold" aria-label="Time">
            {(teams.data ?? []).map((t) => (
              <option key={t.id} value={t.name}>
                {t.name}
              </option>
            ))}
          </Select>
          {curIter && (
            <button
              type="button"
              aria-pressed={sprintOnly}
              title="Mostrar só o sprint atual"
              onClick={() => setSprintOnly((v) => !v)}
              className={`colhead min-w-0 truncate rounded-sm px-1 hover:text-fg ${sprintOnly ? 'text-fg underline decoration-2 underline-offset-4' : ''}`}
            >
              {curIter.name}
              {fmtRange(curIter.attributes?.startDate, curIter.attributes?.finishDate) && ` · ${fmtRange(curIter.attributes?.startDate, curIter.attributes?.finishDate)}`}
            </button>
          )}
        </span>
      }
      actions={
        <>
          {boardUrl && <ExternalButton url={boardUrl} label="Configurar quadro" />}
          <Button
            variant="ghost"
            icon={<AdoIcon name="ListTree" size={16} />}
            disabled={!level}
            onClick={() => navigate(`/${org}/${seg(project)}/boards/backlogs?team=${encodeURIComponent(teamName)}&level=${encodeURIComponent(level?.name ?? '')}`)}
          >
            Ver como backlog
          </Button>
          <Popover
            align="right"
            trigger={({ toggle }) => (
              <Button variant="ghost" icon={<AdoIcon name="EyeShow" className="size-3.5" />} onClick={toggle}>
                Opções de exibição
              </Button>
            )}
          >
            {() => (
              <div className="flex flex-col py-1">
                {DISPLAY_LABELS.map(([k, label]) => (
                  <label key={k} className="flex min-h-7 cursor-pointer items-center gap-2 px-3 text-sm whitespace-nowrap hover:bg-fill">
                    <input type="checkbox" checked={display[k]} onChange={(e) => updatePrefs({ ...prefs, display: { ...display, [k]: e.target.checked } })} />
                    {label}
                  </label>
                ))}
              </div>
            )}
          </Popover>
          <IconButton title={full ? 'Sair da tela cheia' : 'Tela cheia'} onClick={toggleFull}>
            {full ? <AdoIcon name="Minimize" size={16} /> : <AdoIcon name="Maximize" size={16} />}
          </IconButton>
          <IconButton title="Configurações do quadro" onClick={() => setSettingsOpen(true)} disabled={!board}>
            <AdoIcon name="Settings" className="size-4" />
          </IconButton>
          <Button variant="primary" icon={<AdoIcon name="CalculatorAddition" className="size-3.5" />} onClick={() => setCreating(true)} disabled={!level}>
            Novo item
          </Button>
        </>
      }
    >
      {(levels.data?.length ?? 0) > 0 && (
        <Tabs tabs={(levels.data ?? []).map((l) => ({ key: l.name, label: l.name }))} value={level?.name ?? ''} onChange={(k) => setLevelName(k)} />
      )}
    </PageHeader>
  )

  if (!teamName && teams.isSuccess) return <div className="flex min-h-0 flex-1 flex-col">{header}<Empty title="Nenhum time neste projeto" /></div>

  const lanesToShow = rows.filter((lane) => {
    const n = all.filter((w) => laneOf(w)?.id === lane.id).length
    if (n === 0 && !lane.name) return false
    if (n === 0 && !display.emptyLanes) return false
    return true
  })

  return (
    <div ref={rootRef} className={`flex min-h-0 flex-1 flex-col ${full ? 'bg-surface' : ''}`}>
      {header}
      <Toolbar>
        {/* Contadores direto na Toolbar: ocupam uma linha própria que quebra; o resto fica na linha de baixo */}
        <QueryView query={items}>{() => <Standings items={standings} value={colF} onSelect={(k) => setColF(k)} />}</QueryView>
        <ToolbarGroup wrap>
          {colF && (
            <Button variant="ghost" onClick={() => setColF(null)}>
              Mostrar todas as colunas
            </Button>
          )}
          <MineToggle active={mineOnly} onChange={setMineOnly} count={all.filter(isMineW).length} />
        </ToolbarGroup>
        <BoardFilterBar filters={filters} onChange={setFilters} options={options} />
      </Toolbar>
      {err && <ErrorBox error={err} onRetry={() => setErr(null)} />}

      <div className="min-h-0 flex-1 overflow-auto p-4">
        {!level || boards.isLoading || detail.isLoading || areas.isLoading ? (
          <Loading label="Carregando quadro…" />
        ) : boards.isError || detail.isError || areas.isError || items.isError ? (
          <ErrorBox error={boards.error ?? detail.error ?? areas.error ?? items.error} onRetry={() => (boards.refetch(), detail.refetch(), areas.refetch(), items.refetch())} />
        ) : !board ? (
          <Empty title="Este nível não tem quadro">Escolha outro nível de backlog.</Empty>
        ) : !areaWhere ? (
          <Empty title="Time sem áreas configuradas" />
        ) : items.isLoading ? (
          <Loading label="Carregando itens…" />
        ) : (
          <DndContext sensors={sensors} collisionDetection={collide} onDragEnd={onDragEnd}>
            <div className="flex w-max min-w-full flex-col gap-3">
              <div className="flex items-start gap-4">{visibleCols.map((c) => renderHeader(c, cols.indexOf(c)))}</div>
              {hasLanes ? (
                lanesToShow.map((lane) => {
                  const laneCount = all.filter((w) => laneOf(w)?.id === lane.id).length
                  const closed = collapsedLanes.includes(lane.id)
                  return (
                    <section key={lane.id} aria-label={`Raia ${lane.name ?? 'Padrão'}`}>
                      <button
                        type="button"
                        aria-expanded={!closed}
                        onClick={() => toggleIn(collapsedLanes, setCollapsedLanes, lane.id)}
                        className="mb-2 flex h-7 w-full items-center gap-2 border-b border-border text-left hover:bg-fill"
                      >
                        {closed ? <AdoIcon name="ChevronRight" className="size-3.5 text-muted" /> : <AdoIcon name="ChevronDown" className="size-3.5 text-muted" />}
                        <span className="text-sm font-semibold">{lane.name ?? 'Padrão'}</span>
                        <span className="narrow text-muted">{laneCount}</span>
                      </button>
                      {!closed && <div className="flex items-start gap-4">{visibleCols.map((c) => renderCell(c, cols.indexOf(c), lane))}</div>}
                    </section>
                  )
                })
              ) : (
                <div className="flex items-start gap-4">{visibleCols.map((c) => renderCell(c, cols.indexOf(c), undefined))}</div>
              )}
            </div>
          </DndContext>
        )}
      </div>

      <SidePanel open={openId !== null} onClose={() => setOpenId(null)} title={openId ? `#${openId}` : ''}>
        {openId !== null && <WorkItemForm org={org} project={project} id={openId} onOpen={setOpenId} onDeleted={() => setOpenId(null)} />}
      </SidePanel>

      <NewWorkItemModal
        org={org}
        project={project}
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(id) => {
          setCreating(false)
          setOpenId(id)
        }}
        areaPath={areas.data?.defaultValue}
        iterationPath={sprintOnly ? curIter?.path : undefined}
        defaultType={level?.workItemTypes[0]?.name}
      />

      {board && (
        <BoardSettingsDialog
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          ctx={{ org, project, team: teamName, board, detail: detail.data, types }}
          reorder={prefs.reorder}
          onReorderChange={(v) => updatePrefs({ ...prefs, reorder: v })}
        />
      )}
    </div>
  )
}

function fmtRange(a?: string, b?: string) {
  if (!a || !b) return ''
  const f = (d: string) => new Date(d).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })
  return `${f(a)} – ${f(b)}`
}

function DropCell({ id, data, width, className, children }: { id: string; data: object; width: number; className?: string; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id, data })
  return (
    <div
      ref={setNodeRef}
      style={{ width }}
      className={`flex min-h-16 shrink-0 flex-col gap-2 rounded-sm transition-colors duration-150 ${isOver ? 'bg-surface-2 outline-2 outline-dashed outline-focus' : ''} ${className ?? ''}`}
    >
      {children}
    </div>
  )
}
