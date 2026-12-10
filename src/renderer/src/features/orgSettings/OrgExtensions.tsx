import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AdoError, ado, openExternal, seg, webUrl } from '@/lib/api'
import { useScope } from '@/lib/context'
import { Button, Empty, ErrorBox, ExternalButton, Loading, PageHeader, Section, Table, Tabs, TimeAgo, StateLabel, Toolbar, ToolbarSearch, type Zone } from '@/components/ui'
import { errMsg } from '../projectSettings/shared'
import { RowMenu } from './geralParts/RowMenu'

interface InstalledExtension {
  extensionId: string
  extensionName: string
  publisherId: string
  publisherName: string
  version: string
  lastPublished?: string
  installState?: { flags?: string }
}

interface RequestedExtension {
  requestId?: string
  extensionId?: string
  extensionName?: string
  publisherName?: string
  publisherId?: string
  requestedBy?: { displayName?: string }
  requestDate?: string
}

const stateInfo = (flags?: string): { label: string; zone: Zone; disabled: boolean } => {
  const value = (flags ?? '').toLowerCase()
  if (!flags || flags === 'none') return { label: 'Instalada', zone: 'done', disabled: false }
  if (value.includes('disabled')) return { label: 'Desabilitada', zone: 'idle', disabled: true }
  if (value.includes('error') || value.includes('uninstall')) return { label: 'Com erro', zone: 'fail', disabled: false }
  return { label: flags, zone: 'new', disabled: false }
}

async function readList<T>(org: string, path: string): Promise<T[]> {
  try {
    const data = await ado<{ value?: T[]; results?: T[]; extensionRequests?: T[]; extensions?: T[] } | T[]>({
      org,
      host: 'extmgmt',
      path,
      apiVersion: '7.1-preview.1'
    })
    if (Array.isArray(data)) return data
    return data.value ?? data.results ?? data.extensionRequests ?? data.extensions ?? []
  } catch (error) {
    if (error instanceof AdoError && (error.status === 404 || error.status === 400)) return []
    throw error
  }
}

export function OrgExtensions() {
  const { org } = useScope()
  const qc = useQueryClient()
  const [tab, setTab] = useState<'installed' | 'requested' | 'shared'>('installed')
  const [text, setText] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const installed = useQuery({
    queryKey: ['os', org, 'extensions'],
    enabled: !!org,
    queryFn: () => readList<InstalledExtension>(org, '_apis/extensionmanagement/installedextensions')
  })
  const requested = useQuery({
    queryKey: ['os', org, 'extensions', 'requested'],
    enabled: !!org && tab === 'requested',
    queryFn: () => readList<RequestedExtension>(org, '_apis/extensionmanagement/requestedextensions')
  })
  const shared = useQuery({
    queryKey: ['os', org, 'extensions', 'shared'],
    enabled: !!org && tab === 'shared',
    queryFn: () => readList<InstalledExtension>(org, '_apis/extensionmanagement/sharedextensions')
  })

  const invalidate = () => qc.invalidateQueries({ queryKey: ['os', org, 'extensions'] })
  const act = useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSuccess: () => {
      setNotice(null)
      invalidate()
      requested.refetch()
    },
    onError: (reason) => setNotice(errMsg(reason))
  })

  const shownInstalled = useMemo(() => filterExt(installed.data ?? [], text), [installed.data, text])
  const shownShared = useMemo(() => filterExt(shared.data ?? [], text), [shared.data, text])
  const shownRequested = useMemo(() => {
    const query = text.trim().toLowerCase()
    const rows = requested.data ?? []
    if (!query) return rows
    return rows.filter((item) => `${item.extensionName ?? ''} ${item.publisherName ?? ''}`.toLowerCase().includes(query))
  }, [requested.data, text])

  const patchFlags = (item: InstalledExtension, flags: string) =>
    act.mutate(() =>
      ado({
        org,
        host: 'extmgmt',
        method: 'PATCH',
        path: '_apis/extensionmanagement/installedextensions',
        apiVersion: '7.1-preview.1',
        body: { publisherId: item.publisherId, extensionId: item.extensionId, installState: { flags } }
      })
    )

  return (
    <>
      <PageHeader
        title="Extensões"
        subtitle={installed.data ? `${installed.data.length} instaladas` : undefined}
        actions={
          <>
            <Button onClick={() => openExternal('https://marketplace.visualstudio.com/azuredevops')}>Procurar no marketplace</Button>
            <ExternalButton url={webUrl(org, '_settings/extensions')} />
          </>
        }
      >
        <Tabs
          tabs={[
            { key: 'installed', label: 'Instaladas', count: installed.data?.length },
            { key: 'requested', label: 'Solicitadas', count: requested.data?.length },
            { key: 'shared', label: 'Compartilhadas', count: shared.data?.length }
          ]}
          value={tab}
          onChange={setTab}
        />
      </PageHeader>
      <div className="flex flex-col gap-4 p-6">
        <Toolbar className="mx-0! my-0!">
          <ToolbarSearch value={text} onChange={(event) => setText(event.target.value)} placeholder="Filtrar extensões" aria-label="Filtrar extensões" />
        </Toolbar>
        {notice && <ErrorBox error={notice} />}
        {tab === 'installed' && (
          <ExtensionTable
            loading={installed.isLoading}
            error={installed.error}
            onRetry={() => installed.refetch()}
            rows={installed.data ? shownInstalled : undefined}
            filtered={!!text}
            empty="Nenhuma extensão instalada"
            menu={(item) => {
              const info = stateInfo(item.installState?.flags)
              return [
                {
                  key: 'toggle',
                  label: info.disabled ? 'Habilitar' : 'Desabilitar',
                  onSelect: () => patchFlags(item, info.disabled ? 'none' : 'disabled')
                },
                {
                  key: 'uninstall',
                  label: 'Desinstalar',
                  danger: true,
                  onSelect: () =>
                    act.mutate(() =>
                      ado({
                        org,
                        host: 'extmgmt',
                        method: 'DELETE',
                        path: `_apis/extensionmanagement/installedextensions/${seg(item.publisherId)}/${seg(item.extensionId)}`,
                        apiVersion: '7.1-preview.1'
                      })
                    )
                }
              ]
            }}
          />
        )}
        {tab === 'requested' && (
          <>
            {requested.isLoading && <Loading />}
            {requested.isError && <ErrorBox error={requested.error} onRetry={() => requested.refetch()} />}
            {requested.data &&
              (shownRequested.length === 0 ? (
                <Empty title={text ? 'Nenhuma solicitação com esse filtro' : 'Nenhuma extensão solicitada'} />
              ) : (
                <Section title="Solicitadas">
                  <Table
                    persistKey="orgSettings.extensions.requested"
                    rows={shownRequested}
                    rowKey={(item) => item.requestId ?? `${item.publisherId}-${item.extensionId}`}
                    columns={[
                      { key: 'name', header: 'Extensão', render: (item) => <span className="font-semibold">{item.extensionName ?? item.extensionId}</span> },
                      { key: 'pub', header: 'Publicador', render: (item) => <span className="text-muted">{item.publisherName ?? '—'}</span> },
                      { key: 'by', header: 'Solicitante', render: (item) => <span className="text-muted">{item.requestedBy?.displayName ?? '—'}</span> },
                      { key: 'when', header: 'Data', render: (item) => <span className="text-muted"><TimeAgo date={item.requestDate} /></span> },
                      {
                        key: 'act',
                        header: '',
                        align: 'right',
                        width: 180,
                        render: (item) => (
                          <div className="flex justify-end gap-2">
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() =>
                                act.mutate(() =>
                                  ado({
                                    org,
                                    host: 'extmgmt',
                                    method: 'POST',
                                    path: `_apis/extensionmanagement/installedextensionsbyname/${seg(item.publisherName || item.publisherId || '')}/${seg(item.extensionName || item.extensionId || '')}`,
                                    apiVersion: '7.1-preview.1',
                                    body: {}
                                  })
                                )
                              }
                            >
                              Aprovar
                            </Button>
                            <Button
                              size="sm"
                              onClick={() =>
                                act.mutate(() =>
                                  ado({
                                    org,
                                    host: 'extmgmt',
                                    method: 'DELETE',
                                    path: `_apis/extensionmanagement/requestedextensions/${seg(item.publisherId || item.publisherName || '')}/${seg(item.extensionId || item.extensionName || '')}`,
                                    apiVersion: '7.1-preview.1'
                                  })
                                )
                              }
                            >
                              Negar
                            </Button>
                          </div>
                        )
                      }
                    ]}
                  />
                </Section>
              ))}
          </>
        )}
        {tab === 'shared' && (
          <ExtensionTable
            loading={shared.isLoading}
            error={shared.error}
            onRetry={() => shared.refetch()}
            rows={shared.data ? shownShared : undefined}
            filtered={!!text}
            empty="Nenhuma extensão compartilhada"
          />
        )}
      </div>
    </>
  )
}

