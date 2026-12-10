// Grupo Related Work: adicionar link (item existente ou novo), itens agrupados por tipo de link.
import { useMemo, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { workItemZone } from '@/lib/zones'
import { ado, openExternal, seg } from '@/lib/api'
import { Button, Empty, Field, IconButton, Input, Loading, Modal, Select, StateLabel } from '@/components/ui'
import { patchWorkItem, typeIcon, useWorkItemTypes, type WorkItem } from '../lib'
import { errMsg } from './meta'
import { isWorkItemLink, relLabel, useLinkedItems, useRelationTypes, wiIdFromUrl, ptRel } from './links'
import { useWorkItemSearch } from './people'
import { DropMenu } from './Menu'

function LinkTypeSelect({ org, value, onChange }: { org: string; value: string; onChange: (v: string) => void }) {
  const types = useRelationTypes(org)
  const list = (types.data ?? []).filter((t) => t.attributes?.usage === 'workItemLink' && t.attributes?.enabled !== false)
  const v = value || list.find((t) => t.referenceName === 'System.LinkTypes.Related')?.referenceName || list[0]?.referenceName || ''
  return (
    <Select value={v} onChange={(e) => onChange(e.target.value)} className="w-full">
      {list.map((t) => (
        <option key={t.referenceName} value={t.referenceName}>
          {ptRel(t.name)}
        </option>
      ))}
    </Select>
  )
}

const defaultRel = 'System.LinkTypes.Related'

export function AddExistingLinkDialog({ org, project, wi, onClose, onChanged }: { org: string; project: string; wi: WorkItem; onClose: () => void; onChanged: () => void }) {
  const [rel, setRel] = useState(defaultRel)
  const [text, setText] = useState('')
  const [picked, setPicked] = useState<number | null>(null)
  const [comment, setComment] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const found = useWorkItemSearch(org, project, text)
  const add = useMutation({
    mutationFn: () =>
      patchWorkItem(org, project, wi.id, [
        { op: 'test', path: '/rev', value: wi.rev },
        { op: 'add', path: '/relations/-', value: { rel, url: 'https://dev.azure.com/' + org + '/_apis/wit/workItems/' + picked, attributes: { comment } } }
      ]),
    onSuccess: () => {
      onChanged()
      onClose()
    },
    onError: (e) => setErr(errMsg(e))
  })
  return (
    <Modal
      open
      onClose={onClose}
      title="Adicionar link a item existente"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" disabled={!picked} loading={add.isPending} onClick={() => add.mutate()}>
            Adicionar link
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Tipo de link">
          <LinkTypeSelect org={org} value={rel} onChange={setRel} />
        </Field>
        <Field label="Work item (ID ou título)">
          <Input autoFocus value={text} placeholder="ex.: 4821 ou parte do título" onChange={(e) => (setText(e.target.value), setPicked(null))} />
        </Field>
        <div className="flex max-h-48 flex-col overflow-auto rounded-sm border border-border">
          {found.isLoading && <Loading label="Buscando…" />}
          {found.data?.length === 0 && <div className="px-2 py-1 text-[12px] text-muted">Nenhum item encontrado</div>}
          {(found.data ?? []).map((w) => {
            const ico = typeIcon(w.fields['System.WorkItemType'])
            const Icon = ico.icon
            return (
              <button key={w.id} type="button" onClick={() => setPicked(w.id)} className={'flex items-center gap-2 px-2 py-1 text-left hover:bg-row-hover ' + (picked === w.id ? 'bg-row-selected font-semibold' : '')}>
                <Icon className="size-3.5" style={{ color: ico.color }} />
                <span className="narrow">#{w.id}</span>
                <span className="min-w-0 flex-1 truncate">{w.fields['System.Title']}</span>
                <span className="text-[12px] text-muted">{w.fields['System.State']}</span>
              </button>
            )
          })}
        </div>
        <Field label="Comentário">
          <Input value={comment} onChange={(e) => setComment(e.target.value)} />
        </Field>
        {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      </div>
    </Modal>
  )
}

/** Cria um item novo e liga ao item atual (grupo Related Work e menu "Novo item vinculado"). */
export function NewLinkedItemDialog({ org, project, wi, onClose, onChanged, onOpen, initialRel = 'System.LinkTypes.Hierarchy-Forward' }: { org: string; project: string; wi: WorkItem; onClose: () => void; onChanged: () => void; onOpen?: (id: number) => void; initialRel?: string }) {
  const types = useWorkItemTypes(org, project)
  const [type, setType] = useState('')
  const [title, setTitle] = useState('')
  const [rel, setRel] = useState(initialRel)
  const [err, setErr] = useState<string | null>(null)
  const t = type || types.data?.find((x) => x.name === 'Task')?.name || types.data?.[0]?.name || ''
  const create = useMutation({
    mutationFn: async () => {
      const ops: unknown[] = [
        { op: 'add', path: '/fields/System.Title', value: title.trim() },
        { op: 'add', path: '/fields/System.AreaPath', value: wi.fields['System.AreaPath'] },
        { op: 'add', path: '/fields/System.IterationPath', value: wi.fields['System.IterationPath'] }
      ]
      const made = await ado<WorkItem>({ org, path: seg(project) + '/_apis/wit/workitems/$' + seg(t), method: 'POST', contentType: 'application/json-patch+json', body: ops })
      await patchWorkItem(org, project, wi.id, [{ op: 'add', path: '/relations/-', value: { rel, url: made.url, attributes: { comment: '' } } }])
      return made
    },
    onSuccess: (made) => {
      onChanged()
      onClose()
      onOpen?.(made.id)
    },
    onError: (e) => setErr(errMsg(e))
  })
  return (
    <Modal
      open
      onClose={onClose}
      title="Novo item vinculado"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" disabled={!title.trim() || !t} loading={create.isPending} onClick={() => create.mutate()}>
            Criar e vincular
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Tipo do novo item">
          <Select value={t} onChange={(e) => setType(e.target.value)} className="w-full">
            {(types.data ?? []).map((x) => (
              <option key={x.name} value={x.name}>
                {x.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Título">
          <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Tipo de link">
          <LinkTypeSelect org={org} value={rel} onChange={setRel} />
        </Field>
        {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      </div>
    </Modal>
  )
}

export function RelatedWorkGroup({ org, project, wi, onOpen, onChanged }: { org: string; project: string; wi: WorkItem; onOpen?: (id: number) => void; onChanged: () => void }) {
  const types = useRelationTypes(org)
  const linked = useLinkedItems(org, project, wi)
  const [dlg, setDlg] = useState<'existing' | 'new' | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const rels = useMemo(() => (wi.relations ?? []).map((r, index) => ({ r, index })).filter(({ r }) => r.rel !== 'AttachedFile' && r.rel !== 'ArtifactLink'), [wi.relations])
  const groups = useMemo(() => {
    const g = new Map<string, { r: (typeof rels)[number]['r']; index: number }[]>()
    for (const x of rels) {
      const k = relLabel(x.r, types.data)
      g.set(k, [...(g.get(k) ?? []), x])
    }
    return [...g.entries()]
  }, [rels, types.data])
  const remove = useMutation({
    mutationFn: (index: number) => patchWorkItem(org, project, wi.id, [{ op: 'test', path: '/rev', value: wi.rev }, { op: 'remove', path: '/relations/' + index }]),
    onSuccess: () => (setErr(null), onChanged()),
    onError: (e) => setErr(errMsg(e))
  })
  return (
    <div className="flex flex-col gap-2">
      <div className="flex">
        <DropMenu
          align="left"
          title="Adicionar link"
          trigger={
            <span className="inline-flex items-center gap-1 text-link">
              <AdoIcon name="CalculatorAddition" className="size-3.5" /> Adicionar link
            </span>
          }
          items={[
            { key: 'existing', label: 'Item existente', icon: <AdoIcon name="Link" className="size-3.5" />, onClick: () => setDlg('existing') },
            { key: 'new', label: 'Item novo', icon: <AdoIcon name="CalculatorAddition" className="size-3.5" />, onClick: () => setDlg('new') }
          ]}
        />
      </div>
      {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      {groups.length === 0 ? (
        <Empty title="Nenhum link">Pais, filhos e itens relacionados aparecem aqui.</Empty>
      ) : (
        groups.map(([label, list]) => (
          <div key={label}>
            <div className="text-sm font-semibold mb-1">
              {label} <span className="narrow">({list.length})</span>
            </div>
            <ul className="flex flex-col divide-y divide-border border-y border-border">
              {list.map(({ r, index }) => {
                const wid = isWorkItemLink(r) ? wiIdFromUrl(r.url) : null
                const item = wid ? linked.data?.get(wid) : undefined
                const ico = typeIcon(item?.fields['System.WorkItemType'])
                const Icon = ico.icon
                const state: string | undefined = item?.fields['System.State']
                return (
                  <li key={index + r.url} className="flex items-center gap-2 py-1.5">
                    {wid ? (
                      <>
                        <Icon className="size-3.5 shrink-0" style={{ color: ico.color }} />
                        <button type="button" onClick={() => onOpen?.(wid)} className="narrow shrink-0 text-link hover:underline">
                          #{wid}
                        </button>
                        <span className="min-w-0 flex-1 truncate">{item?.fields['System.Title'] ?? (linked.isLoading ? '…' : '')}</span>
                        {state && <StateLabel zone={workItemZone(undefined, state)}>{state}</StateLabel>}
                      </>
                    ) : (
                      <>
                        <AdoIcon name="NavigateExternalInline" className="size-3.5 shrink-0 text-muted" />
                        <button type="button" onClick={() => openExternal(r.url)} className="min-w-0 flex-1 truncate text-left text-link hover:text-link-hover hover:underline">
                          {String(r.attributes?.comment || r.url)}
                        </button>
                      </>
                    )}
                    <IconButton title="Remover link" onClick={() => remove.mutate(index)}>
                      <AdoIcon name="Cancel" className="size-3.5" />
                    </IconButton>
                  </li>
                )
              })}
            </ul>
          </div>
        ))
      )}
      {dlg === 'existing' && <AddExistingLinkDialog org={org} project={project} wi={wi} onClose={() => setDlg(null)} onChanged={onChanged} />}
      {dlg === 'new' && <NewLinkedItemDialog org={org} project={project} wi={wi} onClose={() => setDlg(null)} onChanged={onChanged} onOpen={onOpen} />}
    </div>
  )
}
