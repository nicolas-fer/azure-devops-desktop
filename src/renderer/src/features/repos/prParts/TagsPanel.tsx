import { AdoIcon } from '@/components/AdoIcon'
// Painel de tags da PR: lista, adiciona e remove (labels).
import { useState } from 'react'
import { Badge, Button, Input, Section } from '@/components/ui'
import type { GitPullRequest } from '../repoApi'
import { errMsg, useAddLabel, useRemoveLabel } from './prApi'

export function TagsSection({ org, project, pr }: { org: string; project: string; pr: GitPullRequest }) {
  const add = useAddLabel(org, project, pr)
  const remove = useRemoveLabel(org, project, pr)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const labels = (pr.labels ?? []).filter((l) => l.active)
  const submit = () => {
    if (!name.trim()) return
    setErr(null)
    add.mutate(name.trim(), { onSuccess: () => { setName(''); setAdding(false) }, onError: (e) => setErr(errMsg(e)) })
  }
  return (
    <Section
      title="Tags"
      actions={
        <Button size="sm" variant="ghost" icon={<AdoIcon name="CalculatorAddition" className="size-3.5" />} onClick={() => setAdding((v) => !v)}>
          Adicionar
        </Button>
      }
    >
      <div className="flex flex-wrap items-center gap-1.5 p-3">
        {labels.length === 0 && !adding && <span className="text-[12px] text-muted">Nenhuma tag.</span>}
        {labels.map((l) => (
          <Badge key={l.id}>
            <span className="inline-flex items-center gap-1">
              {l.name}
              <button type="button" title={`Remover tag ${l.name}`} aria-label={`Remover tag ${l.name}`} className="text-muted hover:text-fg" onClick={() => remove.mutate(l.id, { onError: (e) => setErr(errMsg(e)) })}>
                <AdoIcon name="Cancel" className="size-3" />
              </button>
            </span>
          </Badge>
        ))}
        {adding && (
          <div className="flex w-full items-center gap-1.5">
            <Input autoFocus value={name} placeholder="Nome da tag" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
            <Button size="sm" variant="primary" loading={add.isPending} disabled={!name.trim()} onClick={submit}>
              Salvar
            </Button>
          </div>
        )}
      </div>
      {err && <div className="border-t border-border px-3 py-1.5 text-[12px] text-fail-ink">{err}</div>}
    </Section>
  )
}
