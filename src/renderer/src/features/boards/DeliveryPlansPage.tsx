import { useMemo, useState } from 'react'
import { Route, Routes, useNavigate } from 'react-router-dom'
import { AdoIcon } from '@/components/AdoIcon'
import { seg, webUrl } from '@/lib/api'
import { useScope, useTeams } from '@/lib/context'
import {
  Button,
  Empty,
  ErrorBox,
  ExternalButton,
  IconButton,
  Input,
  Loading,
  PageHeader,
  Person,
  Table,
  Tabs,
  TimeAgo,
  Toolbar,
  type Column
} from '@/components/ui'
import { useDeliveryPlans, usePlanFavorites, type DeliveryPlan } from './planParts/plansApi'
import { CopyPlanModal, DeletePlanModal, NewPlanModal } from './planParts/PlanModals'
import { PlanTimelineView } from './planParts/PlanTimeline'
import { PlanSettingsView } from './planParts/PlanSettings'

type ListTab = 'todos' | 'favoritos'

function PlansListView() {
  const { org, project } = useScope()
  const navigate = useNavigate()
  const teams = useTeams(org, project)
  const plansQ = useDeliveryPlans(org, project)
  const { favSet, toggle } = usePlanFavorites(org, project)

  const [tab, setTab] = useState<ListTab>('todos')
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>({ key: 'name', dir: 'asc' })
  const [menuId, setMenuId] = useState<string | null>(null)
  const [newOpen, setNewOpen] = useState(false)
  const [copyTarget, setCopyTarget] = useState<DeliveryPlan | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<DeliveryPlan | null>(null)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (plansQ.data ?? []).filter((p) => {
      if (tab === 'favoritos' && !favSet.has(p.id)) return false
      if (!q) return true
      return (
        p.name.toLowerCase().includes(q) ||
        (p.description ?? '').toLowerCase().includes(q) ||
        (p.createdByIdentity?.displayName ?? '').toLowerCase().includes(q)
      )
    })
  }, [plansQ.data, tab, favSet, search])

  const columns: Column<DeliveryPlan>[] = [
    {
      key: 'fav',
      header: '',
      width: 36,
      align: 'center',
      render: (p) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            toggle(p.id)
          }}
          title={favSet.has(p.id) ? 'Remover dos favoritos' : 'Favoritar'}
          className="inline-flex items-center justify-center text-muted hover:text-progress-ink"
        >
          <AdoIcon name={favSet.has(p.id) ? 'FavoriteStarFill' : 'FavoriteStar'} className={`size-4 ${favSet.has(p.id) ? 'text-zone-progress' : ''}`} />
        </button>
      )
    },
    {
      key: 'name',
      header: 'Nome',
      sortValue: (p) => p.name,
      render: (p) => <span className="font-semibold text-link hover:text-link-hover hover:underline">{p.name}</span>
    },
    {
      key: 'createdBy',
      header: 'Criado por',
      width: 200,
      sortValue: (p) => p.createdByIdentity?.displayName ?? '',
      render: (p) => <Person identity={p.createdByIdentity} size={20} />
    },
    {
      key: 'description',
      header: 'Descrição',
      render: (p) => <span className="line-clamp-1 text-muted">{p.description || '—'}</span>
    },
    {
      key: 'modified',
      header: 'Última configuração',
      width: 170,
      sortValue: (p) => p.modifiedDate ?? p.lastAccessed ?? p.createdDate ?? '',
      render: (p) => (
        <span className="text-muted">
          <TimeAgo date={p.modifiedDate ?? p.lastAccessed ?? p.createdDate} />
        </span>
      )
    },
    {
      key: 'actions',
      header: '',
      width: 48,
      align: 'right',
      render: (p) => (
        <div className="relative inline-block" onClick={(e) => e.stopPropagation()}>
          <IconButton
            title="Ações do plano"
            onClick={() => setMenuId((cur) => (cur === p.id ? null : p.id))}
          >
            <AdoIcon name="More" className="size-4" />
          </IconButton>
          {menuId === p.id && (
            <>
              <div className="fixed inset-0 z-20" onClick={() => setMenuId(null)} />
              <div className="absolute right-0 z-30 mt-1 w-40 rounded-md bg-surface py-1 shadow-callout">
                <button
                  type="button"
                  onClick={() => {
                    setMenuId(null)
                    navigate(`${p.id}/settings`)
                  }}
                  className="flex h-8 w-full items-center gap-2 px-3 text-left text-sm hover:bg-fill"
                >
                  <AdoIcon name="Edit" className="size-3.5 text-muted" />
                  Editar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuId(null)
                    setCopyTarget(p)
                  }}
                  className="flex h-8 w-full items-center gap-2 px-3 text-left text-sm hover:bg-fill"
                >
                  <AdoIcon name="Copy" className="size-3.5 text-muted" />
                  Copiar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuId(null)
                    setDeleteTarget(p)
                  }}
                  className="flex h-8 w-full items-center gap-2 px-3 text-left text-sm text-fail-ink hover:bg-fill"
                >
                  <AdoIcon name="Delete" className="size-3.5" />
                  Excluir
                </button>
              </div>
            </>
          )}
        </div>
      )
    }
  ]

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Delivery Plans"
        actions={
          <>
            <ExternalButton url={webUrl(org, `${seg(project)}/_deliveryplans`)} />
            <Button variant="primary" icon={<AdoIcon name="CalculatorAddition" className="size-3.5" />} onClick={() => setNewOpen(true)}>
              Novo plano
            </Button>
          </>
        }
      >
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'todos', label: 'Todos', count: plansQ.data?.length },
            {
              key: 'favoritos',
              label: 'Favoritos',
              count: (plansQ.data ?? []).filter((p) => favSet.has(p.id)).length
            }
          ]}
        />
      </PageHeader>

      <Toolbar>
        <div className="relative w-72">
          <AdoIcon name="Search" className="pointer-events-none absolute top-1.5 left-2 size-4 text-muted" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar planos…"
            className="pl-7"
          />
        </div>
      </Toolbar>
      {plansQ.isLoading && <Loading label="Carregando planos…" />}
      {plansQ.isError && <ErrorBox error={plansQ.error} onRetry={() => plansQ.refetch()} />}

      {plansQ.data && !filtered.length && (
        <Empty title={tab === 'favoritos' ? 'Nenhum plano favoritado' : 'Nenhum plano encontrado'}>
          {tab === 'todos' && !search && (
            <Button variant="primary" icon={<AdoIcon name="CalculatorAddition" className="size-3.5" />} onClick={() => setNewOpen(true)}>
              Novo plano
            </Button>
          )}
        </Empty>
      )}

      {plansQ.data && filtered.length > 0 && (
        <Table
          rows={filtered}
          columns={columns}
          rowKey={(p) => p.id}
          sort={sort}
          onSortChange={setSort}
          onRowClick={(p) => navigate(p.id)}
          persistKey="boards.plans"
          className="flex-1"
        />
      )}

      <NewPlanModal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        org={org}
        project={project}
        teams={teams.data ?? []}
        onCreated={(p) => navigate(p.id)}
      />
      <CopyPlanModal plan={copyTarget} onClose={() => setCopyTarget(null)} org={org} project={project} />
      <DeletePlanModal plan={deleteTarget} onClose={() => setDeleteTarget(null)} org={org} project={project} />
    </div>
  )
}

export function DeliveryPlansPage() {
  return (
    <Routes>
      <Route index element={<PlansListView />} />
      <Route path=":planId" element={<PlanTimelineView />} />
      <Route path=":planId/settings" element={<PlanSettingsView />} />
    </Routes>
  )
}
