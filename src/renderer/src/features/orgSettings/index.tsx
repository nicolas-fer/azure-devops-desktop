import { Navigate, Route, Routes } from 'react-router-dom'
import { Settings } from 'lucide-react'
import type { FeatureModule } from '../types'
import { useScope } from '@/lib/context'
import { WebOnlyPage } from '@/components/WebOnlyPage'
import { OrgOverview } from './OrgOverview'
import { OrgProjects } from './OrgProjects'
import { OrgUsers } from './OrgUsers'
import { OrgGroups } from './OrgGroups'
import { OrgPools } from './OrgPools'
import { OrgExtensions } from './OrgExtensions'
import { OrgProcesses } from './OrgProcesses'
import { OrgAuditing } from './OrgAuditing'
import { OrgGlobalNotifications } from './OrgGlobalNotifications'
import { OrgDeploymentPools } from './OrgDeploymentPools'
import { OrgParallelJobs } from './OrgParallelJobs'

/** Página só web do portal, na área de configurações da organização. */
function OrgWebOnly({ title, description, sub = '' }: { title: string; description: string; sub?: string }) {
  const { org } = useScope()
  return <WebOnlyPage title={title} description={description} url={`https://dev.azure.com/${org}/_settings${sub}`} />
}

const nav = [
  { group: 'Geral', label: 'Visão geral', path: 'overview' },
  { group: 'Geral', label: 'Projetos', path: 'projects' },
  { group: 'Geral', label: 'Usuários', path: 'users' },
  { group: 'Geral', label: 'Cobrança', path: 'billing' },
  { group: 'Geral', label: 'Auditoria', path: 'auditing' },
  { group: 'Geral', label: 'Notificações globais', path: 'notifications' },
  { group: 'Geral', label: 'Uso', path: 'usage' },
  { group: 'Geral', label: 'Extensões', path: 'extensions' },
  { group: 'Geral', label: 'Microsoft Entra', path: 'entra' },
  { group: 'Segurança', label: 'Políticas', path: 'policies' },
  { group: 'Segurança', label: 'Permissões', path: 'groups' },
  { group: 'Boards', label: 'Processo', path: 'processes' },
  { group: 'Pipelines', label: 'Agent pools', path: 'pools' },
  { group: 'Pipelines', label: 'Configurações', path: 'pipelinesettings' },
  { group: 'Pipelines', label: 'Deployment pools', path: 'deploymentpools' },
  { group: 'Pipelines', label: 'Parallel jobs', path: 'paralleljobs' },
  { group: 'Pipelines', label: 'OAuth configurations', path: 'oauth' },
  { group: 'Repos', label: 'Repositórios', path: 'repositories' },
  { group: 'Artifacts', label: 'Armazenamento', path: 'storage' }
]

export const orgSettingsFeature: FeatureModule = {
  id: 'orgSettings',
  label: 'Configurações da organização',
  icon: Settings,
  scope: 'org',
  path: '_settings',
  nav,
  Routes: () => (
    <Routes>
      <Route path="overview/*" element={<OrgOverview />} />
      <Route path="projects/*" element={<OrgProjects />} />
      <Route path="users/*" element={<OrgUsers />} />
      <Route
        path="billing/*"
        element={<OrgWebOnly title="Cobrança" description="A cobrança da organização só pode ser gerenciada no portal." sub="/billing" />}
      />
      <Route path="auditing/*" element={<OrgAuditing />} />
      <Route path="notifications/*" element={<OrgGlobalNotifications />} />
      <Route path="usage/*" element={<OrgWebOnly title="Uso" description="O uso da organização só pode ser consultado no portal." />} />
      <Route path="extensions/*" element={<OrgExtensions />} />
      <Route
        path="entra/*"
        element={
          <OrgWebOnly
            title="Microsoft Entra"
            description="A conexão com o Microsoft Entra só pode ser gerenciada no portal."
            sub="/organizationAad"
          />
        }
      />
      <Route
        path="policies/*"
        element={
          <OrgWebOnly title="Políticas" description="As políticas de segurança da organização só podem ser gerenciadas no portal." sub="/organizationPolicy" />
        }
      />
      <Route path="groups/*" element={<OrgGroups />} />
      <Route path="processes/*" element={<OrgProcesses />} />
      <Route path="pools/*" element={<OrgPools />} />
      <Route
        path="pipelinesettings/*"
        element={
          <OrgWebOnly
            title="Configurações de Pipelines"
            description="As configurações de Pipelines da organização só podem ser gerenciadas no portal."
            sub="/pipelinessettings"
          />
        }
      />
      <Route path="deploymentpools/*" element={<OrgDeploymentPools />} />
      <Route path="paralleljobs/*" element={<OrgParallelJobs />} />
      <Route
        path="oauth/*"
        element={
          <OrgWebOnly
            title="OAuth configurations"
            description="As configurações de OAuth da organização só podem ser gerenciadas no portal."
            sub="/oauth"
          />
        }
      />
      <Route
        path="repositories/*"
        element={
          <OrgWebOnly
            title="Repositórios"
            description="As configurações de repositórios da organização só podem ser gerenciadas no portal."
            sub="/repositories"
          />
        }
      />
      <Route
        path="storage/*"
        element={<OrgWebOnly title="Armazenamento" description="O uso de armazenamento da organização só pode ser consultado no portal." />}
      />
      <Route path="*" element={<Navigate to="overview" replace />} />
    </Routes>
  )
}
