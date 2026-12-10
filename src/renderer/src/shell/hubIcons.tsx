import type { AdoIconName } from '@/components/AdoIcon'
import artifacts from '@/assets/ado/hubs/artifacts.svg'
import boards from '@/assets/ado/hubs/boards.svg'
import pipelines from '@/assets/ado/hubs/pipelines.svg'
import repos from '@/assets/ado/hubs/repos.svg'

/**
 * Ícone colorido de cada serviço na navegação, pelo id do hub. São os ícones dos serviços da
 * Microsoft (ver assets/ado/NOTICE.md): para distribuir sem eles, esvazie este mapa e o hub
 * passa a usar o ícone declarado no próprio FeatureModule.
 */
export const HUB_ICONS: Record<string, string> = { boards, repos, pipelines, artifacts }

/** Ícone de cada página dentro de um hub, pelos nomes que o portal usa. Chave: "<id do hub>/<path>". */
export const NAV_ICONS: Record<string, AdoIconName> = {
  'boards/workitems': 'WorkItem',
  'boards/board': 'BacklogBoard',
  'boards/backlogs': 'BacklogList',
  'boards/sprints': 'Sprint',
  'boards/queries': 'QueryList',
  'boards/plans': 'PlanView',
  'boards/analytics': 'AnalyticsView',
  'repos/files': 'FileCode',
  'repos/commits': 'FullHistory',
  'repos/pushes': 'Upload',
  'repos/branches': 'OpenSource',
  'repos/tags': 'Tag',
  'repos/pullrequests': 'BranchPullRequest',
  'pipelines/list': 'BuildQueue',
  'pipelines/environments': 'ServerEnviroment',
  'pipelines/releases': 'Rocket',
  'pipelines/library': 'Library',
  'pipelines/taskgroups': 'RowsGroup',
  'pipelines/deploymentgroups': 'ServerProcesses'
}
