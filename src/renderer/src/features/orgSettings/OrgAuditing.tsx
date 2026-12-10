import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { AdoError, ado, adoRaw, openExternal, webUrl } from '@/lib/api'
import { useScope } from '@/lib/context'
import { Button, Empty, ErrorBox, ExternalButton, Input, Loading, PageHeader, Section, Table, Tabs, Toolbar, ToolbarGroup, ToolbarSearch, formatDate } from '@/components/ui'
import { downloadText, toCsv } from './geralParts/download'

interface AuditEntry {
  id?: string
  correlationId?: string
  timestamp?: string
  actorDisplayName?: string
  actorCUID?: string
  ipAddress?: string
  area?: string
  category?: string
  categoryDisplayName?: string
  details?: string
  actionId?: string
  projectName?: string
}

interface AuditPage {
  entries: AuditEntry[]
  continuationToken: string | null
}

interface AuditStream {
  id: string
  displayName?: string
  status?: string
  consumerType?: string
}

const isoStart = (day: string) => (day ? new Date(`${day}T00:00:00`).toISOString() : undefined)
const isoEnd = (day: string) => (day ? new Date(`${day}T23:59:59`).toISOString() : undefined)

const daysAgo = (days: number) => {
  const date = new Date()
  date.setDate(date.getDate() - days)
  return date.toISOString().slice(0, 10)
}

async function loadAudit(org: string, start: string, end: string, token?: string | null): Promise<AuditPage> {
  const { data, continuationToken } = await adoRaw<{
    decoratedAuditLogEntries?: AuditEntry[]
    value?: AuditEntry[]
    continuationToken?: string | null
    hasMore?: boolean
  }>({
    org,
    host: 'auditservice',
    path: '_apis/audit/auditlog',
    apiVersion: '7.1-preview.1',
    query: { startTime: isoStart(start), endTime: isoEnd(end), continuationToken: token || undefined, batchSize: 200 }
  })
  const next = data.continuationToken || continuationToken
  return { entries: data.decoratedAuditLogEntries ?? data.value ?? [], continuationToken: data.hasMore === false ? null : next }
}

async function loadAllAudit(org: string, start: string, end: string): Promise<AuditEntry[]> {
  const out: AuditEntry[] = []
  let token: string | null = null
  for (let page = 0; page < 50; page++) {
    const chunk = await loadAudit(org, start, end, token)
    out.push(...chunk.entries)
    if (!chunk.continuationToken) break
    token = chunk.continuationToken
  }
  return out
}

const detailOf = (entry: AuditEntry) => entry.details || entry.actionId || entry.projectName || '—'

