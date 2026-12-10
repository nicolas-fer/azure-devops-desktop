import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { addDays, differenceInCalendarDays, format, startOfMonth, endOfMonth, min as minDate, max as maxDate } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, ChevronLeft, Settings, ZoomIn, ZoomOut, Calendar } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
import { seg, webUrl } from '@/lib/api'
import { isMe, useMe, useScope } from '@/lib/context'
import type { Zone } from '@/lib/zones'
import {
  Avatar,
  Badge,
  Button,
  Empty,
  ErrorBox,
  ExternalButton,
  IconButton,
  IdCell,
  Loading,
  PageHeader,
  SidePanel,
  StateLabel,
  Toolbar,
  ZoneStripe
} from '@/components/ui'
import { patchWorkItem, shortDate, typeIcon, useStateZones, wiKey } from '../lib'
import { WorkItemForm } from '../WorkItemForm'
import {
  DEFAULT_CARD_FIELDS,
  matchesClauses,
  parseTimelineItem,
  plansKey,
  useDeliveryPlan,
  useDeliveryTimeline,
  usePlanFavorites,
  type CardStyleRule,
  type ParsedTimelineItem,
  type PlanCardFields,
  type TagStyleRule,
  type TimelineIterationData
} from './plansApi'

const ZOOM_LEVELS = [8, 12, 18, 26]

