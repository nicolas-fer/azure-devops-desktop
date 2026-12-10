// Abas Deployments e Analytics da definição (calculadas a partir de GET release/deployments).
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Empty, ErrorBox, Loading, Person, Select, StateLabel, StatusIcon, Table, TimeAgo, ZoneSquare, formatDuration, type Column } from '@/components/ui'
import { useDeployments, useFullDefinition } from './hooks'
import { DEPLOY_LABEL, deployZone, type RDeployment } from './model'

export function DefinitionDeployments({ org, project, base, definitionId }: { org: string; project: string; base: string; definitionId: number }) {
  const navigate = useNavigate()
  const def = useFullDefinition(org, project, definitionId)
  const [status, setStatus] = useState('')
  const [env, setEnv] = useState(0)
  const q = useDeployments(org, project, definitionId, status, env)

  const columns: Column<RDeployment>[] = [
    { key: 'release', header: 'Release', width: '22%', render: (d) => <span className="truncate font-semibold">{d.release?.name ?? '—'}</span> },
    { key: 'stage', header: 'Stage', width: '18%', render: (d) => <span className="truncate">{d.releaseEnvironment?.name ?? '—'}</span> },
    {
      key: 'status',
      header: 'Estado',
      width: 160,
      render: (d) => <StateLabel zone={deployZone(d.deploymentStatus)} icon={<StatusIcon zone={deployZone(d.deploymentStatus)} />}>{DEPLOY_LABEL[d.deploymentStatus ?? 'undefined'] ?? d.deploymentStatus}</StateLabel>
    },
    { key: 'attempt', header: 'Tentativa', width: 90, render: (d) => <span className="narrow">{d.attempt ?? 1}</span> },
    { key: 'by', header: 'Solicitada por', width: 200, render: (d) => <Person identity={d.requestedFor ?? d.requestedBy ?? null} size={18} /> },
    { key: 'when', header: 'Iniciada', width: 130, render: (d) => <span className="text-[12px] whitespace-nowrap text-muted"><TimeAgo date={d.startedOn ?? d.queuedOn} /></span> },
    { key: 'dur', header: 'Duração', width: 100, render: (d) => <span className="narrow text-[12px] text-muted">{formatDuration(d.startedOn, d.completedOn)}</span> }
  ]

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-6 py-3">
        <Select aria-label="Filtrar por stage" value={env} onChange={(e) => setEnv(Number(e.target.value))}>
          <option value={0}>Todos os stages</option>
          {(def.data?.environments ?? []).map((e) => (
            <option key={e.id} value={e.id}>{e.name}</option>
          ))}
        </Select>
        <Select aria-label="Filtrar por estado" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Todos os estados</option>
          <option value="succeeded">Sucesso</option>
          <option value="failed">Falhou</option>
          <option value="partiallySucceeded">Parcial</option>
          <option value="inProgress">Em implantação</option>
          <option value="notDeployed">Não implantado</option>
        </Select>
      </div>
      {q.isLoading && <Loading label="Carregando deployments…" />}
      {q.isError && <ErrorBox error={q.error} onRetry={() => q.refetch()} />}
      {q.data && q.data.length === 0 && <Empty title="Nenhum deployment encontrado" />}
      {q.data && q.data.length > 0 && (
        <div className="min-h-0 flex-1 overflow-auto">
          <Table
            persistKey="pipelines.releases.deployments"
            rows={q.data}
            rowKey={(d) => d.id}
            zone={(d) => deployZone(d.deploymentStatus)}
            onRowClick={(d) => d.release && navigate(`${base}/release/${d.release.id}?tab=logs${d.releaseEnvironment ? `&env=${d.releaseEnvironment.id}` : ''}`)}
            columns={columns}
          />
        </div>
      )}
    </div>
  )
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="min-w-40 flex-1 rounded-md bg-surface shadow-sm px-4 py-3">
      <div className="text-[12px] font-semibold text-muted">{label}</div>
      <div className="mt-1 text-[28px] leading-8 font-semibold">{value}</div>
      {hint && <div className="mt-0.5 text-[12px] text-muted">{hint}</div>}
    </div>
  )
}

