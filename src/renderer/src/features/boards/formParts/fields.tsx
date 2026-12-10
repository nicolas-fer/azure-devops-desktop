// Controles de campo e renderização do layout do processo (páginas, seções, grupos, controles).
import { useState, type ReactNode } from 'react'
import { AdoIcon } from '@/components/AdoIcon'
import { openExternal, webUrl } from '@/lib/api'
import { Button, Input, Select, Textarea, Field, cx } from '@/components/ui'
import { asIdentity, webItemUrl, type Fields, type NodeOption, type WorkItem } from '../lib'
import { HEADER_FIELDS, type FieldDef, type LayoutControl, type LayoutGroup, type LayoutPage, type TypeField } from './meta'
import { PeoplePicker } from './people'
import { TreePicker } from './pickers'
import { RichEditor } from './rich'
import { Discussion } from './discussion'
import { DevelopmentGroup } from './development'
import { RelatedWorkGroup } from './related'
import { Attachments } from './tabs'

export interface FormCtx {
  org: string
  project: string
  wi: WorkItem
  type: string
  val: (k: string) => unknown
  set: (k: string, v: unknown) => void
  defs: Record<string, FieldDef> | undefined
  typeFields: TypeField[]
  errors: Record<string, string>
  areas?: NodeOption[]
  iters?: NodeOption[]
  me?: { id: string; displayName: string; uniqueName: string } | null
  onOpen?: (id: number) => void
  onChanged: () => void
  readOnlyAll?: boolean
}

const toDateInput = (v: unknown) => {
  if (!v) return ''
  const d = new Date(String(v))
  return isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10)
}

/** Um campo com o controle certo para o tipo (texto, HTML, número, data, lista, identidade, booleano, árvore). */
export function FieldControl({ ctx, refName, label, readOnly, wide }: { ctx: FormCtx; refName: string; label?: string; readOnly?: boolean; wide?: boolean }) {
  const def = ctx.defs?.[refName]
  const tf = ctx.typeFields.find((t) => t.referenceName === refName)
  const name = label || tf?.name || def?.name || refName.split('.').pop() || refName
  const v = ctx.val(refName)
  const ro = !!(readOnly || def?.readOnly || ctx.readOnlyAll)
  const required = !!tf?.alwaysRequired
  const error = ctx.errors[refName]
  const invalid = !!error
  const type = def?.type ?? 'string'
  const allowed = tf?.allowedValues?.filter((x) => x !== '' && x !== null)
  const set = (x: unknown) => ctx.set(refName, x)
  const title = (required ? name + ' *' : name)

  let control: ReactNode
  if (type === 'html')
    control = <RichEditor label={name} value={String(v ?? '')} onChange={set} org={ctx.org} project={ctx.project} readOnly={ro} invalid={invalid} minHeight={wide ? 120 : 80} />
  else if (refName === 'System.AreaPath' || refName === 'System.IterationPath' || type === 'treePath')
    control = <TreePicker label={name} nodes={refName === 'System.IterationPath' ? ctx.iters : ctx.areas} value={String(v ?? '')} onChange={set} readOnly={ro} invalid={invalid} />
  else if (def?.isIdentity || type === 'identity')
    control = <PeoplePicker org={ctx.org} value={asIdentity(v)} onPick={(x) => set(x)} readOnly={ro} me={ctx.me} />
  else if (type === 'boolean')
    control = (
      <label className="flex h-7 items-center gap-2">
        <input type="checkbox" checked={v === true || String(v).toLowerCase() === 'true'} disabled={ro} onChange={(e) => set(e.target.checked)} />
        <span className="text-sm">{name}</span>
      </label>
    )
  else if (allowed && allowed.length > 0)
    control = (
      <Select value={String(v ?? '')} disabled={ro} aria-invalid={invalid} onChange={(e) => set(type === 'integer' || type === 'double' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value)} className="w-full">
        <option value="">—</option>
        {v !== undefined && v !== null && v !== '' && !allowed.includes(String(v)) && <option value={String(v)}>{String(v)}</option>}
        {allowed.map((a) => (
          <option key={a} value={a}>
            {a}
          </option>
        ))}
      </Select>
    )
  else if (type === 'integer' || type === 'double')
    control = <Input type="number" step={type === 'integer' ? '1' : '0.5'} disabled={ro} aria-invalid={invalid} value={v === null || v === undefined ? '' : String(v)} onChange={(e) => set(e.target.value === '' ? null : Number(e.target.value))} />
  else if (type === 'dateTime')
    control = <Input type="date" disabled={ro} aria-invalid={invalid} value={toDateInput(v)} onChange={(e) => set(e.target.value ? e.target.value + 'T00:00:00Z' : null)} />
  else if (type === 'plainText' || type === 'history')
    control = <Textarea disabled={ro} aria-invalid={invalid} value={String(v ?? '')} onChange={(e) => set(e.target.value)} />
  else control = <Input disabled={ro} aria-invalid={invalid} value={v === null || v === undefined ? '' : typeof v === 'object' ? ((v as { displayName?: string }).displayName ?? '') : String(v)} onChange={(e) => set(e.target.value)} />

  if (type === 'boolean')
    return (
      <div className="flex min-w-0 flex-col gap-1">
        {control}
        {error && <span className="text-[12px] text-fail-ink">{error}</span>}
      </div>
    )
  return (
    <div className={cx('flex min-w-0 flex-col gap-1', wide && 'col-span-full')}>
      <span className="text-sm font-semibold">{title}</span>
      {control}
      {tf?.helpText && !error && <span className="text-[12px] text-muted">{tf.helpText}</span>}
      {error && (
        <span role="alert" className="text-[12px] text-fail-ink">
          {error}
        </span>
      )}
    </div>
  )
}

