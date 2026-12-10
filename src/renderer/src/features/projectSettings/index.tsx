import { Navigate, Route, Routes } from 'react-router-dom'
import { Settings } from 'lucide-react'
import type { FeatureModule } from '../types'
import { useScope } from '@/lib/context'
import { WebOnlyPage } from '@/components/WebOnlyPage'
import { Overview } from './Overview'
import { Teams } from './Teams'
import { Groups } from './Groups'
import { Notifications } from './Notifications'
import { Iterations } from './Iterations'
import { Repos } from './Repos'
import { Services } from './Services'
import { Queues } from './Queues'
import { Pipelines } from './Pipelines'
import { Board } from './Board'
import { ServiceHooks } from './ServiceHooks'
import { ReleaseRetention } from './ReleaseRetention'

/** Página só web do portal, na área de configurações do projeto. */
function ProjectWebOnly({ title, description, sub = '' }: { title: string; description: string; sub?: string }) {
  const { org, project } = useScope()
  return <WebOnlyPage title={title} description={description} url={`https://dev.azure.com/${org}/${project}/_settings${sub}`} />
}

const nav = [
  { group: 'Geral', label: 'Visão geral', path: 'overview' },
  { group: 'Geral', label: 'Times', path: 'teams' },
  { group: 'Geral', label: 'Permissões', path: 'permissions' },
  { group: 'Geral', label: 'Notificações', path: 'notifications' },
  { group: 'Geral', label: 'Service hooks', path: 'servicehooks' },
  { group: 'Boards', label: 'Configuração do projeto', path: 'iterations' },
  { group: 'Boards', label: 'Configuração do time', path: 'board' },
  { group: 'Boards', label: 'Conexões do GitHub', path: 'github' },
  { group: 'Pipelines', label: 'Agent pools', path: 'queues' },
  { group: 'Pipelines', label: 'Parallel jobs', path: 'paralleljobs' },
  { group: 'Pipelines', label: 'Configurações', path: 'pipelines' },
  { group: 'Pipelines', label: 'Retenção de releases', path: 'releaseretention' },
  { group: 'Pipelines', label: 'Conexões de serviço', path: 'services' },
  { group: 'Repos', label: 'Repositórios', path: 'repos' },
  { group: 'Artifacts', label: 'Armazenamento', path: 'storage' }
]

export const projectSettingsFeature: FeatureModule = {
  id: 'projectSettings',
  label: 'Configurações do projeto',
  icon: Settings,
  scope: 'project',
  path: '_settings',
  nav,
  Routes: () => (
    <Routes>
      <Route path="overview/*" element={<Overview />} />
      <Route path="teams/*" element={<Teams />} />
      <Route path="permissions/*" element={<Groups />} />
      <Route path="notifications/*" element={<Notifications />} />
      <Route path="servicehooks/*" element={<ServiceHooks />} />
      <Route path="iterations/*" element={<Iterations />} />
      <Route path="board/*" element={<Board />} />
      <Route
        path="github/*"
        element={
          <ProjectWebOnly
            title="Conexões do GitHub"
            description="As conexões do GitHub com o Azure Boards só podem ser gerenciadas no portal."
            sub="/boards-external-integration"
          />
        }
      />
      <Route path="queues/*" element={<Queues />} />
      <Route
        path="paralleljobs/*"
        element={<ProjectWebOnly title="Parallel jobs" description="Os jobs paralelos do projeto só podem ser consultados no portal." />}
      />
      <Route path="pipelines/*" element={<Pipelines />} />
      <Route path="releaseretention/*" element={<ReleaseRetention />} />
      <Route path="services/*" element={<Services />} />
      <Route path="repos/*" element={<Repos />} />
      <Route
        path="storage/*"
        element={<ProjectWebOnly title="Armazenamento" description="O uso de armazenamento do projeto só pode ser consultado no portal." />}
      />
      <Route path="*" element={<Navigate to="overview" replace />} />
    </Routes>
  )
}
