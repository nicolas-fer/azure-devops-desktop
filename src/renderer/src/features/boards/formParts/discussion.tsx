// Discussão: editor rich text, @menção, #work item, reações, editar e excluir comentário.
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { ado, seg } from '@/lib/api'
import { Button, Empty, Html, IconButton, QueryView, TimeAgo, Avatar, cx } from '@/components/ui'
import { wiKey } from '../lib'
import { errMsg } from './meta'
import { RichEditor } from './rich'
import { DropMenu } from './Menu'

interface Reaction {
  type: string
  count: number
  isCurrentUserEngaged?: boolean
}
interface Comment {
  id: number
  text: string
  createdBy?: { displayName: string; imageUrl?: string }
  createdDate?: string
  modifiedDate?: string
  reactions?: Reaction[]
}

const REACTIONS: { type: string; emoji: string; label: string }[] = [
  { type: 'like', emoji: '👍', label: 'Curtir' },
  { type: 'dislike', emoji: '👎', label: 'Não curtir' },
  { type: 'heart', emoji: '❤️', label: 'Coração' },
  { type: 'hooray', emoji: '🎉', label: 'Comemorar' },
  { type: 'smile', emoji: '😄', label: 'Sorriso' },
  { type: 'confused', emoji: '😕', label: 'Confuso' }
]
const API = '7.1-preview.4'
const RAPI = '7.1-preview.1'
const isEmpty = (h: string) => !h.replace(/<[^>]*>/g, '').replace(/&nbsp;|\s/g, '')

export function Discussion({ org, project, id }: { org: string; project: string; id: number }) {
  const qc = useQueryClient()
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<{ id: number; text: string } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const base = seg(project) + '/_apis/wit/workItems/' + id + '/comments'
  const key = [...wiKey(org, project), 'comments', id]
  const q = useQuery({
    queryKey: key,
    queryFn: () => ado<{ comments: Comment[] }>({ org, path: base, apiVersion: API, query: { $expand: 'reactions', order: 'asc' } })
  })
  const refresh = () => {
    qc.invalidateQueries({ queryKey: key })
    qc.invalidateQueries({ queryKey: [...wiKey(org, project), 'item', id] })
  }
  const add = useMutation({
    mutationFn: () => ado({ org, path: base, method: 'POST', apiVersion: API, body: { text: draft } }),
    onSuccess: () => {
      setDraft('')
      setErr(null)
      refresh()
    },
    onError: (e) => setErr(errMsg(e))
  })
  const edit = useMutation({
    mutationFn: (c: { id: number; text: string }) => ado({ org, path: base + '/' + c.id, method: 'PATCH', apiVersion: API, body: { text: c.text } }),
    onSuccess: () => {
      setEditing(null)
      refresh()
    },
    onError: (e) => setErr(errMsg(e))
  })
  const del = useMutation({
    mutationFn: (cid: number) => ado({ org, path: base + '/' + cid, method: 'DELETE', apiVersion: API }),
    onSuccess: refresh,
    onError: (e) => setErr(errMsg(e))
  })
  const react = useMutation({
    mutationFn: (v: { cid: number; type: string; on: boolean }) =>
      ado({ org, path: base + '/' + v.cid + '/reactions/' + v.type, method: v.on ? 'DELETE' : 'PUT', apiVersion: RAPI }),
    onSuccess: refresh,
    onError: (e) => setErr(errMsg(e))
  })
  const send = () => {
    if (!isEmpty(draft) && !add.isPending) add.mutate()
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <RichEditor label="Novo comentário" value={draft} onChange={setDraft} org={org} project={project} placeholder="Adicione um comentário. Use @ para mencionar pessoas e # para work items. Ctrl+Enter envia." minHeight={64} onSubmit={send} />
        <div className="flex justify-end">
          <Button variant="primary" size="sm" disabled={isEmpty(draft)} loading={add.isPending} onClick={send} icon={<AdoIcon name="Send" className="size-3.5" />}>
            Comentar
          </Button>
        </div>
      </div>
      {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      <QueryView query={q} emptyTitle="Nenhum comentário ainda">
        {(d) =>
          d.comments.length === 0 ? (
            <Empty title="Nenhum comentário ainda" />
          ) : (
            <ul className="flex flex-col gap-3">
              {[...d.comments].reverse().map((c) => (
                <li key={c.id} className="flex gap-2">
                  <Avatar name={c.createdBy?.displayName} size={26} />
                  <div className="min-w-0 flex-1 rounded-md bg-surface-2 px-3 py-2">
                    <div className="mb-1 flex items-center gap-2 text-[12px] text-muted">
                      <span className="font-semibold text-fg">{c.createdBy?.displayName ?? '—'}</span>
                      <TimeAgo date={c.createdDate} />
                      {c.modifiedDate && c.modifiedDate !== c.createdDate && <span>(editado)</span>}
                      <span className="flex-1" />
                      <IconButton title="Editar comentário" onClick={() => setEditing({ id: c.id, text: c.text })}>
                        <AdoIcon name="Edit" className="size-3.5" />
                      </IconButton>
                      <IconButton
                        title="Excluir comentário"
                        onClick={() => {
                          if (window.confirm('Excluir este comentário?')) del.mutate(c.id)
                        }}
                      >
                        <AdoIcon name="Delete" className="size-3.5" />
                      </IconButton>
                    </div>
                    {editing?.id === c.id ? (
                      <div className="flex flex-col gap-2">
                        <RichEditor label="Editar comentário" value={editing.text} onChange={(t) => setEditing({ id: c.id, text: t })} org={org} project={project} onSubmit={() => !isEmpty(editing.text) && edit.mutate(editing)} />
                        <div className="flex justify-end gap-2">
                          <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                            Cancelar
                          </Button>
                          <Button size="sm" variant="primary" loading={edit.isPending} disabled={isEmpty(editing.text)} onClick={() => edit.mutate(editing)}>
                            Salvar
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <Html html={c.text} />
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      {(c.reactions ?? [])
                        .filter((r) => r.count > 0)
                        .map((r) => {
                          const def = REACTIONS.find((x) => x.type === r.type)
                          return (
                            <button
                              key={r.type}
                              type="button"
                              title={def?.label ?? r.type}
                              onClick={() => react.mutate({ cid: c.id, type: r.type, on: !!r.isCurrentUserEngaged })}
                              className={cx('inline-flex items-center gap-1 rounded-full border px-1.5 text-[12px]', r.isCurrentUserEngaged ? 'border-transparent bg-tint font-semibold' : 'border-border')}
                            >
                              <span>{def?.emoji ?? r.type}</span>
                              <span className="narrow font-semibold">{r.count}</span>
                            </button>
                          )
                        })}
                      <DropMenu
                        title="Adicionar reação"
                        align="left"
                        trigger={<AdoIcon name="Emoji" className="size-3.5 text-muted" />}
                        items={REACTIONS.map((r) => ({
                          key: r.type,
                          label: r.label,
                          icon: <span>{r.emoji}</span>,
                          onClick: () => react.mutate({ cid: c.id, type: r.type, on: !!c.reactions?.find((x) => x.type === r.type)?.isCurrentUserEngaged })
                        }))}
                      />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )
        }
      </QueryView>
    </div>
  )
}