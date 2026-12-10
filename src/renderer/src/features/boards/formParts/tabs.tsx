// Abas Histórico (revisões com diff), Links (tabela) e Anexos (arrastar e soltar, pré-visualizar, baixar, excluir).
import { useMemo, useState, type DragEvent } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { History as HistoryIcon, Paperclip, X } from 'lucide-react'
import { workItemZone } from '@/lib/zones'
import { ado, openExternal, saveBase64, seg } from '@/lib/api'
import { Badge, Button, Empty, ExternalButton, formatDate, IconButton, Modal, QueryView, StateLabel, TimeAgo, cx } from '@/components/ui'
import { patchWorkItem, typeIcon, wiKey, type WiRelation, type WorkItem } from '../lib'
import { errMsg, htmlToText } from './meta'
import { ArtifactLink, isWorkItemLink, parseArtifact, relLabel, useLinkedItems, useRelationTypes, wiIdFromUrl } from './links'

// ---------------------------------------------------------------- Histórico

interface Update {
  id: number
  rev?: number
  revisedBy?: { displayName: string }
  revisedDate?: string
  fields?: Record<string, { oldValue?: unknown; newValue?: unknown }>
  relations?: { added?: { rel: string; url: string; attributes?: { name?: string; comment?: string } }[]; removed?: { rel: string; url: string; attributes?: { name?: string } }[] }
}
const SKIP = new Set(['System.Rev', 'System.ChangedDate', 'System.ChangedBy', 'System.Watermark', 'System.AuthorizedDate', 'System.AuthorizedAs', 'System.RevisedDate', 'System.PersonId', 'System.CommentCount'])
const LABEL: Record<string, string> = {
  'System.State': 'Estado',
  'System.AssignedTo': 'Atribuído a',
  'System.Title': 'Título',
  'System.IterationPath': 'Iteração',
  'System.AreaPath': 'Área',
  'System.Tags': 'Tags',
  'System.Reason': 'Motivo',
  'System.Description': 'Descrição',
  'System.History': 'Discussão',
  'System.WorkItemType': 'Tipo',
  'Microsoft.VSTS.Scheduling.RemainingWork': 'Trabalho restante',
  'Microsoft.VSTS.Scheduling.StoryPoints': 'Story points',
  'Microsoft.VSTS.Common.Priority': 'Prioridade'
}
const show = (v: unknown) => (v && typeof v === 'object' ? ((v as { displayName?: string }).displayName ?? JSON.stringify(v)) : v === undefined || v === null || v === '' ? '' : String(v))
const isHtml = (s: string) => /<\/?[a-z][\s\S]*>/i.test(s)

/** Diff por palavra (LCS); textos muito grandes caem para antes/depois. */
function wordDiff(a: string, b: string): { t: string; k: 'same' | 'del' | 'add' }[] {
  const x = a.split(/(\s+)/).filter(Boolean)
  const y = b.split(/(\s+)/).filter(Boolean)
  if (x.length * y.length > 400_000) return [{ t: a, k: 'del' }, { t: b, k: 'add' }]
  const dp: number[][] = Array.from({ length: x.length + 1 }, () => new Array(y.length + 1).fill(0))
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) dp[i]![j] = x[i] === y[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!)
  const out: { t: string; k: 'same' | 'del' | 'add' }[] = []
  let i = 0
  let j = 0
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) (out.push({ t: x[i]!, k: 'same' }), i++, j++)
    else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) out.push({ t: x[i++]!, k: 'del' })
    else out.push({ t: y[j++]!, k: 'add' })
  }
  while (i < x.length) out.push({ t: x[i++]!, k: 'del' })
  while (j < y.length) out.push({ t: y[j++]!, k: 'add' })
  return out
}

function FieldDiff({ oldValue, newValue }: { oldValue?: unknown; newValue?: unknown }) {
  const o = show(oldValue)
  const n = show(newValue)
  if (typeof oldValue === 'string' || typeof newValue === 'string') {
    if ((isHtml(o) || isHtml(n) || o.length > 40 || n.length > 40) && !(oldValue && typeof oldValue === 'object')) {
      const parts = wordDiff(isHtml(o) ? htmlToText(o) : o, isHtml(n) ? htmlToText(n) : n)
      return (
        <div className="rounded-md bg-surface-2 px-2 py-1 text-[12px] whitespace-pre-wrap">
          {parts.map((p, i) => (
            <span key={i} className={p.k === 'del' ? 'bg-zone-fail/15 text-fail-ink line-through' : p.k === 'add' ? 'bg-zone-done/15 text-done-ink' : undefined}>
              {p.t}
            </span>
          ))}
        </div>
      )
    }
  }
  return (
    <span>
      {o ? <span className="text-muted line-through">{o}</span> : <span className="text-muted">(vazio)</span>} <span aria-hidden>→</span> <span>{n || <span className="text-muted">(vazio)</span>}</span>
    </span>
  )
}

