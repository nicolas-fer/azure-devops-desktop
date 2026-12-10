// Aba Releases da definição: filtros, tabela como no portal (nome, criada, stages) e menu "…" por linha.
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ExternalLink, FolderOpen, Pin, PinOff, Trash2, Ban } from 'lucide-react'
import { Button, Empty, ErrorBox, Input, Loading, Person, Select, Table, TimeAgo, ZoneSquare, cx, formatDate, type Column } from '@/components/ui'
import { ado, openExternal } from '@/lib/api'
import { ConfirmModal } from '../common'
import { useReleasesPaged } from './hooks'
import { Menu } from './Menu'
import { releaseZone } from '../lib'
import { artifactInfo, portalRelease, stageState, vsrmPath, type RRelease } from './model'

type Action = { kind: 'abandon' | 'delete'; rel: RRelease }

export function ReleasesTable({ org, project, base, definitionId }: { org: string; project: string; base: string; definitionId: number }) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [status, setStatus] = useState('')
  const [text, setText] = useState('')
  const [by, setBy] = useState('')
  const [action, setAction] = useState<Action | null>(null)
  const q = useReleasesPaged(org, project, { definitionId, statusFilter: status })
  const all = useMemo(() => (q.data?.pages ?? []).flatMap((p) => p.items), [q.data])

  const authors = useMemo(() => {
    const m = new Map<string, string>()
    all.forEach((r) => r.createdBy && m.set(r.createdBy.id, r.createdBy.displayName))
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'))
  }, [all])

  const rows = useMemo(() => {
    const t = text.trim().toLowerCase()
    return all.filter((r) => {
      if (by && r.createdBy?.id !== by) return false
      if (!t) return true
      const arts = (r.artifacts ?? []).map((a) => { const i = artifactInfo(a); return `${a.alias} ${i.version} ${i.branch}` }).join(' ')
      return `${r.name} ${r.description ?? ''} ${arts}`.toLowerCase().includes(t)
    })
  }, [all, text, by])

  const refresh = () => qc.invalidateQueries({ queryKey: [org, project, 'releases'] })

  const patch = useMutation({
    mutationFn: ({ id, body }: { id: number; body: Record<string, unknown> }) =>
      ado({ org, host: 'vsrm', path: vsrmPath(project, `releases/${id}`), method: 'PATCH', body }),
    onSuccess: () => {
      setAction(null)
      refresh()
    }
  })
  const del = useMutation({
    mutationFn: (id: number) => ado({ org, host: 'vsrm', path: vsrmPath(project, `releases/${id}`), method: 'DELETE' }),
    onSuccess: () => {
      setAction(null)
      refresh()
    }
  })

  const open = (r: RRelease, extra = '') => navigate(`${base}/release/${r.id}${extra}`)

  const columns: Column<RRelease>[] = [
    {
      key: 'name',
      header: 'Release',
      width: '20%',
      render: (r) => (
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate font-semibold">{r.name}</span>
          {r.keepForever && <span title="Retida indefinidamente"><Pin className="size-3.5 shrink-0 text-muted" /></span>}
          {r.status === 'abandoned' && <span className="narrow text-2xs font-semibold tracking-[0.04em] text-muted uppercase">Abandonada</span>}
        </span>
      )
    },
    {
      key: 'created',
      header: 'Criada',
      width: '34%',
      render: (r) => {
        const arts = (r.artifacts ?? []).map((a) => ({ a, i: artifactInfo(a) }))
        return (
          <span className="flex min-w-0 flex-col gap-0.5 py-0.5">
            <span className="flex items-center gap-2 text-[12px] whitespace-nowrap text-muted">
              <span title={formatDate(r.createdOn)}><TimeAgo date={r.createdOn} /></span>
              {r.createdBy && <Person identity={r.createdBy} size={16} />}
            </span>
            {arts.length > 0 && (
              <span className="truncate text-[12px]" title={arts.map(({ a, i }) => `${a.alias} ${i.version} ${i.branch}`).join(' · ')}>
                {arts.map(({ a, i }, k) => (
                  <span key={a.alias}>
                    {k > 0 && ' · '}
                    <span className="font-medium">{i.version || a.alias}</span>
                    {i.branch && <span className="text-muted"> ({i.branch})</span>}
                  </span>
                ))}
              </span>
            )}
          </span>
        )
      }
    },
    {
      key: 'stages',
      header: 'Stages',
      render: (r) => (
        <span className="flex flex-wrap items-center gap-1">
          {(r.environments ?? [])
            .slice()
            .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
            .map((e) => {
              const st = stageState(e)
              return (
                <button
                  key={e.id}
                  type="button"
                  title={`${e.name}: ${st.label} — abrir log do stage`}
                  onClick={(ev) => {
                    ev.stopPropagation()
                    open(r, `?tab=logs&env=${e.id}`)
                  }}
                  className="inline-flex h-5 items-center gap-1 rounded-sm border border-border bg-surface px-1.5 text-[12px] whitespace-nowrap hover:bg-surface-2"
                >
                  <ZoneSquare zone={st.zone} />
                  {e.name}
                </button>
              )
            })}
        </span>
      )
    },
    {
      key: 'menu',
      header: '',
      width: 44,
      render: (r) => (
        <Menu
          title={`Ações de ${r.name}`}
          items={[
            { key: 'open', label: 'Abrir', icon: <FolderOpen className="size-3.5" />, onClick: () => open(r) },
            { key: 'abandon', label: 'Abandonar', icon: <Ban className="size-3.5" />, disabled: r.status === 'abandoned', onClick: () => setAction({ kind: 'abandon', rel: r }) },
            {
              key: 'keep',
              label: r.keepForever ? 'Remover retenção indefinida' : 'Reter indefinidamente',
              icon: r.keepForever ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />,
              onClick: () => patch.mutate({ id: r.id, body: { keepForever: !r.keepForever } })
            },
            { key: 'portal', label: 'Abrir no portal', icon: <ExternalLink className="size-3.5" />, onClick: () => openExternal(portalRelease(org, project, r.id)) },
            { key: 'delete', label: 'Excluir', icon: <Trash2 className="size-3.5" />, danger: true, divider: true, onClick: () => setAction({ kind: 'delete', rel: r }) }
          ]}
        />
      )
    }
  ]

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-6 py-3">
        <Input aria-label="Filtrar releases" placeholder="Filtrar por nome, artefato ou branch" value={text} onChange={(e) => setText(e.target.value)} className="w-72" />
        <Select aria-label="Estado da release" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Todas as releases</option>
          <option value="active">Ativas</option>
          <option value="abandoned">Abandonadas</option>
          <option value="draft">Rascunhos</option>
        </Select>
        <Select aria-label="Criada por" value={by} onChange={(e) => setBy(e.target.value)}>
          <option value="">Criada por: todos</option>
          {authors.map(([id, name]) => (
            <option key={id} value={id}>{name}</option>
          ))}
        </Select>
        {(text || status || by) && (
          <Button variant="ghost" size="sm" onClick={() => { setText(''); setStatus(''); setBy('') }}>Limpar filtros</Button>
        )}
      </div>
      {patch.isError && <ErrorBox error={patch.error} />}
      {q.isLoading && <Loading label="Carregando releases…" />}
      {q.isError && <ErrorBox error={q.error} onRetry={() => q.refetch()} />}
      {q.data && rows.length === 0 && <Empty title={all.length ? 'Nenhuma release com esses filtros' : 'Nenhuma release desta definição'} />}
      {q.data && rows.length > 0 && (
        <div className="min-h-0 flex-1 overflow-auto">
          <Table
            persistKey="pipelines.releases.v2"
            rows={rows}
            rowKey={(r) => r.id}
            zone={(r) => releaseZone(r.environments, r.status)}
            onRowClick={(r) => open(r)}
            columns={columns}
            rowClassName={() => cx('align-top')}
          />
          {q.hasNextPage && (
            <div className="flex justify-center p-3">
              <Button loading={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>Carregar mais</Button>
            </div>
          )}
        </div>
      )}

      <ConfirmModal
        open={action?.kind === 'abandon'}
        title="Abandonar release"
        message={<>Abandonar <b>{action?.rel.name}</b>? Ela deixa de aceitar novas implantações.</>}
        confirmLabel="Abandonar"
        danger
        pending={patch.isPending}
        error={patch.error}
        onConfirm={() => action && patch.mutate({ id: action.rel.id, body: { status: 'abandoned' } })}
        onClose={() => setAction(null)}
      />
      <ConfirmModal
        open={action?.kind === 'delete'}
        title="Excluir release"
        message={<>Excluir <b>{action?.rel.name}</b> de forma permanente? Não dá para desfazer.</>}
        confirmLabel="Excluir"
        danger
        pending={del.isPending}
        error={del.error}
        onConfirm={() => action && del.mutate(action.rel.id)}
        onClose={() => setAction(null)}
      />
    </div>
  )
}
