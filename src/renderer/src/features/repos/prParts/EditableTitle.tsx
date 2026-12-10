import { Check } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
// Título da pull request editável (PATCH title), como no portal.
import { useState } from 'react'
import { Input } from '@/components/ui'
import { ado } from '@/lib/api'
import { useRepoMutation, type GitPullRequest } from '../repoApi'
import { patchPrReq } from '../prData'
import { errMsg } from './prApi'

export function EditableTitle({ org, project, pr }: { org: string; project: string; pr: GitPullRequest }) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(pr.title)
  const [err, setErr] = useState<string | null>(null)
  const save = useRepoMutation(org, project, (title: string) => ado({ org, ...patchPrReq(project, pr.repository.name, pr.pullRequestId, { title }) }))
  const editable = pr.status === 'active'

  const commit = () => {
    const title = value.trim()
    if (!title || title === pr.title) {
      setEditing(false)
      return
    }
    setErr(null)
    save.mutate(title, { onSuccess: () => setEditing(false), onError: (e) => setErr(errMsg(e)) })
  }

  if (!editing) {
    return (
      <span className="group inline-flex min-w-0 items-center gap-1.5">
        <span className="truncate">{pr.title}</span>
        {editable && (
          <button
            type="button"
            title="Editar título"
            aria-label="Editar título"
            className="text-muted opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-fg"
            onClick={() => {
              setValue(pr.title)
              setEditing(true)
            }}
          >
            <AdoIcon name="Edit" className="size-3.5" />
          </button>
        )}
      </span>
    )
  }
  return (
    <span className="inline-flex min-w-0 flex-1 items-center gap-1.5">
      <Input
        autoFocus
        className="min-w-80 flex-1"
        value={value}
        disabled={save.isPending}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
          if (e.key === 'Escape') setEditing(false)
        }}
      />
      <button type="button" title="Salvar título" aria-label="Salvar título" className="text-muted hover:text-fg" onClick={commit}>
        <Check className="size-4" />
      </button>
      <button type="button" title="Cancelar" aria-label="Cancelar" className="text-muted hover:text-fg" onClick={() => setEditing(false)}>
        <AdoIcon name="Cancel" className="size-4" />
      </button>
      {err && <span className="text-[12px] text-fail-ink">{err}</span>}
    </span>
  )
}
