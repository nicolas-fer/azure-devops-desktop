// Grupo Development: criar branch, criar pull request e artefatos vinculados.
import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { ado, adoList, seg } from '@/lib/api'
import { useProject } from '@/lib/context'
import { Button, Empty, Field, IconButton, Input, Modal, Select, Textarea } from '@/components/ui'
import { patchWorkItem, type WorkItem } from '../lib'
import { errMsg } from './meta'
import { ArtifactLink, parseArtifact, relLabel, useRelationTypes } from './links'

interface Repo {
  id: string
  name: string
  defaultBranch?: string
}
interface Ref {
  name: string
  objectId: string
}
const ZERO = '0000000000000000000000000000000000000000'
const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)

function useRepos(org: string, project: string) {
  return useQuery({ queryKey: [org, project, 'wi-repos'], staleTime: 5 * 60_000, queryFn: () => adoList<Repo>({ org, path: seg(project) + '/_apis/git/repositories' }) })
}
function useBranches(org: string, repoId: string) {
  return useQuery({
    queryKey: [org, 'wi-branches', repoId],
    enabled: !!repoId,
    queryFn: () => adoList<Ref>({ org, path: '_apis/git/repositories/' + repoId + '/refs', query: { filter: 'heads/', $top: 1000 } })
  })
}

