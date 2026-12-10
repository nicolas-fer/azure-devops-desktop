// Menu "…" do cabeçalho da página do pipeline.
import { useRef, useState } from 'react'
import { AdoIcon } from '@/components/AdoIcon'
import { IconButton } from '@/components/ui'
import type { BuildDefinition } from '../../types'
import { useDismiss, menuItemClass, menuPanelClass } from './menu'
import { BadgeModal, DeleteModal, RenameModal, SchedulesModal, SettingsModal } from './DefinitionDialogs'

type DialogKey = 'settings' | 'schedules' | 'badge' | 'rename' | 'delete'

const ITEMS: { key: DialogKey; label: string }[] = [
  { key: 'settings', label: 'Configurações' },
  { key: 'schedules', label: 'Execuções agendadas' },
  { key: 'badge', label: 'Selo de status' },
  { key: 'rename', label: 'Renomear ou mover' },
  { key: 'delete', label: 'Excluir' }
]

export function DefinitionMenu({ org, project, def }: { org: string; project: string; def: BuildDefinition }) {
  const ref = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [dialog, setDialog] = useState<DialogKey | null>(null)
  const close = () => setOpen(false)
  useDismiss(ref, open, close)

  const props = { org, project, def, onClose: () => setDialog(null) }
  return (
    <div ref={ref} className="relative">
      <IconButton title="Mais ações" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <AdoIcon name="More" className="size-4" />
      </IconButton>
      {open && (
        <div role="menu" className={menuPanelClass}>
          {ITEMS.map((it) => (
            <button
              key={it.key}
              type="button"
              role="menuitem"
              className={menuItemClass}
              onClick={() => {
                close()
                setDialog(it.key)
              }}
            >
              {it.label}
            </button>
          ))}
        </div>
      )}
      {dialog === 'settings' && <SettingsModal {...props} />}
      {dialog === 'schedules' && <SchedulesModal {...props} />}
      {dialog === 'badge' && <BadgeModal {...props} />}
      {dialog === 'rename' && <RenameModal {...props} />}
      {dialog === 'delete' && <DeleteModal {...props} />}
    </div>
  )
}
