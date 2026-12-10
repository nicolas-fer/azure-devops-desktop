import { FolderSearch, GitBranchPlus, GitCommitHorizontal } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
// Menu "…" do commit: copiar SHA, procurar arquivos, nova branch, criar tag, cherry-pick e reverter.
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ActionMenu, CreateTagDialog, NewBranchDialog, RefOperationDialog, copyText, useFilesLink } from './common'
import { commitVersion, type GitRepo } from '../repoApi'

export function CommitMenu({
  org,
  project,
  repo,
  commitId,
  defaultTarget
}: {
  org: string
  project: string
  repo: GitRepo
  commitId: string
  /** Branch sugerida como destino do cherry-pick/reversão. */
  defaultTarget: string
}) {
  const navigate = useNavigate()
  const filesLink = useFilesLink(repo.name)
  const [dlg, setDlg] = useState<'branch' | 'tag' | 'cherry-pick' | 'revert' | null>(null)
  const close = () => setDlg(null)
  return (
    <>
      <ActionMenu
        title="Mais ações do commit"
        items={[
          { key: 'sha', label: 'Copiar SHA completo', icon: <AdoIcon name="Copy" className="size-3.5" />, onClick: () => void copyText(commitId) },
          {
            key: 'files',
            label: 'Procurar arquivos',
            icon: <FolderSearch className="size-3.5" />,
            onClick: () => navigate(filesLink(commitVersion(commitId)))
          },
          { key: 'branch', label: 'Nova branch', icon: <GitBranchPlus className="size-3.5" />, divider: true, onClick: () => setDlg('branch') },
          { key: 'tag', label: 'Criar tag', icon: <AdoIcon name="Tag" className="size-3.5" />, onClick: () => setDlg('tag') },
          { key: 'cherry', label: 'Cherry-pick', icon: <GitCommitHorizontal className="size-3.5" />, divider: true, onClick: () => setDlg('cherry-pick') },
          { key: 'revert', label: 'Reverter', icon: <AdoIcon name="Undo" className="size-3.5" />, onClick: () => setDlg('revert') }
        ]}
      />
      {dlg === 'branch' && <NewBranchDialog open onClose={close} org={org} project={project} repo={repo.name} sha={commitId} />}
      {dlg === 'tag' && <CreateTagDialog open onClose={close} org={org} project={project} repo={repo.name} sha={commitId} />}
      {(dlg === 'cherry-pick' || dlg === 'revert') && (
        <RefOperationDialog open onClose={close} kind={dlg} org={org} project={project} repo={repo} sha={commitId} defaultTarget={defaultTarget} />
      )}
    </>
  )
}
