import { AdoIcon } from '@/components/AdoIcon'
import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Power } from 'lucide-react'
import { ado, seg, webUrl } from '@/lib/api'
import { isMe, useMe, useScope } from '@/lib/context'
import {
  Button,
  Empty,
  ErrorBox,
  ExternalButton,
  IconButton,
  Loading,
  MineToggle,
  Modal,
  PageHeader,
  Person,
  Section,
  Standings,
  StateLabel,
  Table,
  TimeAgo,
  type Zone
} from '@/components/ui'
import { errMsg, useProjectDetail } from './shared'
import {
  NotificationWizard,
  type NotificationEventType,
  type SubscriptionDto
} from './geralParts/NotificationWizard'

const isEnabled = (s: SubscriptionDto) => s.status === 'enabled'

const statusInfo = (s: string): { label: string; zone: Zone } =>
  s === 'enabled'
    ? { label: 'Ativa', zone: 'done' }
    : s.startsWith('disabled')
      ? { label: 'Desativada', zone: 'idle' }
      : { label: s, zone: 'new' }

export function Notifications() {
  const { org, project } = useScope()
  const qc = useQueryClient()
  const detail = useProjectDetail(org, project)
  const me = useMe(org)
  const subs = useQuery({
    queryKey: ['ps', org, 'subscriptions'],
    queryFn: async () => (await ado<{ value: SubscriptionDto[] }>({ org, path: '_apis/notification/subscriptions' })).value ?? []
  })
  const eventTypes = useQuery({
    queryKey: ['ps', org, 'notification-eventtypes'],
    queryFn: async () => (await ado<{ value: NotificationEventType[] }>({ org, path: '_apis/notification/eventtypes' })).value ?? []
  })

  const [onlyMine, setOnlyMine] = useState(false)
  const [filter, setFilter] = useState<'enabled' | 'disabled' | null>(null)
  const [wizardOpen, setWizardOpen] = useState(false)
  const [editing, setEditing] = useState<SubscriptionDto | null>(null)
  const [deleting, setDeleting] = useState<SubscriptionDto | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const toggle = useMutation({
    mutationFn: (s: SubscriptionDto) =>
      ado({
        org,
        method: 'PATCH',
        path: `_apis/notification/subscriptions/${seg(s.id)}`,
        body: { status: isEnabled(s) ? 'disabledByUser' : 'enabled' }
      }),
    onSuccess: () => {
      setActionError(null)
      qc.invalidateQueries({ queryKey: ['ps', org, 'subscriptions'] })
    },
    onError: (e) => setActionError(errMsg(e))
  })

  const remove = useMutation({
    mutationFn: (s: SubscriptionDto) =>
      ado({ org, method: 'DELETE', path: `_apis/notification/subscriptions/${seg(s.id)}` }),
    onSuccess: () => {
      setActionError(null)
      setDeleting(null)
      qc.invalidateQueries({ queryKey: ['ps', org, 'subscriptions'] })
    },
    onError: (e) => setActionError(errMsg(e))
  })

  const projectId = detail.data?.id
  const scoped = useMemo(() => {
    const all = subs.data ?? []
    if (!projectId) return []
    return all.filter((s) => s.scope?.id === projectId || s.scope?.name === project)
  }, [subs.data, projectId, project])

  const enabledCount = scoped.filter(isEnabled).length
  const shown = useMemo(() => {
    let rows = scoped
    if (filter) rows = rows.filter((s) => (filter === 'enabled' ? isEnabled(s) : !isEnabled(s)))
    if (onlyMine) rows = rows.filter((s) => isMe(me.data, s.subscriber))
    return rows
  }, [scoped, filter, onlyMine, me.data])

  const categoryByEvent = useMemo(() => {
    const map = new Map<string, string>()
    for (const et of eventTypes.data ?? []) {
      map.set(et.id, et.category?.name || 'Geral')
    }
    return map
  }, [eventTypes.data])

  const grouped = useMemo(() => {
    const map = new Map<string, SubscriptionDto[]>()
    for (const s of shown) {
      const cat = (s.filter?.eventType && categoryByEvent.get(s.filter.eventType)) || 'Outras'
      const arr = map.get(cat) ?? []
      arr.push(s)
      map.set(cat, arr)
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'))
  }, [shown, categoryByEvent])

  return (
    <>
      <PageHeader
        title="Notificações"
        subtitle={subs.data ? `${scoped.length} ${scoped.length === 1 ? 'assinatura' : 'assinaturas'}` : undefined}
        breadcrumb={<span>Configurações do projeto · {project}</span>}
        actions={
          <div className="flex items-center gap-2">
            <ExternalButton url={webUrl(org, `${seg(project)}/_settings/notifications`)} />
            {projectId && (
              <Button
                variant="primary"
                icon={<AdoIcon name="CalculatorAddition" size={16} className="size-3.5" />}
                onClick={() => {
                  setEditing(null)
                  setWizardOpen(true)
                }}
              >
                Nova assinatura
              </Button>
            )}
          </div>
        }
      />
      <div className="flex flex-col gap-4 p-6">
        {(subs.isLoading || detail.isLoading) && <Loading />}
        {subs.isError && <ErrorBox error={subs.error} onRetry={() => subs.refetch()} />}
        {detail.isError && <ErrorBox error={detail.error} onRetry={() => detail.refetch()} />}
        {actionError && !deleting && <ErrorBox error={actionError} className="mx-0 my-0" />}
        {subs.data && detail.data && (
          <>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <Standings
                items={[
                  { key: 'enabled', label: 'Ativas', zone: 'done', count: enabledCount },
                  { key: 'disabled', label: 'Desativadas', zone: 'idle', count: scoped.length - enabledCount }
                ]}
                value={filter}
                onSelect={setFilter}
              />
              <div className="flex-1" />
              <MineToggle active={onlyMine} onChange={setOnlyMine} label="Criadas por mim" />
            </div>

            {scoped.length === 0 ? (
              <Empty title="Nenhuma assinatura neste projeto">As notificações criadas pelos usuários para este projeto aparecem aqui.</Empty>
            ) : shown.length === 0 ? (
              <Empty title="Nenhuma assinatura com esse filtro" />
            ) : (
              grouped.map(([category, items]) => (
                <Section key={category} title={`${category} (${items.length})`}>
                  <Table
                    persistKey={`projectSettings.notifications.${category}`}
                    rows={items}
                    rowKey={(s) => s.id}
                    zone={(s) => statusInfo(s.status).zone}
                    mine={(s) => isMe(me.data, s.subscriber)}
                    columns={[
                      {
                        key: 'desc',
                        header: 'Descrição',
                        render: (s) => <span className="block max-w-[380px] truncate font-medium">{s.description || 'Sem descrição'}</span>
                      },
                      { key: 'sub', header: 'Assinante', render: (s) => <Person identity={s.subscriber} size={18} /> },
                      {
                        key: 'status',
                        header: 'Status',
                        render: (s) => {
                          const info = statusInfo(s.status)
                          return <StateLabel zone={info.zone}>{info.label}</StateLabel>
                        }
                      },
                      { key: 'channel', header: 'Canal', render: (s) => <span className="text-muted">{s.channel?.type ?? '—'}</span> },
                      {
                        key: 'mod',
                        header: 'Modificada',
                        render: (s) => (
                          <span className="text-muted">
                            <TimeAgo date={s.modifiedDate} />
                          </span>
                        ),
                        sortValue: (s) => s.modifiedDate
                      },
                      {
                        key: 'act',
                        header: '',
                        align: 'right',
                        width: 112,
                        render: (s) => (
                          <span className="flex justify-end gap-1">
                            <IconButton
                              title={isEnabled(s) ? 'Desativar assinatura' : 'Ativar assinatura'}
                              disabled={toggle.isPending}
                              onClick={() => toggle.mutate(s)}
                            >
                              <Power className={`size-3.5 ${isEnabled(s) ? 'text-done-ink' : 'text-muted'}`} />
                            </IconButton>
                            <IconButton
                              title="Editar assinatura"
                              onClick={() => {
                                setEditing(s)
                                setWizardOpen(true)
                              }}
                            >
                              <AdoIcon name="Edit" size={16} className="size-3.5" />
                            </IconButton>
                            <IconButton
                              title="Excluir assinatura"
                              onClick={() => {
                                setActionError(null)
                                setDeleting(s)
                              }}
                            >
                              <AdoIcon name="Delete" size={16} className="size-3.5" />
                            </IconButton>
                          </span>
                        )
                      }
                    ]}
                  />
                </Section>
              ))
            )}
          </>
        )}
      </div>

      {wizardOpen && projectId && (
        <NotificationWizard
          open
          org={org}
          projectId={projectId}
          eventTypes={eventTypes.data ?? []}
          editing={editing}
          onClose={() => {
            setWizardOpen(false)
            setEditing(null)
          }}
        />
      )}

      {deleting && (
        <Modal
          open
          onClose={() => !remove.isPending && setDeleting(null)}
          title="Excluir assinatura"
          width={440}
          footer={
            <>
              <Button onClick={() => setDeleting(null)} disabled={remove.isPending}>
                Cancelar
              </Button>
              <Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate(deleting)}>
                Excluir
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3 text-sm">
            <div>
              Tem certeza que deseja excluir a assinatura <b>{deleting.description || deleting.id}</b>?
            </div>
            {actionError && <ErrorBox error={actionError} className="mx-0 my-0" />}
          </div>
        </Modal>
      )}
    </>
  )
}