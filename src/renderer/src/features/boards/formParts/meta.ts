// Metadados do tipo de work item: layout do processo, campos, regras e transições.
import { useQuery } from '@tanstack/react-query'
import { ado, adoList, seg, AdoError } from '@/lib/api'
import { isConflict } from '../lib'

export interface LayoutControl {
  id: string
  label?: string
  controlType?: string
  readOnly?: boolean
  visible?: boolean
  isContribution?: boolean
  contribution?: { contributionId?: string }
  height?: number
  watermark?: string
}
export interface LayoutGroup {
  id: string
  label: string
  visible?: boolean
  isContribution?: boolean
  contribution?: { contributionId?: string }
  controls: LayoutControl[]
}
export interface LayoutSection {
  id: string
  groups: LayoutGroup[]
}
export interface LayoutPage {
  id: string
  label: string
  visible?: boolean
  pageType?: string
  order?: number
  sections: LayoutSection[]
}
export interface ProcessLayout {
  pages: LayoutPage[]
}

export interface FieldDef {
  referenceName: string
  name: string
  type: string
  readOnly?: boolean
  isIdentity?: boolean
  isPicklist?: boolean
}
export interface TypeField {
  referenceName: string
  name: string
  alwaysRequired?: boolean
  helpText?: string
  allowedValues?: string[]
  defaultValue?: unknown
}
export interface TypeMeta {
  name: string
  referenceName: string
  transitions: Record<string, { to: string }[]>
  fields: TypeField[]
}

/** Identificador do processo do projeto (System.ProcessTemplateType). */
export function useProcessId(org: string, project: string) {
  return useQuery({
    queryKey: [org, project, 'wi-process-id'],
    enabled: !!org && !!project,
    staleTime: Infinity,
    queryFn: async () => {
      const r = await ado<{ value?: { name: string; value: string }[] }>({
        org,
        path: `_apis/projects/${seg(project)}/properties`,
        query: { keys: 'System.ProcessTemplateType' },
        apiVersion: '7.1-preview.1'
      })
      return r.value?.find((p) => p.name === 'System.ProcessTemplateType')?.value ?? null
    }
  })
}

export function useTypeMeta(org: string, project: string, type: string) {
  return useQuery({
    queryKey: [org, project, 'wi-type-meta', type],
    enabled: !!org && !!project && !!type,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<TypeMeta> => {
      const base = `${seg(project)}/_apis/wit/workitemtypes/${seg(type)}`
      const [t, fields] = await Promise.all([
        ado<{ name: string; referenceName: string; transitions?: Record<string, { to: string }[]> }>({ org, path: base, query: { $expand: 'transitions' } }),
        adoList<TypeField>({ org, path: `${base}/fields`, query: { $expand: 'allowedValues' } }).catch(() => [] as TypeField[])
      ])
      return { name: t.name, referenceName: t.referenceName, transitions: t.transitions ?? {}, fields }
    }
  })
}

/** Layout (páginas, seções, grupos e controles) do tipo no processo do projeto. */
export function useProcessLayout(org: string, project: string, type: string) {
  const pid = useProcessId(org, project)
  const meta = useTypeMeta(org, project, type)
  const processId = pid.data
  const ref = meta.data?.referenceName
  return useQuery({
    queryKey: [org, project, 'wi-layout', processId, ref],
    enabled: !!processId && !!ref,
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: () =>
      ado<ProcessLayout>({
        org,
        path: `_apis/work/processes/${processId}/workItemTypes/${seg(ref!)}/layout`,
        apiVersion: '7.1-preview.1'
      })
  })
}

/** Definição de todos os campos do projeto (tipo, somente leitura, identidade). */
export function useFieldDefs(org: string, project: string) {
  return useQuery({
    queryKey: [org, project, 'wi-field-defs', 'by-ref'],
    enabled: !!org && !!project,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const list = await adoList<FieldDef>({ org, path: `${seg(project)}/_apis/wit/fields`, query: { $expand: 'none' } })
      return Object.fromEntries(list.map((f) => [f.referenceName, f])) as Record<string, FieldDef>
    }
  })
}

/** Campos controlados pelo cabeçalho: não entram de novo no layout. */
export const HEADER_FIELDS = new Set([
  'System.Title',
  'System.State',
  'System.Reason',
  'System.AreaPath',
  'System.IterationPath',
  'System.AssignedTo',
  'System.Tags',
  'System.CommentCount',
  'System.History'
])

export const errMsg = (e: unknown) => {
  const m = e instanceof Error ? e.message : String(e)
  return isConflict(e) || /TF401028|revis/i.test(m) ? 'Este item foi alterado por outra pessoa. Atualize antes de salvar.' : m
}
export const isRevisionConflict = (e: unknown) => isConflict(e) || (e instanceof AdoError && /TF401028|revision/i.test(e.message))

/** Tenta ligar a mensagem de erro da API a um campo (pela referência ou pelo nome entre aspas/após "field"). */
export function fieldFromError(message: string, defs: Record<string, FieldDef> | undefined, fields: TypeField[]): string | null {
  const low = message.toLowerCase()
  for (const f of fields) if (low.includes(f.referenceName.toLowerCase())) return f.referenceName
  for (const f of fields) if (low.includes('field ' + f.name.toLowerCase()) || low.includes("'" + f.name.toLowerCase() + "'")) return f.referenceName
  for (const f of Object.values(defs ?? {})) if (low.includes(f.referenceName.toLowerCase())) return f.referenceName
  return null
}

export const htmlToText = (html: string) => {
  const d = document.createElement('div')
  d.innerHTML = html.replace(/<\/(p|div|li|h\d)>/gi, '$&\n').replace(/<br\s*\/?>/gi, '\n')
  return (d.textContent ?? '').replace(/\u00a0/g, ' ')
}

export const plainTypes = new Set(['string', 'plainText', 'picklistString', 'history'])
