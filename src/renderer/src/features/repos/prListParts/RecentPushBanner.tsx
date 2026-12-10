// Faixa "você atualizou a branch X há N minutos" com o botão Criar pull request.
import { useState } from 'react'
import { GitPullRequestArrow, X } from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { Button, IconButton } from '@/components/ui'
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
    <div role="status" className="flex items-center gap-3 border-b border-mine-line bg-mine-bg px-6 py-2 text-sm">
      <GitPullRequestArrow className="size-4 shrink-0 text-mine-ink" />
      <span className="min-w-0 flex-1 truncate">
        Você atualizou a branch <span className="font-mono font-semibold">{push.branch}</span>
        {showRepo && <> em {push.repo}</>} há {formatDistanceToNow(push.date, { locale: ptBR })}.
      </span>
      <Button variant="primary" size="sm" onClick={() => onCreate(push)}>
        Criar pull request
      </Button>
      <IconButton title="Dispensar" onClick={close}>
        <X className="size-3.5" />
      </IconButton>
    </div>
  )
}