export function DefinitionAnalytics({ org, project, definitionId }: { org: string; project: string; definitionId: number }) {
  const q = useDeployments(org, project, definitionId)
  const stats = useMemo(() => {
    const rows = (q.data ?? []).filter((d) => d.deploymentStatus && d.deploymentStatus !== 'notDeployed')
    const done = rows.filter((d) => d.deploymentStatus === 'succeeded' || d.deploymentStatus === 'failed' || d.deploymentStatus === 'partiallySucceeded')
    const ok = done.filter((d) => d.deploymentStatus === 'succeeded').length
    const durs = done
      .map((d) => (d.startedOn && d.completedOn ? new Date(d.completedOn).getTime() - new Date(d.startedOn).getTime() : NaN))
      .filter((n) => Number.isFinite(n) && n >= 0)
    const byStage = new Map<string, { ok: number; fail: number; total: number; ms: number[] }>()
    for (const d of done) {
      const k = d.releaseEnvironment?.name ?? '—'
      const s = byStage.get(k) ?? { ok: 0, fail: 0, total: 0, ms: [] }
      s.total++
      if (d.deploymentStatus === 'succeeded') s.ok++
      else s.fail++
      if (d.startedOn && d.completedOn) s.ms.push(new Date(d.completedOn).getTime() - new Date(d.startedOn).getTime())
      byStage.set(k, s)
    }
    const avg = durs.length ? durs.reduce((a, b) => a + b, 0) / durs.length : null
    return { total: done.length, ok, fail: done.length - ok, rate: done.length ? Math.round((ok / done.length) * 100) : null, avg, byStage: [...byStage.entries()] }
  }, [q.data])

  const fmt = (ms: number | null) => {
    if (ms === null) return '—'
    const s = Math.round(ms / 1000)
    if (s < 60) return `${s}s`
    const m = Math.floor(s / 60)
    return m < 60 ? `${m}m ${String(s % 60).padStart(2, '0')}s` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`
  }

  if (q.isLoading) return <Loading label="Calculando análise…" />
  if (q.isError) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />
  if (!stats.total) return <Empty title="Sem deployments concluídos para analisar" />

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-6">
      <div className="flex flex-wrap gap-3">
        <Tile label="Deployments concluídos" value={String(stats.total)} hint="Últimos 100 da definição" />
        <Tile label="Taxa de sucesso" value={stats.rate === null ? '—' : `${stats.rate}%`} hint={`${stats.ok} com sucesso · ${stats.fail} sem sucesso`} />
        <Tile label="Duração média" value={fmt(stats.avg)} />
      </div>
      <div>
        <div className="text-base font-semibold border-b border-border pb-1">Por stage</div>
        {stats.byStage.map(([name, s]) => {
          const pct = Math.round((s.ok / s.total) * 100)
          const avg = s.ms.length ? s.ms.reduce((a, b) => a + b, 0) / s.ms.length : null
          return (
            <div key={name} className="flex items-center gap-3 border-b border-border py-2">
              <span className="w-56 min-w-0 shrink-0 truncate font-semibold">{name}</span>
              <span className="flex h-2 w-64 shrink-0 bg-surface-2" title={`${pct}% de sucesso`}>
                <span className="bg-zone-done" style={{ width: `${pct}%` }} />
                <span className="bg-zone-fail" style={{ width: `${100 - pct}%` }} />
              </span>
              <span className="narrow w-14 shrink-0 text-right font-semibold">{pct}%</span>
              <span className="flex items-center gap-1 text-[12px] text-muted">
                <ZoneSquare zone="done" /> {s.ok}
                <ZoneSquare zone="fail" className="ml-2" /> {s.fail}
              </span>
              <span className="flex-1" />
              <span className="narrow text-[12px] text-muted">Média {fmt(avg)}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