const hasContrib = (x: { contribution?: { contributionId?: string } } | undefined, re: RegExp) => re.test(x?.contribution?.contributionId ?? '')
const isDevGroup = (g: LayoutGroup) => /development|desenvolvimento/i.test(g.label) || g.controls.some((c) => hasContrib(c, /development/i)) || hasContrib(g, /development/i)
const isRelatedGroup = (g: LayoutGroup) => /related work|trabalho relacionado/i.test(g.label) || g.controls.some((c) => c.controlType === 'LinksControl' || hasContrib(c, /links?-control|related/i))
const isDiscussionGroup = (g: LayoutGroup) => g.controls.some((c) => c.controlType === 'WorkItemLogControl') || /^(discussion|discussão)$/i.test(g.label)
const isAttachGroup = (g: LayoutGroup) => g.controls.some((c) => c.controlType === 'AttachmentsControl')
const isHtmlOnly = (g: LayoutGroup) => g.controls.length === 1 && g.controls[0]!.controlType === 'HtmlFieldControl'

const GROUP_PT: Record<string, string> = {
  Description: 'Descrição',
  Discussion: 'Discussão',
  Planning: 'Planejamento',
  Development: 'Desenvolvimento',
  'Related Work': 'Trabalho relacionado',
  Deployment: 'Implantação',
  Classification: 'Classificação',
  Status: 'Status',
  Details: 'Detalhes',
  Attachments: 'Anexos',
  History: 'Histórico',
  Links: 'Links',
  'Repro Steps': 'Passos para reproduzir',
  'System Info': 'Informações do sistema',
  'Acceptance Criteria': 'Critérios de aceite',
  Build: 'Build',
  Effort: 'Esforço'
}
export const ptGroup = (s: string) => GROUP_PT[s] ?? s

function GroupBox({ title, children, defaultOpen = true }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <section className="rounded-md bg-surface shadow-sm">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-1 border-b border-border px-3 py-1.5 text-left">
        {open ? <AdoIcon name="ChevronDown" className="size-3.5" /> : <AdoIcon name="ChevronRight" className="size-3.5" />}
        <span className="text-base font-semibold">{title}</span>
      </button>
      {open && <div className="p-3">{children}</div>}
    </section>
  )
}

