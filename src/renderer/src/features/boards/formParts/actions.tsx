// Diálogos do menu "…": mudar tipo, mover de projeto, criar cópia, templates; e o hook de Seguir.
import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ado, adoList, openExternal, seg, webUrl } from '@/lib/api'
import { useProjects } from '@/lib/context'
import { Button, Field, Loading, Modal, Select, Input } from '@/components/ui'
import { patchWorkItem, useClassification, useCurrentTeam, useWorkItemTypes, type Fields, type WorkItem } from '../lib'
import { errMsg, type FieldDef } from './meta'
import { TreePicker } from './pickers'

const Footer = ({ onClose, label, onOk, disabled, loading }: { onClose: () => void; label: string; onOk: () => void; disabled?: boolean; loading?: boolean }) => (
  <>
    <Button variant="ghost" onClick={onClose}>
      Cancelar
    </Button>
    <Button variant="primary" disabled={disabled} loading={loading} onClick={onOk}>
      {label}
    </Button>
  </>
)

export function ChangeTypeDialog({ org, project, wi, onClose, onChanged }: { org: string; project: string; wi: WorkItem; onClose: () => void; onChanged: () => void }) {
  const types = useWorkItemTypes(org, project)
  const cur = wi.fields['System.WorkItemType'] as string
  const [type, setType] = useState('')
  const [reason, setReason] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const t = type || types.data?.find((x) => x.name !== cur)?.name || ''
  const run = useMutation({
    mutationFn: () =>
      patchWorkItem(org, project, wi.id, [
        { op: 'test', path: '/rev', value: wi.rev },
        { op: 'add', path: '/fields/System.WorkItemType', value: t },
        ...(reason.trim() ? [{ op: 'add', path: '/fields/System.History', value: reason.trim() }] : [])
      ]),
    onSuccess: () => (onChanged(), onClose()),
    onError: (e) => setErr(errMsg(e))
  })
  return (
    <Modal open onClose={onClose} title="Mudar tipo" footer={<Footer onClose={onClose} label="Mudar tipo" onOk={() => run.mutate()} disabled={!t || t === cur} loading={run.isPending} />}>
      <div className="flex flex-col gap-3">
        <Field label="Novo tipo">
          <Select value={t} onChange={(e) => setType(e.target.value)} className="w-full">
            {(types.data ?? []).filter((x) => x.name !== cur).map((x) => (
              <option key={x.name} value={x.name}>
                {x.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Motivo da mudança (opcional)">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <p className="text-[12px] text-muted">Campos que o novo tipo não tem ficam fora do item. Se o estado atual não existir no novo tipo, a API recusa e o erro aparece aqui.</p>
        {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      </div>
    </Modal>
  )
}

export function MoveProjectDialog({ org, project, wi, onClose, onChanged, onMoved }: { org: string; project: string; wi: WorkItem; onClose: () => void; onChanged: () => void; onMoved?: () => void }) {
  const projects = useProjects(org)
  const [target, setTarget] = useState('')
  const [area, setArea] = useState('')
  const [iter, setIter] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const t = target || projects.data?.find((p) => p.name !== project)?.name || ''
  const areas = useClassification(org, t, 'Areas')
  const iters = useClassification(org, t, 'Iterations')
  const run = useMutation({
    mutationFn: () =>
      patchWorkItem(org, project, wi.id, [
        { op: 'test', path: '/rev', value: wi.rev },
        { op: 'add', path: '/fields/System.TeamProject', value: t },
        { op: 'add', path: '/fields/System.AreaPath', value: area || t },
        { op: 'add', path: '/fields/System.IterationPath', value: iter || t }
      ]),
    onSuccess: () => (onChanged(), onClose(), onMoved?.()),
    onError: (e) => setErr(errMsg(e))
  })
  return (
    <Modal open onClose={onClose} title="Mover para outro projeto" footer={<Footer onClose={onClose} label="Mover" onOk={() => run.mutate()} disabled={!t || t === project} loading={run.isPending} />}>
      <div className="flex flex-col gap-3">
        <Field label="Projeto de destino">
          <Select value={t} onChange={(e) => (setTarget(e.target.value), setArea(''), setIter(''))} className="w-full">
            {(projects.data ?? []).filter((p) => p.name !== project).map((p) => (
              <option key={p.id} value={p.name}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Área no destino">
          <TreePicker label="Área" nodes={areas.data} value={area || t} onChange={setArea} />
        </Field>
        <Field label="Iteração no destino">
          <TreePicker label="Iteração" nodes={iters.data} value={iter || t} onChange={setIter} />
        </Field>
        {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      </div>
    </Modal>
  )
}

const NO_COPY = new Set(['System.Id', 'System.Rev', 'System.State', 'System.Reason', 'System.CreatedDate', 'System.CreatedBy', 'System.ChangedDate', 'System.ChangedBy', 'System.AuthorizedDate', 'System.AuthorizedAs', 'System.RevisedDate', 'System.Watermark', 'System.TeamProject', 'System.CommentCount', 'System.WorkItemType', 'System.PersonId', 'System.BoardColumn', 'System.BoardColumnDone', 'System.BoardLane', 'System.Parent', 'System.History', 'Microsoft.VSTS.Common.StateChangeDate', 'Microsoft.VSTS.Common.ActivatedDate', 'Microsoft.VSTS.Common.ActivatedBy', 'Microsoft.VSTS.Common.ClosedDate', 'Microsoft.VSTS.Common.ClosedBy', 'Microsoft.VSTS.Common.ResolvedDate', 'Microsoft.VSTS.Common.ResolvedBy'])

export function CopyDialog({ org, project, wi, defs, onClose, onChanged, onOpen }: { org: string; project: string; wi: WorkItem; defs?: Record<string, FieldDef>; onClose: () => void; onChanged: () => void; onOpen?: (id: number) => void }) {
  const [title, setTitle] = useState('Cópia de ' + String(wi.fields['System.Title'] ?? ''))
  const [link, setLink] = useState(true)
  const [files, setFiles] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const type = wi.fields['System.WorkItemType'] as string
  const run = useMutation({
    mutationFn: async () => {
      const ops: unknown[] = []
      for (const [k, v] of Object.entries(wi.fields)) {
        if (NO_COPY.has(k) || v === null || v === undefined || v === '' || defs?.[k]?.readOnly) continue
        ops.push({ op: 'add', path: '/fields/' + k, value: k === 'System.Title' ? title.trim() : k === 'System.AssignedTo' ? ((v as { uniqueName?: string }).uniqueName ?? v) : v })
      }
      if (link) ops.push({ op: 'add', path: '/relations/-', value: { rel: 'System.LinkTypes.Related', url: wi.url, attributes: { comment: 'Cópia de #' + wi.id } } })
      if (files) for (const r of wi.relations ?? []) if (r.rel === 'AttachedFile') ops.push({ op: 'add', path: '/relations/-', value: { rel: 'AttachedFile', url: r.url, attributes: { name: r.attributes?.name, comment: '' } } })
      return ado<WorkItem>({ org, path: seg(project) + '/_apis/wit/workitems/$' + seg(type), method: 'POST', contentType: 'application/json-patch+json', body: ops })
    },
    onSuccess: (made) => (onChanged(), onClose(), onOpen?.(made.id)),
    onError: (e) => setErr(errMsg(e))
  })
  return (
    <Modal open onClose={onClose} title="Criar cópia" footer={<Footer onClose={onClose} label="Criar cópia" onOk={() => run.mutate()} disabled={!title.trim()} loading={run.isPending} />}>
      <div className="flex flex-col gap-3">
        <Field label="Título da cópia">
          <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={link} onChange={(e) => setLink(e.target.checked)} /> Vincular ao item original (Relacionado)
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={files} onChange={(e) => setFiles(e.target.checked)} /> Incluir anexos
        </label>
        {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      </div>
    </Modal>
  )
}

interface Template {
  id: string
  name: string
  description?: string
  workItemTypeName?: string
}

/** Templates do time para o tipo; aplicar preenche os campos do rascunho (salvar continua manual). */
export function TemplatesDialog({ org, project, type, onClose, onApply }: { org: string; project: string; type: string; onClose: () => void; onApply: (fields: Fields) => void }) {
  const { teamName } = useCurrentTeam(org, project)
  const list = useQuery({
    queryKey: [org, project, 'wi-templates', teamName, type],
    enabled: !!teamName,
    queryFn: () => adoList<Template>({ org, path: seg(project) + '/' + seg(teamName) + '/_apis/wit/templates', query: { workitemtypename: type } })
  })
  const [err, setErr] = useState<string | null>(null)
  const apply = useMutation({
    mutationFn: async (id: string) => (await ado<{ fields?: Fields }>({ org, path: seg(project) + '/' + seg(teamName) + '/_apis/wit/templates/' + id })).fields ?? {},
    onSuccess: (f) => {
      const { ['System.State']: _s, ['System.WorkItemType']: _t, ...rest } = f
      onApply(rest)
      onClose()
    },
    onError: (e) => setErr(errMsg(e))
  })
  return (
    <Modal
      open
      onClose={onClose}
      title="Templates"
      footer={
        <>
          <Button variant="ghost" onClick={() => openExternal(webUrl(org, seg(project) + '/_settings/work-team?_a=templates&type=' + encodeURIComponent(type)))}>
            Gerenciar no portal
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Fechar
          </Button>
        </>
      }
    >
      {list.isLoading || !teamName ? (
        <Loading />
      ) : list.isError ? (
        <div className="text-[12px] text-fail-ink">{errMsg(list.error)}</div>
      ) : (list.data ?? []).length === 0 ? (
        <div className="text-muted">Nenhum template para {type}. Capturar templates só é possível no portal.</div>
      ) : (
        <ul className="flex flex-col divide-y divide-border border-y border-border">
          {(list.data ?? []).map((t) => (
            <li key={t.id} className="flex items-center gap-2 py-2">
              <div className="min-w-0 flex-1">
                <div className="font-medium">{t.name}</div>
                {t.description && <div className="truncate text-[12px] text-muted">{t.description}</div>}
              </div>
              <Button size="sm" loading={apply.isPending && apply.variables === t.id} onClick={() => apply.mutate(t.id)}>
                Aplicar
              </Button>
            </li>
          ))}
        </ul>
      )}
      {err && <div className="mt-2 text-[12px] text-fail-ink">{err}</div>}
    </Modal>
  )
}

// ---------------------------------------------------------------- Seguir

interface Subscription {
  id: string
  filter?: { artifactId?: string; artifactType?: string }
}

export function useFollow(org: string, project: string, wi: WorkItem, meId?: string) {
  const key = [org, project, 'wi-follow', wi.id, meId]
  const q = useQuery({
    queryKey: key,
    enabled: !!meId,
    staleTime: 30_000,
    queryFn: async () => {
      const subs = await adoList<Subscription>({ org, path: '_apis/notification/subscriptions', query: { targetId: meId, queryFlags: 'alwaysReturnBasicInformation' } })
      return subs.find((s) => String(s.filter?.artifactId) === String(wi.id) && /workitem/i.test(s.filter?.artifactType ?? '')) ?? null
    }
  })
  return q
}
export async function followItem(org: string, project: string, wi: WorkItem, meId: string, projectId: string | undefined) {
  await ado({
    org,
    path: '_apis/notification/subscriptions',
    method: 'POST',
    body: {
      description: 'Seguindo #' + wi.id,
      scope: projectId ? { id: projectId } : undefined,
      subscriber: { id: meId },
      channel: { type: 'User' },
      filter: { type: 'Artifact', eventType: 'ms.vss-work.workitem-changed-event', artifactId: String(wi.id), artifactType: 'WorkItem' }
    }
  })
}
export const unfollowItem = (org: string, subId: string) => ado({ org, path: '_apis/notification/subscriptions/' + subId, method: 'DELETE' })