function filterExt(rows: InstalledExtension[], text: string) {
  const query = text.trim().toLowerCase()
  const sorted = [...rows].sort((a, b) => (a.extensionName ?? '').localeCompare(b.extensionName ?? '', 'pt-BR'))
  if (!query) return sorted
  return sorted.filter((item) => item.extensionName?.toLowerCase().includes(query) || item.publisherName?.toLowerCase().includes(query))
}

function ExtensionTable({
  loading,
  error,
  onRetry,
  rows,
  filtered,
  empty,
  menu
}: {
  loading: boolean
  error: unknown
  onRetry: () => void
  rows?: InstalledExtension[]
  filtered: boolean
  empty: string
  menu?: (item: InstalledExtension) => { key: string; label: string; danger?: boolean; onSelect: () => void }[]
}) {
  if (loading) return <Loading />
  if (error) return <ErrorBox error={error} onRetry={onRetry} />
  if (!rows) return null
  if (rows.length === 0) return <Empty title={filtered ? 'Nenhuma extensão com esse filtro' : empty} />
  return (
    <Section title="Extensões">
      <Table
        persistKey="orgSettings.extensions"
        rows={rows}
        rowKey={(item) => `${item.publisherId}-${item.extensionId}`}
        columns={[
          { key: 'name', header: 'Extensão', render: (item) => <span className="font-semibold">{item.extensionName}</span>, sortValue: (item) => item.extensionName },
          { key: 'pub', header: 'Publicador', render: (item) => <span className="text-muted">{item.publisherName}</span> },
          { key: 'ver', header: 'Versão', render: (item) => <span className="narrow">{item.version}</span> },
          {
            key: 'state',
            header: 'Situação',
            render: (item) => {
              const info = stateInfo(item.installState?.flags)
              return <StateLabel zone={info.zone}>{info.label}</StateLabel>
            }
          },
          {
            key: 'pub2',
            header: 'Publicada',
            render: (item) => (
              <span className="text-muted">
                <TimeAgo date={item.lastPublished} />
              </span>
            ),
            sortValue: (item) => item.lastPublished
          },
          ...(menu
            ? [
                {
                  key: 'act',
                  header: '',
                  align: 'right' as const,
                  width: 48,
                  render: (item: InstalledExtension) => <RowMenu title={`Ações de ${item.extensionName}`} items={menu(item)} />
                }
              ]
            : [])
        ]}
      />
    </Section>
  )
}