export function History({ org, project, id }: { org: string; project: string; id: number }) {
  const q = useQuery({
    queryKey: [...wiKey(org, project), 'updates', id],
    queryFn: () => ado<{ value: Update[] }>({ org, path: seg(project) + '/_apis/wit/workItems/' + id + '/updates' })
  })
  return (
    <QueryView query={q} emptyTitle="Sem histórico">
      {(d) => (
        <ol className="flex flex-col gap-3">
          {[...d.value].reverse().map((u) => {
            const changes = Object.entries(u.fields ?? {}).filter(([k]) => !SKIP.has(k))
            return (
              <li key={u.id} className="rounded-md bg-surface-2 px-3 py-2">
                <div className="mb-1 flex items-center gap-2 text-[12px] text-muted">
                  <HistoryIcon className="size-3.5" />
                  <span className="font-semibold text-fg">{u.revisedBy?.displayName ?? '—'}</span>
                  <span>Revisão {u.rev ?? u.id}</span>
                  <span>{formatDate(u.revisedDate)}</span>
                </div>
                {changes.length === 0 && !u.relations && <div className="text-[12px] text-muted">Alteração sem campos visíveis</div>}
                <ul className="flex flex-col gap-1 text-[12.5px]">
                  {changes.map(([k, c]) => (
                    <li key={k}>
                      <span className="mr-1 text-muted">{LABEL[k] ?? k.split('.').pop()}:</span>
                      <FieldDiff oldValue={c.oldValue} newValue={c.newValue} />
                    </li>
                  ))}
                  {(u.relations?.added ?? []).map((r, i) => (
                    <li key={'a' + i} className="text-done-ink">
                      + Link {r.attributes?.name ?? r.rel.split('.').pop()}: {wiIdFromUrl(r.url) ? '#' + wiIdFromUrl(r.url) : r.url}
                    </li>
                  ))}
                  {(u.relations?.removed ?? []).map((r, i) => (
                    <li key={'r' + i} className="text-fail-ink">
                      − Link {r.attributes?.name ?? r.rel.split('.').pop()}: {wiIdFromUrl(r.url) ? '#' + wiIdFromUrl(r.url) : r.url}
                    </li>
                  ))}
                </ul>
              </li>
            )
          })}
        </ol>
      )}
    </QueryView>
  )
}

// ---------------------------------------------------------------- Links

