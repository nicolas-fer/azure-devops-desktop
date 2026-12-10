// Faixa "você atualizou a branch X há N minutos" com o botão Criar pull request.
import { useState } from 'react'
import { formatDistanceToNow } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { Button, IconButton } from '@/components/ui'
import { AdoIcon } from '@/components/AdoIcon'
import type { RecentPush } from './prQueries'

const dismissedKey = 'devops-desktop:prlist:push-dismissed'

const readDismissed = (): string[] => {
  try {
    const v = JSON.parse(sessionStorage.getItem(dismissedKey) ?? '[]') as string[]
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

export function RecentPushBanner({ push, showRepo, onCreate }: { push: RecentPush | null | undefined; showRepo: boolean; onCreate: (p: RecentPush) => void }) {
  const [dismissed, setDismissed] = useState<string[]>(readDismissed)
  if (!push) return null
  const id = `${push.repo}/${push.branch}@${push.date.getTime()}`
  if (dismissed.includes(id)) return null
  const close = () => {
    const next = [...dismissed, id]
    setDismissed(next)
    try {
      sessionStorage.setItem(dismissedKey, JSON.stringify(next))
    } catch {
      /* ignora */
    }
  }
  return (
    <div role="status" className="flex items-center gap-3 border-b border-border bg-tint px-6 py-2 text-sm">
      <AdoIcon name="BranchPullRequest" size={16} className="shrink-0 text-link" />
      <span className="min-w-0 flex-1 truncate">
        Você atualizou a branch <span className="font-mono font-semibold">{push.branch}</span>
        {showRepo && <> em {push.repo}</>} há {formatDistanceToNow(push.date, { locale: ptBR })}.
      </span>
      <Button variant="primary" size="sm" onClick={() => onCreate(push)}>
        Criar pull request
      </Button>
      <IconButton title="Dispensar" onClick={close}>
        <AdoIcon name="Cancel" size={14} />
      </IconButton>
    </div>
  )
}
