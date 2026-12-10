// Tela Pushes: "pessoa enviou N commits para a branch", hashes antigo e novo, data, force push e commits expansíveis.
// Filtros: branch, enviado por e período.
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button, Empty, ErrorBox, ExternalButton, Field, Input, Loading, PageHeader, Select, Toolbar, ToolbarGroup, ToolbarSearch, cx, useResizableColumns } from '@/components/ui'
import { adoList, seg, webUrl, type IdentityRef } from '@/lib/api'
import { useMe, useScope } from '@/lib/context'
import { RepoGate, RepoSwitcher } from './repoParts'
import { repoKey, repoPath, type GitPush, type GitRepo } from './repoApi'
import { PushRow } from './historyParts/PushRow'
import { EmptyRepoGate } from './historyParts/EmptyRepoGate'

const PAGE = 30
const EMPTY = { branch: '', pusher: '', from: '', to: '' }

export function PushesScreen() {
  return (
    <RepoGate>
      {(repo) => (
        <EmptyRepoGate repo={repo} title="Pushes" screen="pushes">
          <PushesView repo={repo} />
        </EmptyRepoGate>
      )}
    </RepoGate>
  )
}

function PushesView({ repo }: { repo: GitRepo }) {
  const { org, project } = useScope()
  const me = useMe(org)
  const rz = useResizableColumns('repos.pushes', [{ key: 'id', width: 80, minWidth: 72 }, { key: 'who', flex: true, minWidth: 200 }, { key: 'hashes', width: 220, minWidth: 176 }, { key: 'when', width: 140, minWidth: 112 }], 32)
  const [branch, setBranch] = useState('')
  const [pusher, setPusher] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [applied, setApplied] = useState(EMPTY)
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState<number | null>(null)
  const [known, setKnown] = useState<Record<string, IdentityRef>>({})

  const pushes = useQuery({
    queryKey: repoKey(org, project, 'pushes', repo.name, applied, page),
    queryFn: () =>
      adoList<GitPush>({
        org,
        path: `${repoPath(project, repo.name)}/pushes`,
        query: {
          'searchCriteria.includeRefUpdates': true,
          'searchCriteria.refName': applied.branch ? `refs/heads/${applied.branch}` : undefined,
          'searchCriteria.pusherId': applied.pusher || undefined,
          'searchCriteria.fromDate': applied.from ? new Date(applied.from + 'T00:00:00').toISOString() : undefined,
          'searchCriteria.toDate': applied.to ? new Date(applied.to + 'T23:59:59').toISOString() : undefined,
          $top: PAGE,
          $skip: page * PAGE
        }
      })
  })

  // Quem já apareceu nas listas vira opção do filtro "Enviado por".
  useEffect(() => {
    if (!pushes.data?.length) return
    setKnown((k) => {
      const next = { ...k }
      for (const p of pushes.data) next[p.pushedBy.id] = p.pushedBy
      return next
    })
  }, [pushes.data])

  const apply = () => {
    setPage(0)
    setApplied({ branch: branch.trim(), pusher, from, to })
  }
  const people = Object.values(known).sort((a, b) => a.displayName.localeCompare(b.displayName))

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        title="Pushes"
        subtitle={repo.name}
        actions={
          <>
            <RepoSwitcher screen="pushes" repo={repo} />
            <ExternalButton url={webUrl(org, `${seg(project)}/_git/${seg(repo.name)}/pushes`)} />
          </>
        }
      />
      <Toolbar>
        <ToolbarSearch
          placeholder="Branch (ex.: develop)"
          aria-label="Branch"
          value={branch}
          onChange={(e) => setBranch(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && apply()}
        />
        <ToolbarGroup>
          <Field label="Enviado por" className="flex-row items-center gap-2">
            <Select className="w-52" value={pusher} onChange={(e) => setPusher(e.target.value)}>
              <option value="">Todos</option>
              {me.data && <option value={me.data.id}>Eu ({me.data.displayName})</option>}
              {people
                .filter((p) => p.id !== me.data?.id)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayName}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="De" className="flex-row items-center gap-2">
            <Input type="date" className="w-36" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="Até" className="flex-row items-center gap-2">
            <Input type="date" className="w-36" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
          <Button variant="primary" onClick={apply}>
            Filtrar
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setBranch('')
              setPusher('')
              setFrom('')
              setTo('')
              setPage(0)
              setApplied(EMPTY)
            }}
          >
            Limpar
          </Button>
        </ToolbarGroup>
      </Toolbar>
      <div className="scroll min-h-0 flex-1 overflow-auto bg-surface">
        {pushes.isLoading ? (
          <Loading label="Carregando pushes…" />
        ) : pushes.isError ? (
          <ErrorBox error={pushes.error} onRetry={() => pushes.refetch()} />
        ) : pushes.data?.length === 0 ? (
          <Empty title="Nenhum push encontrado" />
        ) : (
          <table className={cx('w-full border-collapse text-sm', rz.custom && '[&_td]:overflow-hidden')} style={rz.tableStyle}>
            <thead className="sticky top-0 z-[1] bg-surface">
              <tr className="border-b border-border">
                <th className="w-8" />
                <th data-col="id" style={{ width: rz.width('id') }} className="colhead relative h-8 overflow-visible w-20 px-3 text-right">ID{rz.handle('id')}</th>
                <th data-col="who" style={{ width: rz.width('who') }} className="colhead relative h-8 overflow-visible px-3 text-left">Push{rz.handle('who')}</th>
                <th data-col="hashes" style={{ width: rz.width('hashes') }} className="colhead relative h-8 overflow-visible px-3 text-left">Hash antigo → novo{rz.handle('hashes')}</th>
                <th data-col="when" style={{ width: rz.width('when') }} className="colhead relative h-8 overflow-visible px-3 text-left">Quando{rz.handle('when')}</th>
              </tr>
            </thead>
            <tbody>
              {pushes.data?.map((p) => (
                <PushRow
                  key={p.pushId}
                  org={org}
                  project={project}
                  repo={repo.name}
                  push={p}
                  expanded={open === p.pushId}
                  onToggle={() => setOpen((o) => (o === p.pushId ? null : p.pushId))}
                />
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div className="flex items-center justify-end gap-2 border-t border-border bg-surface px-4 py-2">
        <span className="narrow text-[12px] text-muted">Página {page + 1}</span>
        <Button variant="ghost" disabled={page === 0 || pushes.isFetching} onClick={() => setPage((p) => p - 1)}>
          Anterior
        </Button>
        <Button variant="ghost" disabled={!pushes.data || pushes.data.length < PAGE || pushes.isFetching} onClick={() => setPage((p) => p + 1)}>
          Próxima
        </Button>
      </div>
    </div>
  )
}