export function CreateBranchDialog({ open, onClose, org, project, wi, onChanged }: { open: boolean; onClose: () => void; org: string; project: string; wi: WorkItem; onChanged: () => void }) {
  const repos = useRepos(org, project)
  const proj = useProject(org, project)
  const [repoId, setRepoId] = useState('')
  const repo = repos.data?.find((r) => r.id === repoId) ?? repos.data?.[0]
  const branches = useBranches(org, repo?.id ?? '')
  const [base, setBase] = useState('')
  const [name, setName] = useState(wi.id + '-' + slug(String(wi.fields['System.Title'] ?? '')))
  const [err, setErr] = useState<string | null>(null)
  const baseRef = branches.data?.find((b) => b.name === base) ?? branches.data?.find((b) => b.name === repo?.defaultBranch) ?? branches.data?.[0]
  const create = useMutation({
    mutationFn: async () => {
      if (!repo || !baseRef || !proj.data) throw new Error('Escolha repositório e branch base.')
      const n = name.trim().replace(/^refs\/heads\//, '')
      await ado({ org, path: '_apis/git/repositories/' + repo.id + '/refs', method: 'POST', body: [{ name: 'refs/heads/' + n, oldObjectId: ZERO, newObjectId: baseRef.objectId }] })
      const enc = encodeURIComponent(encodeURIComponent(n))
      await patchWorkItem(org, project, wi.id, [
        { op: 'add', path: '/relations/-', value: { rel: 'ArtifactLink', url: 'vstfs:///Git/Ref/' + proj.data.id + '%2F' + repo.id + '%2FGB' + enc, attributes: { name: 'Branch' } } }
      ])
    },
    onSuccess: () => {
      onChanged()
      onClose()
    },
    onError: (e) => setErr(errMsg(e))
  })
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Criar branch"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" loading={create.isPending} disabled={!name.trim() || !repo || !baseRef} onClick={() => create.mutate()}>
            Criar branch
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Repositório">
          <Select value={repo?.id ?? ''} onChange={(e) => (setRepoId(e.target.value), setBase(''))} className="w-full">
            {(repos.data ?? []).map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Nome da branch">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Criar a partir de">
          <Select value={baseRef?.name ?? ''} onChange={(e) => setBase(e.target.value)} className="w-full">
            {(branches.data ?? []).map((b) => (
              <option key={b.name} value={b.name}>
                {b.name.replace('refs/heads/', '')}
              </option>
            ))}
          </Select>
        </Field>
        {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      </div>
    </Modal>
  )
}

export function CreatePrDialog({ open, onClose, org, project, wi, onChanged }: { open: boolean; onClose: () => void; org: string; project: string; wi: WorkItem; onChanged: () => void }) {
  const repos = useRepos(org, project)
  const [repoId, setRepoId] = useState('')
  const repo = repos.data?.find((r) => r.id === repoId) ?? repos.data?.[0]
  const branches = useBranches(org, repo?.id ?? '')
  const [source, setSource] = useState('')
  const [target, setTarget] = useState('')
  const [title, setTitle] = useState(String(wi.fields['System.Title'] ?? ''))
  const [desc, setDesc] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const names = (branches.data ?? []).map((b) => b.name)
  const src = source || names.find((n) => n.includes('/' + wi.id + '-') || n.includes(String(wi.id))) || names[0] || ''
  const tgt = target || repo?.defaultBranch || names[0] || ''
  const create = useMutation({
    mutationFn: () =>
      ado({
        org,
        path: '_apis/git/repositories/' + repo!.id + '/pullrequests',
        method: 'POST',
        body: { sourceRefName: src, targetRefName: tgt, title: title.trim(), description: desc, workItemRefs: [{ id: String(wi.id) }] }
      }),
    onSuccess: () => {
      onChanged()
      onClose()
    },
    onError: (e) => setErr(errMsg(e))
  })
  const opts = names.map((n) => (
    <option key={n} value={n}>
      {n.replace('refs/heads/', '')}
    </option>
  ))
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Criar pull request"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" loading={create.isPending} disabled={!title.trim() || !repo || !src || !tgt || src === tgt} onClick={() => create.mutate()}>
            Criar pull request
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Repositório">
          <Select value={repo?.id ?? ''} onChange={(e) => (setRepoId(e.target.value), setSource(''), setTarget(''))} className="w-full">
            {(repos.data ?? []).map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Branch de origem">
            <Select value={src} onChange={(e) => setSource(e.target.value)} className="w-full">
              {opts}
            </Select>
          </Field>
          <Field label="Branch de destino">
            <Select value={tgt} onChange={(e) => setTarget(e.target.value)} className="w-full">
              {opts}
            </Select>
          </Field>
        </div>
        <Field label="Título">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Descrição">
          <Textarea value={desc} onChange={(e) => setDesc(e.target.value)} />
        </Field>
        {src === tgt && src && <div className="text-[12px] text-progress-ink">Origem e destino precisam ser diferentes.</div>}
        {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      </div>
    </Modal>
  )
}

/** Branches, commits, PRs e builds vinculados, com os atalhos de criação. */
export function DevelopmentGroup({ org, project, wi, onChanged }: { org: string; project: string; wi: WorkItem; onChanged: () => void }) {
  const types = useRelationTypes(org)
  const [dlg, setDlg] = useState<'branch' | 'pr' | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const items = (wi.relations ?? []).map((r, index) => ({ r, index, a: r.rel === 'ArtifactLink' ? parseArtifact(r.url) : null })).filter((x) => x.a)
  const remove = useMutation({
    mutationFn: (index: number) => patchWorkItem(org, project, wi.id, [{ op: 'test', path: '/rev', value: wi.rev }, { op: 'remove', path: '/relations/' + index }]),
    onSuccess: onChanged,
    onError: (e) => setErr(errMsg(e))
  })
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" icon={<AdoIcon name="OpenSource" className="size-3.5" />} onClick={() => setDlg('branch')}>
          Criar branch
        </Button>
        <Button size="sm" icon={<AdoIcon name="BranchPullRequest" className="size-3.5" />} onClick={() => setDlg('pr')}>
          Criar pull request
        </Button>
      </div>
      {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      {items.length === 0 ? (
        <Empty title="Nada vinculado">Branches, commits, pull requests e builds vinculados aparecem aqui.</Empty>
      ) : (
        <ul className="flex flex-col divide-y divide-border border-y border-border">
          {items.map(({ r, index, a }) => (
            <li key={r.url + index} className="flex items-center gap-2 py-1.5">
              <span className="w-24 shrink-0 text-[12px] text-muted">{relLabel(r, types.data)}</span>
              <div className="min-w-0 flex-1">
                <ArtifactLink org={org} project={project} artifact={a!} />
              </div>
              <IconButton title="Remover link" onClick={() => remove.mutate(index)}>
                <AdoIcon name="Cancel" className="size-3.5" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      {dlg === 'branch' && <CreateBranchDialog open onClose={() => setDlg(null)} org={org} project={project} wi={wi} onChanged={onChanged} />}
      {dlg === 'pr' && <CreatePrDialog open onClose={() => setDlg(null)} org={org} project={project} wi={wi} onChanged={onChanged} />}
    </div>
  )
}
