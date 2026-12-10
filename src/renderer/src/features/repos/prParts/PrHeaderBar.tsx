import { Check, ThumbsUp } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
// Ações do cabeçalho da pull request: Aprovar (botão dividido com todos os votos), Concluir (botão dividido com
// auto-complete) e menu "…" com as ações do portal.
import { useState } from 'react'
import { Button, Field, Input, Modal, Select } from '@/components/ui'
import { ado, openExternal, seg, webUrl } from '@/lib/api'
import { isMe, useMe } from '@/lib/context'
import { shortRef, useRepoMutation, type GitPullRequest } from '../repoApi'
import { VOTES, concludeBlockReason, patchPrReq, usePrPolicies } from '../prData'
import { useVoteMutation } from '../PrRail'
import { CompleteDialog } from './CompleteDialog'
import { MenuDropdown, SplitButton, type MenuItem } from './menu'
import { errMsg, useAddLabel, useDeleteSourceBranch, useRefOperation, useRepoBranches } from './prApi'

const NO_USER = '00000000-0000-0000-0000-000000000000'

export function PrHeaderBar({ org, project, pr, url }: { org: string; project: string; pr: GitPullRequest; url: string }) {
  const me = useMe(org)
  const repo = pr.repository.name
  const active = pr.status === 'active'
  const completed = pr.status === 'completed'
  const policies = usePrPolicies(org, project, pr)
  const vote = useVoteMutation(org, project, pr)
  const act = useRepoMutation(org, project, (body: Record<string, unknown>) => ado({ org, ...patchPrReq(project, repo, pr.pullRequestId, body) }))
  const del = useDeleteSourceBranch(org, project, pr)
  const [err, setErr] = useState<string | null>(null)
  const [dialog, setDialog] = useState<null | 'complete' | 'autocomplete' | 'cherry' | 'revert' | 'tag'>(null)
  const myVote = pr.reviewers.find((r) => isMe(me.data, r))?.vote
  const concludeBlock = concludeBlockReason(pr, policies.data)

  const run = (body: Record<string, unknown>) => {
    setErr(null)
    act.mutate(body, { onError: (e) => setErr(errMsg(e)) })
  }
  const castVote = (v: number) => {
    setErr(null)
    vote.mutate(v, { onError: (e) => setErr(errMsg(e)) })
  }

  const voteItems: MenuItem[] = VOTES.map((v) => ({
    key: String(v.value),
    label: (
      <>
        <span className="inline-flex w-3.5 justify-center">{myVote === v.value && <Check className="size-3.5" />}</span>
        {v.label}
      </>
    ),
    onSelect: () => castVote(v.value)
  }))

  const completeItems: MenuItem[] = [
    { key: 'complete', label: 'Concluir…', onSelect: () => setDialog('complete') },
    pr.autoCompleteSetBy
      ? { key: 'cancel-auto', label: 'Cancelar auto-complete', onSelect: () => run({ autoCompleteSetBy: { id: NO_USER } }) }
      : { key: 'auto', label: 'Definir auto-complete…', onSelect: () => setDialog('autocomplete'), disabled: pr.isDraft, title: pr.isDraft ? 'Publique o rascunho primeiro' : undefined }
  ]

  const sourceBranch = shortRef(pr.sourceRefName)
  const items: MenuItem[] = [
    ...(active ? [{ key: 'draft', label: pr.isDraft ? 'Publicar' : 'Marcar como rascunho', onSelect: () => run({ isDraft: !pr.isDraft }) }] : []),
    ...(active
      ? [
          {
            key: 'abandon',
            label: 'Abandonar',
            danger: true,
            onSelect: () => {
              if (window.confirm('Abandonar esta pull request?')) run({ status: 'abandoned' })
            }
          }
        ]
      : []),
    ...(pr.status === 'abandoned' ? [{ key: 'reactivate', label: 'Reativar', onSelect: () => run({ status: 'active' }) }] : []),
    ...(completed
      ? [
          { key: 'cherry', label: 'Cherry-pick', onSelect: () => setDialog('cherry') },
          { key: 'revert', label: 'Reverter', onSelect: () => setDialog('revert') }
        ]
      : []),
    { key: 'follow', label: 'Seguir', title: 'O seguimento de PR é gerenciado pelo portal: abre a pull request lá', separator: true, onSelect: () => openExternal(url) },
    { key: 'copy', label: 'Copiar link', onSelect: () => navigator.clipboard.writeText(url).catch(() => undefined) },
    {
      key: 'merge-changes',
      label: 'Ver alterações do merge',
      onSelect: () =>
        openExternal(pr.lastMergeCommit?.commitId ? webUrl(org, `${seg(project)}/_git/${seg(repo)}/commit/${pr.lastMergeCommit.commitId}`) : `${url}?_a=files`)
    },
    {
      key: 'restart-merge',
      label: 'Reiniciar merge',
      disabled: !active,
      title: 'A API pública não reinicia o merge: abre a pull request no portal',
      onSelect: () => openExternal(url)
    },
    {
      key: 'delete-branch',
      label: 'Excluir branch de origem',
      danger: true,
      separator: true,
      disabled: !pr.lastMergeSourceCommit,
      onSelect: () => {
        if (window.confirm(`Excluir a branch ${sourceBranch}? Essa ação não pode ser desfeita.`)) {
          setErr(null)
          del.mutate(undefined, { onError: (e) => setErr(errMsg(e)) })
        }
      }
    },
    { key: 'tag', label: 'Adicionar tag', onSelect: () => setDialog('tag') }
  ]

  return (
    // Motivo do bloqueio abaixo dos botões, para não espremer o título
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-2">
        <SplitButton
          label="Aprovar"
          icon={<ThumbsUp className="size-3.5" />}
          loading={vote.isPending}
          disabled={!active}
          title={active ? 'Aprovar esta pull request' : 'Pull request não está ativa'}
          menuTitle="Todos os votos"
          onClick={() => castVote(10)}
          items={voteItems}
        />
        {active && (
          <SplitButton
            label={pr.autoCompleteSetBy ? 'Auto-complete ativo' : 'Concluir'}
            variant="success"
            icon={<AdoIcon name="BranchMerge" className="size-3.5" />}
            loading={act.isPending}
            title={concludeBlock ?? 'Concluir a pull request'}
            menuTitle="Opções de conclusão"
            onClick={() => setDialog(pr.autoCompleteSetBy ? 'autocomplete' : 'complete')}
            items={completeItems}
          />
        )}
        <MenuDropdown ariaLabel="Mais ações" title="Mais ações" icon={<AdoIcon name="More" className="size-4" />} className="px-2" loading={del.isPending} items={items} />
      </div>
      {err && <div className="max-w-xs text-[12px] text-fail-ink">{err}</div>}
      {active && concludeBlock && (
        <span className="max-w-[480px] truncate text-[12px] text-progress-ink" title={concludeBlock}>
          {concludeBlock}
        </span>
      )}
      {(dialog === 'complete' || dialog === 'autocomplete') && <CompleteDialog open onClose={() => setDialog(null)} org={org} project={project} pr={pr} mode={dialog} />}
      {(dialog === 'cherry' || dialog === 'revert') && <RefOperationDialog org={org} project={project} pr={pr} kind={dialog} onClose={() => setDialog(null)} />}
      {dialog === 'tag' && <AddTagDialog org={org} project={project} pr={pr} onClose={() => setDialog(null)} />}
    </div>
  )
}

