import { useQuery } from '@tanstack/react-query'
import { adoList, openExternal, seg, webUrl } from '@/lib/api'
import { Badge, Button, Empty, ErrorBox, Loading, Section, StateLabel } from '@/components/ui'

interface CheckConfig {
  id: number
  type?: { name?: string; id?: string }
  isEnabled?: boolean
  settings?: { displayName?: string }
  timeout?: number
}

export function ChecksPanel({
  org,
  project,
  resourceType,
  resourceId,
  portalPath
}: {
  org: string
  project: string
  resourceType: string
  resourceId: string
  portalPath: string
}) {
  const checks = useQuery({
    queryKey: ['ps', org, project, 'checks', resourceType, resourceId],
    queryFn: () =>
      adoList<CheckConfig>({
        org,
        path: `${seg(project)}/_apis/pipelines/checks/configurations`,
        query: { resourceType, resourceId }
      })
  })
  return (
    <Section
      title="Aprovações e checks"
      actions={
        <Button size="sm" onClick={() => openExternal(webUrl(org, portalPath))}>
          Abrir no portal
        </Button>
      }
    >
      {checks.isLoading && <Loading />}
      {checks.isError && <ErrorBox error={checks.error} onRetry={() => checks.refetch()} />}
      {checks.data && checks.data.length === 0 && <Empty title="Nenhuma aprovação ou check" />}
      {checks.data && checks.data.length > 0 && (
        <ul className="divide-y divide-border">
          {checks.data.map((c) => (
            <li key={c.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="flex-1 font-semibold">{c.settings?.displayName || c.type?.name || `Check ${c.id}`}</span>
              <Badge>{c.type?.name ?? 'check'}</Badge>
              {c.isEnabled === false ? <StateLabel zone="idle">Inativo</StateLabel> : <StateLabel zone="done">Ativo</StateLabel>}
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}
