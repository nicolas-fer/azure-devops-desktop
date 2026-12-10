import { useQuery } from '@tanstack/react-query'
import { AdoError, ado, webUrl } from '@/lib/api'
import { useScope, useProjects } from '@/lib/context'
import { Code, ErrorBox, ExternalButton, Loading, PageHeader, Section } from '@/components/ui'

interface ConnectionData {
  instanceId?: string
  deploymentType?: string
  authenticatedUser?: { providerDisplayName?: string }
  locationServiceData?: { serviceOwner?: string; defaultAccessMappingMoniker?: string }
}

interface OrgInfo {
  name?: string
  description?: string
  timeZone?: string | { displayName?: string; id?: string }
  region?: string
  geography?: string
  location?: string
  owner?: string | { displayName?: string; principalName?: string }
}

const textOf = (value?: string | { displayName?: string; id?: string; principalName?: string }) => {
  if (!value) return ''
  if (typeof value === 'string') return value
  return value.displayName || value.principalName || value.id || ''
}

async function loadOrg(org: string): Promise<OrgInfo | null> {
  try {
    return await ado<OrgInfo>({ org, path: '_apis/organization', apiVersion: '7.1-preview.1' })
  } catch (error) {
    if (error instanceof AdoError && (error.status === 404 || error.status === 400)) return null
    throw error
  }
}

export function OrgOverview() {
  const { org } = useScope()
  const conn = useQuery({
    queryKey: ['os', org, 'connection'],
    enabled: !!org,
    queryFn: () => ado<ConnectionData>({ org, path: '_apis/connectionData', apiVersion: null })
  })
  const info = useQuery({
    queryKey: ['os', org, 'organization'],
    enabled: !!org,
    queryFn: () => loadOrg(org)
  })
  const projects = useProjects(org)
  const portal = webUrl(org, '_settings/organizationOverview')
  const description = info.data?.description?.trim() || ''
  const timeZone = textOf(info.data?.timeZone)
  const region = info.data?.region || info.data?.geography || info.data?.location || ''
  const owner = textOf(info.data?.owner) || conn.data?.locationServiceData?.serviceOwner || ''

  return (
    <>
      <PageHeader title={org} subtitle="Configurações da organização" actions={<ExternalButton url={portal} label="Alterar no portal" />} />
      <div className="flex flex-col gap-6 p-6">
        {conn.isLoading && <Loading />}
        {conn.isError && <ErrorBox error={conn.error} onRetry={() => conn.refetch()} />}
        {info.isError && <ErrorBox error={info.error} onRetry={() => info.refetch()} />}
        {conn.data && (
          <Section title="Organização">
            <dl className="grid grid-cols-[180px_1fr] gap-x-4 gap-y-2 p-3 text-sm">
              <dt className="text-muted">Nome</dt>
              <dd className="font-semibold">{info.data?.name || org}</dd>
              <dt className="text-muted">URL</dt>
              <dd>
                <Code>{webUrl(org)}</Code>
              </dd>
              <dt className="text-muted">Descrição</dt>
              <dd>{description || <span className="text-muted">Não exposta pela API. Altere no portal.</span>}</dd>
              <dt className="text-muted">Fuso horário</dt>
              <dd>{timeZone || <span className="text-muted">Não exposto pela API. Altere no portal.</span>}</dd>
              <dt className="text-muted">Região</dt>
              <dd>{region || <span className="text-muted">Não exposta pela API. Altere no portal.</span>}</dd>
              <dt className="text-muted">Proprietário</dt>
              <dd>{owner || <span className="text-muted">Não exposto pela API. Altere no portal.</span>}</dd>
              <dt className="text-muted">Tipo de implantação</dt>
              <dd>{conn.data.deploymentType === 'cloud' ? 'Nuvem (Azure DevOps Services)' : conn.data.deploymentType ?? '—'}</dd>
              <dt className="text-muted">ID da instância</dt>
              <dd>
                <Code>{conn.data.instanceId ?? '—'}</Code>
              </dd>
            </dl>
          </Section>
        )}
        {projects.data && (
          <div className="text-sm text-muted">
            {projects.data.length} {projects.data.length === 1 ? 'projeto' : 'projetos'} nesta organização.
          </div>
        )}
      </div>
    </>
  )
}
