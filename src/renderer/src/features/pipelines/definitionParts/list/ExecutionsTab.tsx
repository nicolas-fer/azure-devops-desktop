// Aba Execuções da lista: todas as execuções do projeto, com filtros do portal e paginação ("Carregar mais").
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Code, Empty, ErrorBox, IdCell, Input, Loading, Select, StateLabel, StatusIcon, Table, TimeAgo, Toolbar, ToolbarGroup, ToolbarSearch, type Column } from '@/components/ui'
import { isMe, useMe, useScope } from '@/lib/context'
import { commitMessage, formatMs, pipelinesBase, runDurationMs, runStateLabel, runZone, shortRef } from '../../lib'
import { useDefinitions } from '../../queries'
import type { Build } from '../../types'
import { useBuildTags, useGitRepos, useProjectBuilds } from './queries'
import { AdoIcon } from '@/components/AdoIcon'

/** Filtro de estado: combina statusFilter (em andamento/na fila) e resultFilter (resultado final). */
const STATE_OPTIONS: { value: string; label: string; status?: string; result?: string }[] = [
  { value: '', label: 'Todos os estados' },
  { value: 'progress', label: 'Em execução', status: 'inProgress' },
  { value: 'queue', label: 'Na fila', status: 'notStarted' },
  { value: 'succeeded', label: 'Sucesso', result: 'succeeded' },
  { value: 'failed', label: 'Falhou', result: 'failed' },
  { value: 'partial', label: 'Parcial', result: 'partiallySucceeded' },
  { value: 'canceled', label: 'Cancelado', result: 'canceled' }
]

export function ExecutionsTab() {
  const { org, project } = useScope()
  const base = pipelinesBase(org, project)
  const navigate = useNavigate()
  const me = useMe(org)
  const defs = useDefinitions(org, project)
  const repos = useGitRepos(org, project)
  const tags = useBuildTags(org, project)

  const [state, setState] = useState('')
  const [branch, setBranch] = useState('')
  const [requestedFor, setRequestedFor] = useState('')
  const [repositoryId, setRepositoryId] = useState('')
  const [tag, setTag] = useState('')
  const [definitionId, setDefinitionId] = useState('')

  const st = STATE_OPTIONS.find((o) => o.value === state)
  const q = useProjectBuilds(org, project, {
    statusFilter: st?.status,
    resultFilter: st?.result,
    branch: branch.trim() || undefined,
    requestedFor: requestedFor.trim() || undefined,
    repositoryId: repositoryId || undefined,
    tag: tag || undefined,
    definitionId: definitionId ? Number(definitionId) : undefined
  })

  const builds = useMemo(() => q.data?.pages.flatMap((p) => p.items) ?? [], [q.data])

  const columns: Column<Build>[] = [
    {
      key: 'desc',
      header: 'Descrição',
      render: (b) => (
        <div className="flex min-w-0 items-center gap-2">
          <StatusIcon zone={runZone(b)} />
          <div className="min-w-0">
            <div className="truncate font-medium">{commitMessage(b) || b.definition?.name || 'Execução'}</div>
            <div className="truncate text-[12px] text-muted">
              <IdCell>#{b.buildNumber}</IdCell> · {b.definition?.name}
            </div>
          </div>
        </div>
      )
    },
    {
      key: 'branch',
      header: 'Repositório / branch',
      width: 240,
      render: (b) =>
        b.sourceBranch ? (
          <div className="flex min-w-0 items-center gap-2">
            {b.repository?.name && <span className="truncate text-[12px] text-muted">{b.repository.name}</span>}
            <Code className="max-w-[160px] truncate">
              <AdoIcon name="OpenSource" size={12} className="mr-1 inline" />
              {shortRef(b.sourceBranch)}
            </Code>
          </div>
        ) : (
          <span className="text-muted">—</span>
        )
    },
    {
      key: 'by',
      header: 'Executado por',
      width: 170,
      render: (b) => <span className="truncate">{b.requestedFor?.displayName ?? '—'}</span>
    },
    {
      key: 'state',
      header: 'Estado',
      width: 130,
      render: (b) => <StateLabel zone={runZone(b)}>{runStateLabel(b)}</StateLabel>
    },
    {
      key: 'when',
      header: 'Quando',
      width: 120,
      render: (b) => <span className="text-[12px] whitespace-nowrap text-muted"><TimeAgo date={b.queueTime} /></span>
    },
    {
      key: 'duration',
      header: 'Duração',
      width: 90,
      align: 'right',
      render: (b) => <span className="narrow font-medium">{formatMs(runDurationMs(b))}</span>
    }
  ]

  // Sem nenhum filtro aplicado e sem execuções (projeto novo), só o estado vazio: a faixa de filtros some.
  const hasFilter = !!(state || branch || requestedFor || repositoryId || tag || definitionId)
  return (
    <>
      {(hasFilter || builds.length > 0) && (
        <Toolbar>
          <ToolbarSearch aria-label="Branch" placeholder="Branch (ex.: main)" value={branch} onChange={(e) => setBranch(e.target.value)} />
          <ToolbarGroup end>
            <Input aria-label="Solicitante" placeholder="Solicitante" value={requestedFor} onChange={(e) => setRequestedFor(e.target.value)} className="w-40" />
            <Select aria-label="Estado" value={state} onChange={(e) => setState(e.target.value)}>
              {STATE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
            <Select className="max-w-48" aria-label="Repositório" value={repositoryId} onChange={(e) => setRepositoryId(e.target.value)}>
              <option value="">Todos os repositórios</option>
              {(repos.data ?? []).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
            <Select className="max-w-40" aria-label="Tag" value={tag} onChange={(e) => setTag(e.target.value)}>
              <option value="">Todas as tags</option>
              {(tags.data ?? []).map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
            <Select className="max-w-48" aria-label="Pipeline" value={definitionId} onChange={(e) => setDefinitionId(e.target.value)}>
              <option value="">Todos os pipelines</option>
              {(defs.data ?? []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          </ToolbarGroup>
        </Toolbar>
      )}

      {q.isLoading && <Loading label="Carregando execuções…" />}
      {q.isError && <ErrorBox error={q.error} onRetry={() => q.refetch()} />}
      {q.data && builds.length === 0 && <Empty title="Nenhuma execução encontrada" />}
      {builds.length > 0 && (
        <>
          <Table
            persistKey="pipelines.list.execucoes"
            rows={builds}
            columns={columns}
            rowKey={(b) => b.id}
            className="[&>table]:table-fixed"
            mine={(b) => isMe(me.data, b.requestedFor)}
            rowClassName={() => 'group'}
            onRowClick={(b) => navigate(`${base}/run/${b.id}`)}
          />
          {q.hasNextPage && (
            <div className="flex justify-center py-3">
              <Button onClick={() => q.fetchNextPage()} loading={q.isFetchingNextPage}>
                Carregar mais
              </Button>
            </div>
          )}
        </>
      )}
    </>
  )
}