export function LinksTab({ org, project, wi, onOpen }: { org: string; project: string; wi: WorkItem; onOpen?: (id: number) => void }) {
  const types = useRelationTypes(org)
  const linked = useLinkedItems(org, project, wi)
  const rels = (wi.relations ?? []).filter((r) => r.rel !== 'AttachedFile')
  if (rels.length === 0) return <Empty title="Nenhum link">Pais, filhos, PRs, commits e branches aparecem aqui.</Empty>
  return (
    <div className="overflow-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-border text-left">
            {['Tipo de link', 'Item', 'Estado', 'Última atualização', 'Comentário'].map((h) => (
              <th key={h} className="colhead px-2 py-1 font-normal">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rels.map((r, i) => {
            const wid = isWorkItemLink(r) ? wiIdFromUrl(r.url) : null
            const item = wid ? linked.data?.get(wid) : undefined
            const art = r.rel === 'ArtifactLink' ? parseArtifact(r.url) : null
            const ico = typeIcon(item?.fields['System.WorkItemType'])
            const Icon = ico.icon
            const state: string | undefined = item?.fields['System.State']
            return (
              <tr key={i + r.url} className="border-b border-border align-top hover:bg-fill/60">
                <td className="px-2 py-1.5">
                  <Badge>{relLabel(r, types.data)}</Badge>
                </td>
                <td className="px-2 py-1.5">
                  {wid ? (
                    <button type="button" onClick={() => onOpen?.(wid)} className="flex items-center gap-1.5 text-left text-link hover:text-link-hover hover:underline">
                      <Icon className="size-3.5 shrink-0" style={{ color: ico.color }} />
                      <span className="narrow text-muted">#{wid}</span>
                      <span className="truncate">{item?.fields['System.Title']}</span>
                    </button>
                  ) : art ? (
                    <ArtifactLink org={org} project={project} artifact={art} />
                  ) : (
                    <button type="button" onClick={() => r.url.startsWith('http') && openExternal(r.url)} className="max-w-[320px] truncate text-left text-link hover:text-link-hover hover:underline">
                      {String(r.attributes?.name ?? r.url)}
                    </button>
                  )}
                </td>
                <td className="px-2 py-1.5">{state && <StateLabel zone={workItemZone(undefined, state)}>{state}</StateLabel>}</td>
                <td className="px-2 py-1.5 text-muted">
                  <TimeAgo date={item?.fields['System.ChangedDate']} />
                </td>
                <td className="px-2 py-1.5 text-muted">{String(r.attributes?.comment ?? '')}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ---------------------------------------------------------------- Anexos

const IMG = /\.(png|jpe?g|gif|webp|bmp|svg)$/i
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml' }

export function Attachments({ org, project, wi, onChanged }: { org: string; project: string; wi: WorkItem; onChanged: () => void }) {
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false)
  const [preview, setPreview] = useState<{ name: string; src: string } | null>(null)
  const files = useMemo(() => (wi.relations ?? []).map((r, index) => ({ r, index })).filter((x) => x.r.rel === 'AttachedFile'), [wi.relations])

  const fetchB64 = (r: WiRelation) => ado<string>({ org, path: r.url, responseType: 'base64', apiVersion: null })
  const download = async (r: WiRelation) => {
    try {
      saveBase64(await fetchB64(r), String(r.attributes?.name ?? 'anexo'))
    } catch (e) {
      setErr(errMsg(e))
    }
  }
  const view = async (r: WiRelation) => {
    const name = String(r.attributes?.name ?? 'anexo')
    try {
      const ext = name.split('.').pop()?.toLowerCase() ?? ''
      setPreview({ name, src: 'data:' + (MIME[ext] ?? 'application/octet-stream') + ';base64,' + (await fetchB64(r)) })
    } catch (e) {
      setErr(errMsg(e))
    }
  }
  const remove = useMutation({
    mutationFn: (index: number) => patchWorkItem(org, project, wi.id, [{ op: 'test', path: '/rev', value: wi.rev }, { op: 'remove', path: '/relations/' + index }]),
    onSuccess: () => (setErr(null), onChanged()),
    onError: (e) => setErr(errMsg(e))
  })
  const upload = async (list: File[]) => {
    setBusy(true)
    setErr(null)
    try {
      const refs: unknown[] = []
      for (const file of list) {
        const bytes = new Uint8Array(await file.arrayBuffer())
        let bin = ''
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
        const up = await ado<{ url: string }>({
          org,
          path: seg(project) + '/_apis/wit/attachments',
          method: 'POST',
          query: { fileName: file.name, uploadType: 'simple' },
          body: btoa(bin),
          bodyEncoding: 'base64',
          contentType: 'application/octet-stream'
        })
        refs.push({ op: 'add', path: '/relations/-', value: { rel: 'AttachedFile', url: up.url, attributes: { comment: '' } } })
      }
      await patchWorkItem(org, project, wi.id, [{ op: 'test', path: '/rev', value: wi.rev }, ...refs])
      onChanged()
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    const list = [...e.dataTransfer.files]
    if (list.length) void upload(list)
  }

  return (
    <div className="flex flex-col gap-3">
      <div
        onDragOver={(e) => (e.preventDefault(), setOver(true))}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={cx('flex flex-col items-center gap-2 rounded-sm border-2 border-dashed px-4 py-6 text-center text-muted', over ? 'border-focus bg-surface-2' : 'border-border')}
      >
        <AdoIcon name="Upload" className="size-6" />
        <span>Arraste arquivos aqui ou</span>
        <label className="cursor-pointer">
          <Button size="sm" loading={busy} icon={<AdoIcon name="CalculatorAddition" className="size-3.5" />} type="button" onClick={(e) => (e.currentTarget.parentElement?.querySelector('input') as HTMLInputElement | null)?.click()}>
            Adicionar anexo
          </Button>
          <input
            type="file"
            multiple
            className="sr-only"
            disabled={busy}
            onChange={(e) => {
              const list = [...(e.target.files ?? [])]
              e.target.value = ''
              if (list.length) void upload(list)
            }}
          />
        </label>
      </div>
      {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      {files.length === 0 ? (
        <Empty title="Nenhum anexo" icon={<Paperclip className="size-6" />} />
      ) : (
        <ul className="flex flex-col divide-y divide-border border-y border-border">
          {files.map(({ r, index }) => {
            const name = String(r.attributes?.name ?? r.url)
            return (
              <li key={r.url} className="flex items-center gap-2 py-2">
                <Paperclip className="size-3.5 text-muted" />
                <span className="min-w-0 flex-1 truncate">{name}</span>
                {r.attributes?.resourceSize !== undefined && <span className="narrow text-muted">{Math.max(1, Math.round(Number(r.attributes.resourceSize) / 1024))} KB</span>}
                {IMG.test(name) && (
                  <IconButton title="Pré-visualizar anexo" onClick={() => view(r)}>
                    <AdoIcon name="EyeShow" className="size-3.5" />
                  </IconButton>
                )}
                <IconButton title="Baixar anexo" onClick={() => download(r)}>
                  <AdoIcon name="Download" className="size-3.5" />
                </IconButton>
                <IconButton
                  title="Excluir anexo"
                  onClick={() => {
                    if (window.confirm('Remover o anexo "' + name + '" deste item?')) remove.mutate(index)
                  }}
                >
                  <AdoIcon name="Delete" className="size-3.5" />
                </IconButton>
              </li>
            )
          })}
        </ul>
      )}
      <Modal open={!!preview} onClose={() => setPreview(null)} title={preview?.name ?? ''} width={800}>
        {preview && <img src={preview.src} alt={preview.name} className="mx-auto max-h-[70vh] max-w-full" />}
      </Modal>
    </div>
  )
}

export { ExternalButton, X }