export function OrgAuditing() {
  const { org } = useScope()
  const [tab, setTab] = useState<'logs' | 'streams'>('logs')
  const [start, setStart] = useState(daysAgo(7))
  const [end, setEnd] = useState(daysAgo(0))
  const [applied, setApplied] = useState({ start: daysAgo(7), end: daysAgo(0) })
  const [search, setSearch] = useState('')
  const [tokens, setTokens] = useState<(string | null)[]>([null])
  const [page, setPage] = useState(0)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)

  const logs = useQuery({
    queryKey: ['os', org, 'audit', applied.start, applied.end, tokens[page] ?? ''],
    enabled: !!org && tab === 'logs',
    queryFn: () => loadAudit(org, applied.start, applied.end, tokens[page])
  })

  const streams = useQuery({
    queryKey: ['os', org, 'audit-streams'],
    enabled: !!org && tab === 'streams',
    queryFn: async () => {
      try {
        const data = await ado<{ value?: AuditStream[]; streams?: AuditStream[] } | AuditStream[]>({
          org,
          host: 'auditservice',
          path: '_apis/audit/streams',
          apiVersion: '7.1-preview.1'
        })
        if (Array.isArray(data)) return data
        return data.value ?? data.streams ?? []
      } catch (error) {
        if (error instanceof AdoError && (error.status === 404 || error.status === 400)) return []
        throw error
      }
    }
  })

  const shown = useMemo(() => {
    const query = search.trim().toLowerCase()
    const rows = logs.data?.entries ?? []
    if (!query) return rows
    return rows.filter((entry) =>
      `${entry.actorDisplayName ?? ''} ${entry.ipAddress ?? ''} ${entry.area ?? ''} ${entry.categoryDisplayName ?? ''} ${entry.category ?? ''} ${detailOf(entry)}`
        .toLowerCase()
        .includes(query)
    )
  }, [logs.data, search])

  const applyPeriod = () => {
    setTokens([null])
    setPage(0)
    setApplied({ start, end })
  }

  const nextPage = () => {
    const token = logs.data?.continuationToken
    if (!token) return
    setTokens((current) => {
      const copy = current.slice(0, page + 1)
      copy[page + 1] = token
      return copy
    })
    setPage((value) => value + 1)
  }

  const exportFile = async (kind: 'csv' | 'json') => {
    setExporting(true)
    setExportError(null)
    try {
      const all = await loadAllAudit(org, applied.start, applied.end)
      const query = search.trim().toLowerCase()
      const rows = query
        ? all.filter((entry) =>
            `${entry.actorDisplayName ?? ''} ${entry.ipAddress ?? ''} ${entry.area ?? ''} ${detailOf(entry)}`.toLowerCase().includes(query)
          )
        : all
      if (kind === 'json') {
        downloadText(`auditoria-${applied.start}-${applied.end}.json`, JSON.stringify(rows, null, 2), 'application/json')
      } else {
        downloadText(
          `auditoria-${applied.start}-${applied.end}.csv`,
          toCsv([
            ['Data e hora', 'Ator', 'IP', 'Área', 'Categoria', 'Detalhes'],
            ...rows.map((entry) => [
              formatDate(entry.timestamp),
              entry.actorDisplayName ?? '',
              entry.ipAddress ?? '',
              entry.area ?? '',
              entry.categoryDisplayName ?? entry.category ?? '',
              detailOf(entry)
            ])
          ]),
          'text/csv;charset=utf-8'
        )
      }
    } catch (error) {
      setExportError(error instanceof Error ? error.message : String(error))
    } finally {
      setExporting(false)
    }
  }

  const portal = webUrl(org, '_settings/audit')

  return (
    <>
      <PageHeader title="Auditoria" actions={<ExternalButton url={portal} />}>
        <Tabs
          tabs={[
            { key: 'logs', label: 'Logs' },
            { key: 'streams', label: 'Streams' }
          ]}
          value={tab}
          onChange={setTab}
        />
      </PageHeader>
      {tab === 'logs' ? (
        <div className="flex flex-col gap-4 p-6">
          <Toolbar className="mx-0! my-0!">
            <ToolbarGroup>
              <label className="flex items-center gap-2 text-sm">
                De
                <Input type="date" value={start} onChange={(event) => setStart(event.target.value)} aria-label="Início do período" />
              </label>
              <label className="flex items-center gap-2 text-sm">
                Até
                <Input type="date" value={end} onChange={(event) => setEnd(event.target.value)} aria-label="Fim do período" />
              </label>
              <Button onClick={applyPeriod}>Aplicar período</Button>
            </ToolbarGroup>
            <ToolbarSearch value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar" aria-label="Buscar na auditoria" />
            <ToolbarGroup>
              <Button icon={<AdoIcon name="Download" size={14} />} loading={exporting} onClick={() => exportFile('csv')}>
                Exportar CSV
              </Button>
              <Button icon={<AdoIcon name="Download" size={14} />} loading={exporting} onClick={() => exportFile('json')}>
                Exportar JSON
              </Button>
            </ToolbarGroup>
          </Toolbar>
          {exportError && <ErrorBox error={exportError} />}
          {logs.isLoading && <Loading label="Carregando logs…" />}
          {logs.isError && <ErrorBox error={logs.error} onRetry={() => logs.refetch()} />}
          {logs.data &&
            (shown.length === 0 ? (
              <Empty title={search ? 'Nenhum log com essa busca' : 'Nenhum log no período'} />
            ) : (
              <Section title="Logs">
                <Table
                  persistKey="orgSettings.audit"
                  rows={shown}
                  rowKey={(entry) => entry.id || entry.correlationId || `${entry.timestamp}-${entry.actorDisplayName}-${entry.actionId}`}
                  columns={[
                    { key: 'when', header: 'Data e hora', render: (entry) => <span className="text-muted">{formatDate(entry.timestamp) || '—'}</span>, sortValue: (entry) => entry.timestamp },
                    { key: 'actor', header: 'Ator', render: (entry) => entry.actorDisplayName || entry.actorCUID || '—' },
                    { key: 'ip', header: 'IP', render: (entry) => <span className="narrow">{entry.ipAddress || '—'}</span> },
                    { key: 'area', header: 'Área', render: (entry) => entry.area || '—' },
                    { key: 'cat', header: 'Categoria', render: (entry) => entry.categoryDisplayName || entry.category || '—' },
                    { key: 'details', header: 'Detalhes', render: (entry) => <span className="block max-w-[360px] truncate">{detailOf(entry)}</span> }
                  ]}
                />
              </Section>
            ))}
          <div className="flex items-center gap-2">
            <Button disabled={page === 0} onClick={() => setPage((value) => Math.max(0, value - 1))}>
              Anterior
            </Button>
            <span className="text-sm text-muted">Página {page + 1}</span>
            <Button disabled={!logs.data?.continuationToken} onClick={nextPage}>
              Próxima
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4 p-6">
          <div className="flex gap-2">
            <Button variant="primary" onClick={() => openExternal(portal)}>
              Criar no portal
            </Button>
          </div>
          {streams.isLoading && <Loading />}
          {streams.isError && <ErrorBox error={streams.error} onRetry={() => streams.refetch()} />}
          {streams.data &&
            (streams.data.length === 0 ? (
              <Empty title="Nenhum stream de auditoria" />
            ) : (
              <Section title="Streams">
                <Table
                  persistKey="orgSettings.audit.streams"
                  rows={streams.data}
                  rowKey={(stream) => stream.id}
                  columns={[
                    { key: 'name', header: 'Nome', render: (stream) => <span className="font-semibold">{stream.displayName || stream.id}</span> },
                    { key: 'status', header: 'Situação', render: (stream) => stream.status || '—' },
                    { key: 'type', header: 'Destino', render: (stream) => stream.consumerType || '—' },
                    {
                      key: 'act',
                      header: '',
                      align: 'right',
                      width: 140,
                      render: () => (
                        <Button size="sm" onClick={() => openExternal(portal)}>
                          Editar no portal
                        </Button>
                      )
                    }
                  ]}
                />
              </Section>
            ))}
        </div>
      )}
    </>
  )
}