/** Cherry-pick ou reversão da PR concluída: escolhe a branch de destino e o nome da nova branch. */
function RefOperationDialog({ org, project, pr, kind, onClose }: { org: string; project: string; pr: GitPullRequest; kind: 'cherry' | 'revert'; onClose: () => void }) {
  const repo = pr.repository.name
  const isCherry = kind === 'cherry'
  const branches = useRepoBranches(org, project, repo, true)
  const op = useRefOperation(org, project, pr, isCherry ? 'cherryPicks' : 'reverts')
  const [onto, setOnto] = useState(shortRef(pr.targetRefName))
  const [name, setName] = useState(`${isCherry ? 'cherry-pick' : 'revert'}/${pr.pullRequestId}-${shortRef(pr.sourceRefName).replace(/[^\w./-]/g, '-')}`)
  const [err, setErr] = useState<string | null>(null)
  const [started, setStarted] = useState(false)
  const names = (branches.data ?? []).map((b) => b.name.replace('refs/heads/', ''))
  const list = names.includes(onto) ? names : [onto, ...names]
  const createUrl = webUrl(org, `${seg(project)}/_git/${seg(repo)}/pullrequestcreate?sourceRef=${encodeURIComponent(name)}&targetRef=${encodeURIComponent(onto)}`)

  return (
    <Modal
      open
      onClose={onClose}
      title={isCherry ? 'Cherry-pick da pull request' : 'Reverter a pull request'}
      footer={
        started ? (
          <>
            <Button onClick={() => openExternal(createUrl)}>Criar pull request no portal</Button>
            <Button variant="primary" onClick={onClose}>
              Fechar
            </Button>
          </>
        ) : (
          <>
            <Button onClick={onClose}>Cancelar</Button>
            <Button
              variant="primary"
              loading={op.isPending}
              disabled={!name.trim() || !onto}
              onClick={() => {
                setErr(null)
                op.mutate({ onto, generated: name.trim() }, { onSuccess: () => setStarted(true), onError: (e) => setErr(errMsg(e)) })
              }}
            >
              {isCherry ? 'Fazer cherry-pick' : 'Reverter'}
            </Button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Branch de destino">
          <Select value={onto} onChange={(e) => setOnto(e.target.value)} disabled={started}>
            {list.map((b) => (              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Nome da nova branch" hint="A alteração é aplicada nesta branch nova, criada a partir do destino.">
          <Input value={name} onChange={(e) => setName(e.target.value)} disabled={started} />
        </Field>
        {started && <div className="text-[12px] text-done-ink">Operação iniciada. Quando a branch estiver pronta, abra a pull request para o destino.</div>}
        {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      </div>
    </Modal>
  )
}

function AddTagDialog({ org, project, pr, onClose }: { org: string; project: string; pr: GitPullRequest; onClose: () => void }) {
  const add = useAddLabel(org, project, pr)
  const [name, setName] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const submit = () => {
    if (!name.trim()) return
    setErr(null)
    add.mutate(name.trim(), { onSuccess: onClose, onError: (e) => setErr(errMsg(e)) })
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Adicionar tag"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" loading={add.isPending} disabled={!name.trim()} onClick={submit}>
            Adicionar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Tag">
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} placeholder="Nome da tag" />
        </Field>
        {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      </div>
    </Modal>
  )
}
