export interface WorkProcess {
  typeId: string
  name: string
  description?: string
  referenceName?: string
  parentProcessTypeId?: string
  isEnabled: boolean
  isDefault: boolean
  customizationType?: string
}

export const NO_PARENT = '00000000-0000-0000-0000-000000000000'

export const isSystem = (p?: { customizationType?: string }) => p?.customizationType === 'system'

export const customLabel = (t?: string) =>
  t === 'system' ? 'Sistema' : t === 'inherited' ? 'Herdado' : t === 'custom' ? 'Personalizado' : t ?? '—'

export interface WorkItemType {
  referenceName: string
  name: string
  description?: string
  color?: string
  icon?: string
  isDisabled?: boolean
  customization?: string
  inherits?: string
}

export interface ProcessBehavior {
  referenceName: string
  name: string
  description?: string
  color?: string
  rank?: number
  customization?: string
}

export interface WitState {
  id?: string
  name: string
  color?: string
  stateCategory: string
  order?: number
  hidden?: boolean
  customizationType?: string
}

export interface WitRule {
  id?: string
  name?: string
  conditions?: { conditionType?: string; field?: string; value?: string }[]
  actions?: { actionType?: string; targetField?: string; value?: string }[]
  customizationType?: string
  isDisabled?: boolean
}

export interface LayoutControl {
  id: string
  label?: string
  controlType?: string
  visible?: boolean
  readOnly?: boolean
  order?: number
  watermark?: string
}

export interface LayoutGroup {
  id: string
  label?: string
  visible?: boolean
  order?: number
  controls?: LayoutControl[]
}

export interface LayoutSection {
  id: string
  groups?: LayoutGroup[]
}

export interface LayoutPage {
  id: string
  label?: string
  order?: number
  visible?: boolean
  pageType?: string
  locked?: boolean
  sections?: LayoutSection[]
}

export interface WitLayout {
  pages?: LayoutPage[]
}

export interface ProcessProject {
  id: string
  name: string
  description?: string
  url?: string
}

export const STATE_CATEGORIES = [
  { value: 'Proposed', label: 'Proposto' },
  { value: 'InProgress', label: 'Em andamento' },
  { value: 'Resolved', label: 'Resolvido' },
  { value: 'Completed', label: 'Concluído' },
  { value: 'Removed', label: 'Removido' }
]

export const FIELD_TYPES = ['string', 'integer', 'double', 'dateTime', 'boolean', 'html', 'plainText', 'identity']

export const WIT_ICONS = ['icon_clipboard', 'icon_bug', 'icon_book', 'icon_flame', 'icon_crown', 'icon_trophy', 'icon_star', 'icon_traffic_cone']

export const WIT_COLORS = ['009CCC', 'CC293D', 'E87025', 'F2CB1D', '60AF49', '7F1725', '8661C5', 'B4009E']