function TimelineCard({
  item,
  teamId,
  iterPath,
  zone,
  mine,
  cardFields,
  cardStyles,
  tagStyles,
  onOpen
}: {
  item: ParsedTimelineItem
  teamId: string
  iterPath: string
  zone: Zone
  mine: boolean
  cardFields: PlanCardFields
  cardStyles: CardStyleRule[]
  tagStyles: TagStyleRule[]
  onOpen: (id: number) => void
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `${teamId}::${item.id}`,
    data: { itemId: item.id, sourceIterPath: iterPath }
  })

  const matchedStyle = cardStyles.find((s) => s.isEnabled && matchesClauses(item.fields, s.clauses))
  const bgStyle = matchedStyle?.settings?.['background-color']
  const { icon: Icon, color } = typeIcon(item.workItemType)

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onClick={() => onOpen(item.id)}
      style={{
        transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
        backgroundColor: bgStyle || undefined
      }}
      className={`group relative flex cursor-pointer overflow-hidden rounded-md bg-surface shadow-sm text-left transition-colors hover:bg-row-hover ${
        isDragging ? 'z-30 opacity-80 shadow-md' : ''
      }`}
    >
      <ZoneStripe zone={zone} mine={mine} />
      <div className="flex min-w-0 flex-1 flex-col gap-1 p-2">
        <div className="flex items-start gap-1.5">
          <Icon className="mt-0.5 size-3.5 shrink-0" style={{ color }} />
          <div className="min-w-0 flex-1 text-[12px] leading-4 font-medium">
            {cardFields.showId !== false && <IdCell className="mr-1 text-muted">#{item.id}</IdCell>}
            <span className="break-words">{item.title}</span>
          </div>
        </div>

        {(cardFields.showState !== false || cardFields.showAssignedTo !== false) && (
          <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5">
            {cardFields.showState !== false && <StateLabel zone={zone}>{item.state}</StateLabel>}
            {cardFields.showAssignedTo !== false && item.assignedTo && (
              <span className="inline-flex min-w-0 items-center gap-1 text-[11px] text-muted">
                {cardFields.assignedToDisplayFormat !== 'fullName' && <Avatar identity={item.assignedTo} size={16} />}
                {cardFields.assignedToDisplayFormat !== 'avatarOnly' && (
                  <span className="max-w-28 truncate">{item.assignedTo.displayName}</span>
                )}
              </span>
            )}
          </div>
        )}

        {cardFields.showTags !== false && item.tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {item.tags.slice(0, 3).map((tag) => {
              const tc = tagStyles.find((t) => t.isEnabled && t.name.toLowerCase() === tag.toLowerCase())?.settings?.['background-color']
              return tc ? (
                <span
                  key={tag}
                  style={{ backgroundColor: tc }}
                  className="inline-flex h-[18px] items-center rounded-sm px-1.5 text-2xs font-medium text-white"
                >
                  {tag}
                </span>
              ) : (
                <Badge key={tag}>{tag}</Badge>
              )
            })}
          </div>
        )}

        {(cardFields.additionalFields ?? []).map((af) => {
          const val = item.fields[af.referenceName]
          if (val === undefined || val === null || val === '') return null
          return (
            <div key={af.referenceName} className="truncate text-[11px] text-muted">
              <span className="font-medium">{af.displayName ?? af.referenceName}:</span> {String(val)}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function IterationColumn({
  teamId,
  iteration,
  leftPx,
  widthPx,
  items,
  zoneOf,
  me,
  cardFields,
  cardStyles,
  tagStyles,
  onOpen
}: {
  teamId: string
  iteration: TimelineIterationData
  leftPx: number
  widthPx: number
  items: ParsedTimelineItem[]
  zoneOf: (type?: string, state?: string) => Zone
  me?: { id: string; uniqueName: string }
  cardFields: PlanCardFields
  cardStyles: CardStyleRule[]
  tagStyles: TagStyleRule[]
  onOpen: (id: number) => void
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `${teamId}::${iteration.path}`,
    data: { iterationPath: iteration.path }
  })

  return (
    <div
      ref={setNodeRef}
      style={{ left: leftPx, width: widthPx }}
      className={`absolute top-0 bottom-0 flex flex-col border-r border-border transition-colors ${
        isOver ? 'bg-focus/10' : 'bg-surface/40'
      }`}
    >
      <div className="flex items-center justify-between border-b border-border bg-surface-2/80 px-2 py-1">
        <span className="truncate text-[12px] font-semibold" title={iteration.path}>
          {iteration.name}
        </span>
        <span className="narrow ml-1 shrink-0 text-[11px] text-muted">
          {shortDate(iteration.startDate)}–{shortDate(iteration.finishDate)}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 overflow-y-auto p-1.5">
        {items.map((item) => (
          <TimelineCard
            key={item.id}
            item={item}
            teamId={teamId}
            iterPath={iteration.path}
            zone={zoneOf(item.workItemType, item.state)}
            mine={isMe(me, item.assignedTo)}
            cardFields={cardFields}
            cardStyles={cardStyles}
            tagStyles={tagStyles}
            onOpen={onOpen}
          />
        ))}
      </div>
    </div>
  )
}

export function PlanTimelineView() {
  const { org, project } = useScope()
  const { planId } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const me = useMe(org)
  const { favSet, toggle } = usePlanFavorites(org, project)

  const [windowStart, setWindowStart] = useState<Date>(() => addDays(new Date(), -30))
  const [windowEnd, setWindowEnd] = useState<Date>(() => addDays(new Date(), 60))
  const [zoomIdx, setZoomIdx] = useState(1)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [openItemId, setOpenItemId] = useState<number | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  const pxPerDay = ZOOM_LEVELS[zoomIdx] ?? 12
  const startIso = windowStart.toISOString()
  const endIso = windowEnd.toISOString()

  const planQ = useDeliveryPlan(org, project, planId)
  const timelineQ = useDeliveryTimeline(org, project, planId, startIso, endIso)

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))

  const moveMutation = useMutation({
    mutationFn: ({ id, iterationPath }: { id: number; iterationPath: string }) =>
      patchWorkItem(org, project, id, [{ op: 'add', path: '/fields/System.IterationPath', value: iterationPath }]),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [...plansKey(org, project), planId, 'timeline'] })
      qc.invalidateQueries({ queryKey: wiKey(org, project) })
    }
  })

  const allTypes = useMemo(() => {
    const set = new Set<string>()
    for (const t of timelineQ.data?.teams ?? []) {
      for (const wt of t.backlog?.workItemTypes ?? []) set.add(wt)
      for (const it of t.iterations ?? []) {
        for (const row of it.workItems ?? []) {
          const parsed = parseTimelineItem(row, t.fieldReferenceNames)
          if (parsed?.workItemType) set.add(parsed.workItemType)
        }
      }
    }
    return [...set]
  }, [timelineQ.data])

  const { zone } = useStateZones(org, project, allTypes)

  const totalDays = Math.max(1, differenceInCalendarDays(windowEnd, windowStart) + 1)
  const timelineWidth = totalDays * pxPerDay

  const months = useMemo(() => {
    const out: { key: string; label: string; left: number; width: number }[] = []
    let cursor = startOfMonth(windowStart)
    while (cursor <= windowEnd) {
      const mStart = maxDate([cursor, windowStart])
      const mEnd = minDate([endOfMonth(cursor), windowEnd])
      const left = differenceInCalendarDays(mStart, windowStart) * pxPerDay
      const days = differenceInCalendarDays(mEnd, mStart) + 1
      if (days > 0) {
        out.push({
          key: format(cursor, 'yyyy-MM'),
          label: format(cursor, 'MMMM yyyy', { locale: ptBR }),
          left,
          width: days * pxPerDay
        })
      }
      cursor = addDays(endOfMonth(cursor), 1)
    }
    return out
  }, [windowStart, windowEnd, pxPerDay])

  const todayLeft = useMemo(() => {
    const diff = differenceInCalendarDays(new Date(), windowStart)
    if (diff < 0 || diff > totalDays) return null
    return diff * pxPerDay
  }, [windowStart, totalDays, pxPerDay])

  const goToday = () => {
    const nextStart = addDays(new Date(), -30)
    const nextEnd = addDays(new Date(), 60)
    setWindowStart(nextStart)
    setWindowEnd(nextEnd)
    requestAnimationFrame(() => {
      if (scrollRef.current) {
        const targetX = Math.max(0, 30 * pxPerDay - scrollRef.current.clientWidth / 3)
        scrollRef.current.scrollTo({ left: targetX, behavior: 'smooth' })
      }
    })
  }

  const shiftWindow = (days: number) => {
    setWindowStart((d) => addDays(d, days))
    setWindowEnd((d) => addDays(d, days))
  }

  const teams = timelineQ.data?.teams ?? []
  const allCollapsed = teams.length > 0 && teams.every((t) => collapsed.has(t.id))
  const toggleAll = () => {
    if (allCollapsed) setCollapsed(new Set())
    else setCollapsed(new Set(teams.map((t) => t.id)))
  }

  const toggleTeam = (id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const onDragEnd = (e: DragEndEvent) => {
    const activeData = e.active.data.current as { itemId?: number; sourceIterPath?: string } | undefined
    const overData = e.over?.data.current as { iterationPath?: string } | undefined
    if (!activeData?.itemId || !overData?.iterationPath) return
    if (activeData.sourceIterPath === overData.iterationPath) return
    moveMutation.mutate({ id: activeData.itemId, iterationPath: overData.iterationPath })
  }

  const plan = planQ.data
  const cardFields = { ...DEFAULT_CARD_FIELDS, ...(plan?.properties?.cardSettings?.fields ?? {}) }
  const cardStyles = plan?.properties?.cardStyleSettings ?? []
  const tagStyles = plan?.properties?.tagStyleSettings ?? []
  const markers = plan?.properties?.markers ?? []
  const criteria = plan?.properties?.criteria ?? []

  if (planQ.isLoading) return <Loading label="Carregando plano…" />
  if (planQ.isError) return <ErrorBox error={planQ.error} onRetry={() => planQ.refetch()} />
  if (!plan) return null

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        breadcrumb={
          <>
            <Link to="../" className="hover:underline">
              Delivery Plans
            </Link>
            <span>/</span>
            <span>{plan.name}</span>
          </>
        }
        title={
          <span className="inline-flex items-center gap-2">
            <span>{plan.name}</span>
            <button
              type="button"
              onClick={() => toggle(plan.id)}
              title={favSet.has(plan.id) ? 'Remover dos favoritos' : 'Favoritar'}
              className="text-muted hover:text-progress-ink"
            >
              <AdoIcon name="FavoriteStar" className={`size-4 ${favSet.has(plan.id) ? 'fill-zone-progress text-zone-progress' : ''}`} />
            </button>
          </span>
        }
        subtitle={plan.description}
        actions={
          <>
            <Button icon={<AdoIcon name="Settings" size={14} />} onClick={() => navigate('settings')}>
              Configurações
            </Button>
            <ExternalButton url={webUrl(org, `${seg(project)}/_deliveryplans/plan?id=${plan.id}`)} />
          </>
        }
      />

      <Toolbar>
        <div className="flex items-center gap-1">
          <IconButton title="Período anterior" onClick={() => shiftWindow(-14)}>
            <AdoIcon name="ChevronLeft" className="size-4" />
          </IconButton>
          <Button size="sm" icon={<AdoIcon name="Calendar" size={14} />} onClick={goToday}>
            Hoje
          </Button>
          <IconButton title="Próximo período" onClick={() => shiftWindow(14)}>
            <AdoIcon name="ChevronRight" className="size-4" />
          </IconButton>
        </div>

        <span className="narrow text-[12px] text-muted">
          {format(windowStart, 'dd MMM yyyy', { locale: ptBR })} – {format(windowEnd, 'dd MMM yyyy', { locale: ptBR })}
        </span>

        <div className="flex-1" />

        <div className="flex items-center gap-1">
          <IconButton title="Diminuir zoom" disabled={zoomIdx === 0} onClick={() => setZoomIdx((z) => Math.max(0, z - 1))}>
            <ZoomOut className="size-4" />
          </IconButton>
          <span className="narrow w-12 text-center text-[12px] text-muted">{Math.round((pxPerDay / 12) * 100)}%</span>
          <IconButton
            title="Aumentar zoom"
            disabled={zoomIdx === ZOOM_LEVELS.length - 1}
            onClick={() => setZoomIdx((z) => Math.min(ZOOM_LEVELS.length - 1, z + 1))}
          >
            <ZoomIn className="size-4" />
          </IconButton>
        </div>

        <Button
          size="sm"
          icon={allCollapsed ? <ChevronsUpDown className="size-3.5" /> : <ChevronsDownUp className="size-3.5" />}
          onClick={toggleAll}
          disabled={!teams.length}
        >
          {allCollapsed ? 'Expandir todas' : 'Recolher todas'}
        </Button>
      </Toolbar>

      {moveMutation.isError && <ErrorBox error={moveMutation.error} />}
      {timelineQ.isLoading && <Loading label="Carregando linha do tempo…" />}
      {timelineQ.isError && <ErrorBox error={timelineQ.error} onRetry={() => timelineQ.refetch()} />}

      {timelineQ.data && !teams.length && (
        <Empty title="Nenhum time configurado neste plano">
          <Button variant="primary" onClick={() => navigate('settings')}>
            Configurar times
          </Button>
        </Empty>
      )}

      {timelineQ.data && teams.length > 0 && (
        <DndContext sensors={sensors} onDragEnd={onDragEnd}>
          <div ref={scrollRef} className="relative min-h-0 flex-1 overflow-auto bg-bg">
            <div style={{ width: 224 + timelineWidth }} className="relative min-h-full">
              <div className="sticky top-0 z-20 flex border-b border-border bg-surface">
                <div className="sticky left-0 z-30 flex h-10 w-56 shrink-0 items-center border-r border-border bg-surface px-3">
                  <span className="text-sm font-semibold">Times</span>
                </div>
                <div style={{ width: timelineWidth }} className="relative h-10 shrink-0">
                  {months.map((m) => (
                    <div
                      key={m.key}
                      style={{ left: m.left, width: m.width }}
                      className="colhead absolute top-0 bottom-0 flex items-center border-r border-border px-2 capitalize"
                    >
                      <span className="truncate">{m.label}</span>
                    </div>
                  ))}
                  {todayLeft !== null && (
                    <div
                      style={{ left: todayLeft }}
                      className="bg-zone-fail absolute top-0 z-10 -translate-x-1/2 rounded-b-sm px-1.5 py-0.5 text-[10px] font-semibold text-white"
                    >
                      Hoje
                    </div>
                  )}
                  {markers.map((mk, idx) => {
                    const diff = differenceInCalendarDays(new Date(mk.date), windowStart)
                    if (diff < 0 || diff > totalDays) return null
                    return (
                      <div
                        key={idx}
                        style={{ left: diff * pxPerDay, backgroundColor: mk.color || '#2f6fde' }}
                        className="absolute bottom-0 z-10 -translate-x-1/2 rounded-t-sm px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap text-white"
                        title={`${mk.label} (${shortDate(mk.date)})`}
                      >
                        {mk.label}
                      </div>
                    )
                  })}
                </div>
              </div>

              <div className="relative">
                {todayLeft !== null && (
                  <div
                    style={{ left: 224 + todayLeft }}
                    className="bg-zone-fail pointer-events-none absolute top-0 bottom-0 z-10 w-0.5 opacity-70"
                  />
                )}
                {markers.map((mk, idx) => {
                  const diff = differenceInCalendarDays(new Date(mk.date), windowStart)
                  if (diff < 0 || diff > totalDays) return null
                  return (
                    <div
                      key={idx}
                      style={{ left: 224 + diff * pxPerDay, borderColor: mk.color || '#2f6fde' }}
                      className="pointer-events-none absolute top-0 bottom-0 z-10 border-l-2 border-dashed opacity-60"
                    />
                  )
                })}

                {teams.map((team) => {
                  const isCollapsed = collapsed.has(team.id)
                  const parsedByIter = team.iterations.map((it) => {
                    const items = (it.workItems ?? [])
                      .map((r) => parseTimelineItem(r, team.fieldReferenceNames))
                      .filter((x): x is ParsedTimelineItem => !!x && matchesClauses(x.fields, criteria))
                    return { iteration: it, items }
                  })
                  const totalItems = parsedByIter.reduce((s, x) => s + x.items.length, 0)
                  const maxItems = Math.max(1, ...parsedByIter.map((x) => x.items.length))
                  const laneHeight = isCollapsed ? 44 : Math.max(180, Math.min(480, 44 + maxItems * 82))

                  return (
                    <div key={team.id} style={{ height: laneHeight }} className="flex border-b border-border bg-surface/30">
                      <div className="sticky left-0 z-10 flex w-56 shrink-0 flex-col justify-start border-r border-border bg-surface p-2.5">
                        <button
                          type="button"
                          onClick={() => toggleTeam(team.id)}
                          className="flex items-start gap-1.5 text-left font-semibold hover:text-link"
                        >
                          {isCollapsed ? (
                            <AdoIcon name="ChevronRight" className="mt-0.5 size-4 shrink-0 text-muted" />
                          ) : (
                            <AdoIcon name="ChevronDown" className="mt-0.5 size-4 shrink-0 text-muted" />
                          )}
                          <span className="min-w-0 flex-1 truncate">{team.name}</span>
                        </button>
                        <div className="mt-1 flex items-center justify-between pl-5 text-[11px] text-muted">
                          <span className="truncate">{team.backlog?.pluralName ?? 'Backlog'}</span>
                          <span className="narrow font-semibold">{totalItems}</span>
                        </div>
                      </div>

                      <div style={{ width: timelineWidth }} className="relative shrink-0">
                        {isCollapsed ? (
                          <div className="flex h-full items-center px-4 text-xs text-muted">
                            {team.iterations.length} iterações · {totalItems} itens
                          </div>
                        ) : (
                          parsedByIter.map(({ iteration, items }, idx) => {
                            const sDate = iteration.startDate ? new Date(iteration.startDate) : addDays(windowStart, idx * 14)
                            const fDate = iteration.finishDate ? new Date(iteration.finishDate) : addDays(sDate, 13)
                            const clampedStart = maxDate([sDate, windowStart])
                            const clampedEnd = minDate([fDate, windowEnd])
                            const days = differenceInCalendarDays(clampedEnd, clampedStart) + 1
                            if (days <= 0) return null
                            const leftPx = differenceInCalendarDays(clampedStart, windowStart) * pxPerDay
                            const widthPx = Math.max(120, days * pxPerDay)

                            return (
                              <IterationColumn
                                key={iteration.id || iteration.path}
                                teamId={team.id}
                                iteration={iteration}
                                leftPx={leftPx}
                                widthPx={widthPx}
                                items={items}
                                zoneOf={zone}
                                me={me.data}
                                cardFields={cardFields}
                                cardStyles={cardStyles}
                                tagStyles={tagStyles}
                                onOpen={setOpenItemId}
                              />
                            )
                          })
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </DndContext>
      )}

      <SidePanel
        open={openItemId !== null}
        onClose={() => setOpenItemId(null)}
        title={openItemId ? `Work item #${openItemId}` : ''}
      >
        {openItemId !== null && (
          <WorkItemForm
            org={org}
            project={project}
            id={openItemId}
            onOpen={setOpenItemId}
            onDeleted={() => {
              setOpenItemId(null)
              qc.invalidateQueries({ queryKey: [...plansKey(org, project), planId, 'timeline'] })
            }}
          />
        )}
      </SidePanel>
    </div>
  )
}
