import { useMemo, useState } from 'react'
import { AdoIcon } from '@/components/AdoIcon'
import { openExternal, seg, webUrl } from '@/lib/api'
import { isMe, useMe, useScope, useTeams } from '@/lib/context'
import {
  Button,
  Empty,
  ErrorBox,
  ExternalButton,
  IconButton,
  Input,
  Loading,
  Modal,
  PageHeader,
  Section,
  Table,
  Tabs,
  Toolbar,
  type Column
} from '@/components/ui'
import {
  useAnalyticsFavorites,
  useAnalyticsViews,
  useDeleteAnalyticsView,
  type AnalyticsView
} from './planParts/analyticsApi'
import { AnalyticsWizardModal } from './planParts/AnalyticsWizardModal'

type ViewTab = 'favoritos' | 'todos'

export function AnalyticsViewsPage() {
  const { org, project } = useScope()
  const me = useMe(org)
  const teams = useTeams(org, project)
  const viewsQ = useAnalyticsViews(org, project)
  const del = useDeleteAnalyticsView(org, project)
  const { favSet, toggle } = useAnalyticsFavorites(org, project)

  const [tab, setTab] = useState<ViewTab>('favoritos')
  const [search, setSearch] = useState('')
  const [wizardOpen, setWizardOpen] = useState(false)
  const [editing, setEditing] = useState<AnalyticsView | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<AnalyticsView | null>(null)

  const portalUrl = webUrl(org, `${seg(project)}/_analytics`)

  const isFav = (v: AnalyticsView) => Boolean(v.isFavorite) || favSet.has(v.id)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (viewsQ.data ?? []).filter((v) => {
      if (!q) return true
      return v.name.toLowerCase().includes(q) || (v.description ?? '').toLowerCase().includes(q)
    })
  }, [viewsQ.data, search])

  const favorites = useMemo(() => filtered.filter(isFav), [filtered, favSet])

  const myViews = useMemo(
    () =>
      filtered.filter(
        (v) => v.visibility === 'Private' || (v.visibility !== 'Shared' && isMe(me.data, v.createdBy))
      ),
    [filtered, me.data]
  )

  const sharedViews = useMemo(
    () => filtered.filter((v) => !myViews.some((m) => m.id === v.id)),
    [filtered, myViews]
  )

  const columns: Column<AnalyticsView>[] = [
    {
      key: 'fav',
      header: '',
      width: 36,
      align: 'center',
      render: (v) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            toggle(v.id)
          }}
          title={isFav(v) ? 'Remover dos favoritos' : 'Favoritar'}
          className="inline-flex items-center justify-center text-muted hover:text-progress-ink"
        >
          <AdoIcon name={isFav(v) ? 'FavoriteStarFill' : 'FavoriteStar'} className={`size-4 ${isFav(v) ? 'text-zone-progress' : ''}`} />
        </button>
      )
    },
    {
      key: 'name',
      header: 'Nome',
      width: 280,
      sortValue: (v) => v.name,
      render: (v) => <span className="font-semibold text-link hover:text-link-hover hover:underline">{v.name}</span>
    },
    {
      key: 'description',
      header: 'Descrição',
      render: (v) => <span className="line-clamp-1 text-muted">{v.description || '—'}</span>
    },
    {
      key: 'actions',
      header: '',
      width: 84,
      align: 'right',
      render: (v) => (
        <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <IconButton
            title="Editar"
            onClick={() => {
              setEditing(v)
              setWizardOpen(true)
            }}
          >
            <AdoIcon name="Edit" className="size-3.5" />
          </IconButton>
          <IconButton title="Excluir" onClick={() => setDeleteTarget(v)}>
            <AdoIcon name="Delete" className="size-3.5 text-fail-ink" />
          </IconButton>
        </div>
      )
    }
  ]

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Analytics views"
        actions={
          <>
            <ExternalButton url={portalUrl} label="Abrir no portal" />
            <Button
              variant="primary"
              icon={<AdoIcon name="CalculatorAddition" className="size-3.5" />}
              onClick={() => {
                setEditing(null)
                setWizardOpen(true)
              }}
            >
              Nova view
            </Button>
          </>
        }
      >
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'favoritos', label: 'Favoritos', count: (viewsQ.data ?? []).filter(isFav).length },
            { key: 'todos', label: 'Todos', count: viewsQ.data?.length }
          ]}
        />
      </PageHeader>

      <Toolbar>
        <div className="relative w-72">
          <AdoIcon name="Search" className="pointer-events-none absolute top-1.5 left-2 size-4 text-muted" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar views…"
            className="pl-7"
          />
        </div>
      </Toolbar>

      {viewsQ.isLoading && <Loading label="Carregando Analytics views…" />}

      {viewsQ.isError && (
        <div className="flex flex-col gap-2">
          <ErrorBox
            error={viewsQ.error}
            onRetry={() => viewsQ.refetch()}
            copy={{
              title: 'Analytics views indisponível pela API',
              hint: 'O serviço de Analytics pode estar desabilitado ou o PAT não possui permissão para o endpoint em preview. Você pode abrir diretamente no portal.'
            }}
          />
          <div className="px-6">
            <Button icon={<AdoIcon name="NavigateExternalInline" className="size-3.5" />} onClick={() => openExternal(portalUrl)}>
              Abrir Analytics views no portal
            </Button>
          </div>
        </div>
      )}

      {viewsQ.data && (
        <div className="flex flex-1 flex-col gap-4 overflow-auto p-6">
          {tab === 'favoritos' ? (
            favorites.length ? (
              <Table
                rows={favorites}
                columns={columns}
                rowKey={(v) => v.id}
                onRowClick={(v) => {
                  setEditing(v)
                  setWizardOpen(true)
                }}
                persistKey="boards.analytics.favs"
              />
            ) : (
              <Empty title="Nenhuma view favoritada">
                <Button onClick={() => setTab('todos')}>Ver todas as views</Button>
              </Empty>
            )
          ) : (
            <>
              <Section title={`Minhas views (${myViews.length})`}>
                {myViews.length ? (
                  <Table
                    rows={myViews}
                    columns={columns}
                    rowKey={(v) => v.id}
                    onRowClick={(v) => {
                      setEditing(v)
                      setWizardOpen(true)
                    }}
                    persistKey="boards.analytics.mine"
                  />
                ) : (
                  <div className="px-4 py-4 text-sm text-muted">Nenhuma view privada encontrada.</div>
                )}
              </Section>

              <Section title={`Views compartilhadas (${sharedViews.length})`}>
                {sharedViews.length ? (
                  <Table
                    rows={sharedViews}
                    columns={columns}
                    rowKey={(v) => v.id}
                    onRowClick={(v) => {
                      setEditing(v)
                      setWizardOpen(true)
                    }}
                    persistKey="boards.analytics.shared"
                  />
                ) : (
                  <div className="px-4 py-4 text-sm text-muted">Nenhuma view compartilhada encontrada.</div>
                )}
              </Section>
            </>
          )}
        </div>
      )}

      <AnalyticsWizardModal
        open={wizardOpen}
        editing={editing}
        onClose={() => {
          setWizardOpen(false)
          setEditing(null)
        }}
        org={org}
        project={project}
        teams={teams.data ?? []}
      />

      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Excluir view"
        width={440}
        footer={
          <>
            <Button onClick={() => setDeleteTarget(null)}>Cancelar</Button>
            <Button
              variant="danger"
              loading={del.isPending}
              onClick={() =>
                deleteTarget &&
                del.mutate(deleteTarget.id, {
                  onSuccess: () => setDeleteTarget(null)
                })
              }
            >
              Excluir
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-2">
          {del.isError && <ErrorBox error={del.error} className="mx-0 my-0" />}
          <p className="text-sm">
            Tem certeza que deseja excluir a view <strong>{deleteTarget?.name}</strong>?
          </p>
        </div>
      </Modal>
    </div>
  )
}