function Group({ ctx, g }: { ctx: FormCtx; g: LayoutGroup }) {
  if (g.visible === false) return null
  const title = ptGroup(g.label)
  if (isDevGroup(g)) return <GroupBox title={title}><DevelopmentGroup org={ctx.org} project={ctx.project} wi={ctx.wi} onChanged={ctx.onChanged} /></GroupBox>
  if (isRelatedGroup(g)) return <GroupBox title={title}><RelatedWorkGroup org={ctx.org} project={ctx.project} wi={ctx.wi} onOpen={ctx.onOpen} onChanged={ctx.onChanged} /></GroupBox>
  if (isDiscussionGroup(g)) return <GroupBox title={title}><div id="wi-discussion"><Discussion org={ctx.org} project={ctx.project} id={ctx.wi.id} /></div></GroupBox>
  if (isAttachGroup(g)) return <GroupBox title={title}><Attachments org={ctx.org} project={ctx.project} wi={ctx.wi} onChanged={ctx.onChanged} /></GroupBox>

  const fieldControls = g.controls.filter((c: LayoutControl) => c.visible !== false && !c.isContribution && c.id && !HEADER_FIELDS.has(c.id) && !['WebpageControl', 'LinksControl', 'WorkItemLogControl', 'AttachmentsControl'].includes(c.controlType ?? ''))
  const portal = g.controls.some((c) => c.isContribution && !hasContrib(c, /development|links?-control|related/i)) || (g.isContribution && fieldControls.length === 0)
  const web = g.controls.find((c) => c.controlType === 'WebpageControl')
  if (fieldControls.length === 0 && !portal && !web) return null
  const single = isHtmlOnly(g)
  return (
    <GroupBox title={title}>
      {fieldControls.length > 0 && (
        <div className={single ? '' : 'grid grid-cols-1 gap-3 sm:grid-cols-2'}>
          {fieldControls.map((c) => (
            <FieldControl key={c.id} ctx={ctx} refName={c.id} label={c.label} readOnly={c.readOnly} wide={c.controlType === 'HtmlFieldControl' || single} />
          ))}
        </div>
      )}
      {web && (
        <Button size="sm" onClick={() => openExternal(webItemUrl(ctx.org, ctx.project, ctx.wi.id))}>
          Abrir no portal
        </Button>
      )}
      {portal && (
        <div className="mt-2 flex items-center gap-2 text-[12px] text-muted">
          <span>Este grupo usa uma extensão que só existe no portal.</span>
          <Button size="sm" onClick={() => openExternal(webUrl(ctx.org, encodeURIComponent(ctx.project) + '/_workitems/edit/' + ctx.wi.id))}>
            Abrir no portal
          </Button>
        </div>
      )}
    </GroupBox>
  )
}

/** Página do layout: seções lado a lado (Section1..3), cada uma com seus grupos. */
export function LayoutPageView({ ctx, page }: { ctx: FormCtx; page: LayoutPage }) {
  const sections = page.sections.filter((s) => s.groups.some((g) => g.visible !== false))
  if (sections.length === 0) return <div className="text-muted">Esta página não tem grupos visíveis.</div>
  const cols = Math.min(sections.length, 3)
  return (
    <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(' + cols + ', minmax(0, 1fr))' }}>
      {sections.map((s) => (
        <div key={s.id} className="flex min-w-0 flex-col gap-3">
          {s.groups.map((g) => (
            <Group key={g.id} ctx={ctx} g={g} />
          ))}
        </div>
      ))}
    </div>
  )
}

/** Quando a API do layout não responde: monta a partir dos campos do próprio tipo (sem lista fixa). */
export function FallbackDetails({ ctx }: { ctx: FormCtx }) {
  const names = ctx.typeFields.map((t) => t.referenceName).filter((n) => !HEADER_FIELDS.has(n) && !/^System\.(Id|Rev|CreatedDate|CreatedBy|ChangedDate|ChangedBy|AuthorizedDate|AuthorizedAs|RevisedDate|Watermark|WorkItemType|TeamProject|PersonId|BoardColumn|BoardColumnDone|BoardLane|NodeName|AreaId|IterationId|AreaLevel\d|IterationLevel\d|Parent|AttachedFileCount|ExternalLinkCount|HyperLinkCount|RelatedLinkCount|RemoteLinkCount|CommentCount|StateChangeDate|ActivatedDate|ClosedDate|ResolvedDate)$/.test(n) && ctx.defs?.[n])
  const html = names.filter((n) => ctx.defs?.[n]?.type === 'html')
  const rest = names.filter((n) => ctx.defs?.[n]?.type !== 'html')
  return (
    <div className="flex flex-col gap-3">
      {html.map((n) => (
        <FieldControl key={n} ctx={ctx} refName={n} wide />
      ))}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {rest.map((n) => (
          <FieldControl key={n} ctx={ctx} refName={n} />
        ))}
      </div>
      <GroupBox title="Discussão">
        <div id="wi-discussion">
          <Discussion org={ctx.org} project={ctx.project} id={ctx.wi.id} />
        </div>
      </GroupBox>
      <GroupBox title="Desenvolvimento">
        <DevelopmentGroup org={ctx.org} project={ctx.project} wi={ctx.wi} onChanged={ctx.onChanged} />
      </GroupBox>
      <GroupBox title="Trabalho relacionado">
        <RelatedWorkGroup org={ctx.org} project={ctx.project} wi={ctx.wi} onOpen={ctx.onOpen} onChanged={ctx.onChanged} />
      </GroupBox>
    </div>
  )
}

export type { Fields }
export { Field }
