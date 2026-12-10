// Ícone do Azure DevOps por grupo de protocolo (usado na tabela, no detalhe e na lixeira).
import type { AdoIconName } from '@/components/AdoIcon'
import type { ProtocolGroup } from './api'

export const PROTOCOL_ICON: Record<ProtocolGroup, AdoIconName> = {
  nuget: 'Box',
  npm: 'Hexagon',
  maven: 'Coffee',
  pypi: 'FileCode',
  upack: 'Archive',
  cargo: 'Boxes',
  other: 'Package'
}
