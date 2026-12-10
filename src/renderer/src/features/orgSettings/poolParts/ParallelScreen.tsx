import { useQuery } from '@tanstack/react-query'
import { ado, adoList, openExternal, webUrl } from '@/lib/api'
import { useScope } from '@/lib/context'
import { Button, Empty, ErrorBox, Loading, PageHeader, Section, Table, formatDuration } from '@/components/ui'
import type { AgentPool, JobRequest, ResourceSlice } from './types'

interface ResourceUsage {
  hostedPipelines?: ResourceSlice
  privatePipelines?: ResourceSlice
  hostedLicenseDetails?: ResourceSlice
  privateLicenseDetails?: ResourceSlice
}

const slice = (u: ResourceUsage | undefined, hosted: boolean): ResourceSlice =>
  (hosted ? u?.hostedPipelines ?? u?.hostedLicenseDetails : u?.privatePipelines ?? u?.privateLicenseDetails) ?? {}

export function ParallelJobs() {
  const { org } = useScope()
  const usage = useQuery({
    queryKey: ['os', org, 'resourceusage'],
    enabled: !!org,
    queryFn: () => ado<ResourceUsage>({ org, path: '_apis/distributedtask/resourceusage' })
  })
  const jobs = useQuery({
    queryKey: ['os', org, 'running-jobs'],
    enabled: !!org,
    queryFn: async () => {
      const pools = await adoList<AgentPool>({ org, path: '_apis/distributedtask/pools' })
      const lists = await Promise.all(
        pools.slice(0, 12).map(async (p) => {
          const reqs = await adoList<JobRequest>({ org, path: `_apis/distributedtask/pools/${p.id}/jobrequests` }).catch(() => [] as JobRequest[])
          return reqs.filter((j) => !j.finishTime).map((j) => ({ ...j, pool: p.name, hosted: p.isHosted }))
        })
      )
      return lists.flat() as (JobRequest & { pool: string; hosted: boolean })[]
    }
  })

  return (
    <>
      <PageHeader
        title="Parallel jobs"
        actions={
          <Button variant="primary" onClick={() => openExternal(webUrl(org, '_settings/billing'))}>
            Alterar ou comprar
          </Button>
        }
      />
      <div className="flex flex-col gap-4 p-6">
        {usage.isLoading && <Loading />}
        {usage.isError && <ErrorBox error={usage.error} onRetry={() => usage.refetch()} />}
        {usage.data && (
          <div className="grid gap-4 md:grid-cols-2">
            <LicenseCard title="Microsoft-hosted" data={slice(usage.data, true)} />
            <LicenseCard title="Self-hosted" data={slice(usage.data, false)} />
          </div>
        )}
        {jobs.isLoading && <Loading label="Carregando jobs…" />}
        {jobs.data &&
          (jobs.data.length === 0 ? (
            <Empty title="Nenhum job em andamento" />
          ) : (
            <Section title="Jobs em andamento">
              <Table
                persistKey="orgSettings.parallel.jobs"
                rows={jobs.data}
                rowKey={(j) => j.requestId}
                columns={[
                  { key: 'pipe', header: 'Pipeline', render: (j) => <span className="font-semibold">{j.definition?.name ?? '—'}</span> },
                  { key: 'pool', header: 'Pool', render: (j) => j.pool },
                  { key: 'kind', header: 'Tipo', render: (j) => (j.hosted ? 'Microsoft-hosted' : 'Self-hosted') },
                  { key: 'agent', header: 'Agente', render: (j) => j.reservedAgent?.name ?? '—' },
                  { key: 'dur', header: 'Duração', render: (j) => formatDuration(j.assignTime ?? j.queueTime, new Date().toISOString()) }
                ]}
              />
            </Section>
          ))}
      </div>
    </>
  )
}

function LicenseCard({ title, data }: { title: string; data: ResourceSlice }) {
  const rows = [
    ['Limite', data.resourceLimit ?? data.totalCount],
    ['Em uso', data.usedCount],
    ['Na fila', data.queuedCount]
  ]
  return (
    <Section title={title}>
      <dl className="grid grid-cols-3 gap-2 p-3 text-sm">
        {rows.map(([label, value]) => (
          <div key={String(label)}>
            <dt className="text-muted">{label}</dt>
            <dd className="narrow text-base font-semibold">{value ?? '—'}</dd>
          </div>
        ))}
      </dl>
    </Section>
  )
}
