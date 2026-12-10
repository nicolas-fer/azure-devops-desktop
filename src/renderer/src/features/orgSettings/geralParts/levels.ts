export const LEVELS: { value: string; label: string }[] = [
  { value: 'express', label: 'Básico' },
  { value: 'advanced', label: 'Básico + Planos de teste' },
  { value: 'stakeholder', label: 'Partes interessadas' },
  { value: 'msdn', label: 'Assinante Visual Studio' },
  { value: 'none', label: 'Sem licença' }
]

export const levelLabel = (value?: string) => LEVELS.find((level) => level.value === value)?.label ?? value ?? '—'

export const PROJECT_GROUPS: { value: string; label: string }[] = [
  { value: 'projectReader', label: 'Leitores' },
  { value: 'projectContributor', label: 'Colaboradores' },
  { value: 'projectAdministrator', label: 'Administradores do projeto' }
]

export const projectGroupLabel = (value?: string) => PROJECT_GROUPS.find((group) => group.value === value)?.label ?? value ?? '—'
