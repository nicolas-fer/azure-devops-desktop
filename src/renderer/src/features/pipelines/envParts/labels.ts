// Rótulos e helpers puros de Environments (zonas das implantações).
import type { Zone } from '@/components/ui'
import { envRecordZone } from '../lib'
import type { EnvDeploymentRecord } from '../types'

export const ENV_LABEL: Record<Zone, string> = {
  done: 'Concluída',
  fail: 'Com falha',
  progress: 'Em andamento',
  review: 'Aguardando aprovação',
  new: 'Sem implantação',
  idle: 'Cancelada'
}
export const ZONE_ORDER: Zone[] = ['done', 'progress', 'fail', 'new', 'idle']

/** Zona de um registro de implantação; sem registro, "novo" (nunca implantado). */
export const recZone = (r?: EnvDeploymentRecord | null): Zone => envRecordZone(r) ?? 'new'

export type ResourceType = 'environment' | 'variablegroup' | 'securefile'

/** Página do portal para abrir quando a ação não tem API pública. */
export const portalEnvUrl = (org: string, project: string, envId: number, view = 'resources') =>
  `https://dev.azure.com/${org}/${encodeURIComponent(project)}/_environments/${envId}?view=${view}`
