// Peças comuns das seções do diálogo de configurações do quadro.
import type { ReactNode } from 'react'
import { Button } from '@/components/ui'
import type { BoardDetail } from './boardApi'

export interface SettingsCtx {
  org: string
  project: string
  team: string
  board: { id: string; name: string }
  detail?: BoardDetail
  /** Tipos de item do quadro (nível atual de backlog). */
  types: string[]
}

export function SaveBar({ onSave, saving, error, saved, disabled }: { onSave: () => void; saving: boolean; error?: string | null; saved?: boolean; disabled?: boolean }) {
  return (
    <div className="mt-4 flex items-center gap-3 border-t border-border pt-3">
      <Button variant="primary" loading={saving} disabled={disabled} onClick={onSave}>
        Salvar
      </Button>
      {saved && !saving && !error && <span className="text-[12px] text-done-ink">Salvo</span>}
      {error && <span className="text-[12px] text-fail-ink">{error}</span>}
    </div>
  )
}

export function SectionTitle({ title, hint }: { title: string; hint?: ReactNode }) {
  return (
    <div className="mb-3">
      <div className="narrow text-[15px] font-bold">{title}</div>
      {hint && <div className="text-[12px] text-muted">{hint}</div>}
    </div>
  )
}

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))
