// Environments: implantações feitas por esta execução.
import { useQueries } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Empty, ErrorBox, Loading, Section, StateLabel } from '@/components/ui'
import { adoList, seg } from '@/lib/api'
import { buildZone } from '@/lib/zones'
import { pipelinesBase } from '../lib'
import { useEnvironments } from '../queries'
import { formatMs, runDurationMs } from '../lib'

interface DeployRecord {
  id: number
  stageName?: string
  jobName?: string
  result?: string | null
  startTime?: string | null
  finishTime?: string | null
  owner?: { id?: number; name?: string }
}

const resultLabel = (r?: string | null) =>
  ({ succeeded: 'Sucesso', failed: 'Falhou', canceled: 'Cancelado', abandoned: 'Abandonado', skipped: 'Ignorado', succeededWithIssues: 'Com avisos' })[r ?? ''] ?? (r ? r : 'Em execução')

export function EnvironmentsTab({ org, project, buildId }: { org: string; project: string; buildId: number }) {
  const envs = useEnvironments(org, project)
  const list = (envs.data ?? []).slice(0, 40)
  const recs = useQueries({
    queries: list.map((e) => ({
      queryKey: [org, project, 'pipelines', 'env-records-run', e.id],
      queryFn: () =>
        adoList<DeployRecord>({
          org,
          path: `${seg(project)}/_apis/distributedtask/environments/${e.id}/environmentdeploymentrecords`,
          query: { top: 50 }
        })
    }))
  })
  const base = pipelinesBase(org, project)
  const loading = envs.isLoading || recs.some((r) => r.isLoading)
  const rows = list.flatMap((e, i) =>
    (recs[i]?.data ?? []).filter((r) => r.owner?.id === buildId).map((r) => ({ env: e, rec: r }))
  )
  return (
    <div className="p-6">
      <Section title="Environments">
        {loading && <Loading label="Carregando environments…" />}
        {envs.isError && <ErrorBox error={envs.error} onRetry={() => envs.refetch()} />}
        {!loading && rows.length === 0 && !envs.isError && <Empty title="Esta execução não implantou em nenhum environment" />}
        {rows.length > 0 && (
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-left text-[12px] text-muted">
                <th className="px-3 py-1 font-medium">Environment</th>
                <th className="px-3 py-1 font-medium">Stage</th>
                <th className="px-3 py-1 font-medium">Job</th>
                <th className="px-3 py-1 font-medium">Estado</th>
                <th className="px-3 py-1 font-medium">Duração</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ env, rec }) => (
                <tr key={`${env.id}-${rec.id}`} className="border-t border-border">
                  <td className="px-3 py-1.5">
                    <Link className="text-accent hover:underline" to={`${base}/environments/${env.id}`}>
                      {env.name}
                    </Link>
                  </td>
                  <td className="px-3 py-1.5">{rec.stageName ?? '—'}</td>
                  <td className="px-3 py-1.5">{rec.jobName ?? '—'}</td>
                  <td className="px-3 py-1.5">
                    <StateLabel zone={rec.result ? buildZone('completed', rec.result) : 'progress'}>{resultLabel(rec.result)}</StateLabel>
                  </td>
                  <td className="narrow px-3 py-1.5">{formatMs(runDurationMs({ startTime: rec.startTime, finishTime: rec.finishTime }))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
    </div>
  )
}
