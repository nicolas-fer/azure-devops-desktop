// Gatilho + painel flutuante genérico (base dos seletores).
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { AdoIcon } from '@/components/AdoIcon'
import { cx } from '@/components/ui'
import { useDismiss } from './Menu'

export function DropMenuShell({
  trigger,
  children,
  disabled,
  className,
  onOpenChange,
  invalid
}: {
  trigger: ReactNode
  children: (close: () => void) => ReactNode
  disabled?: boolean
  className?: string
  onOpenChange?: (open: boolean) => void
  invalid?: boolean
}) {
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  const ref = useDismiss(open, close)
  useEffect(() => onOpenChange?.(open), [open]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={ref} className={cx('relative min-w-0', className)}>
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cx(
          // Mesmo desenho do Select da base: 32px, sem borda, fundo bg-fill, hover bg-fill-hover, chevron à direita e valor com reticências
          'flex h-8 w-full min-w-0 items-center justify-between gap-1 rounded-sm border-0 bg-fill px-2 text-left text-sm text-fg hover:bg-fill-hover focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-border-color)] disabled:cursor-default disabled:bg-fill disabled:text-disabled',
          invalid && 'shadow-[inset_0_0_0_1px_var(--color-zone-fail)]'
        )}
      >
        <span className="min-w-0 flex-1 truncate">{trigger}</span>
        <AdoIcon name="ChevronDown" className="size-4 shrink-0" />
      </button>
      {open && <div className="absolute top-full left-0 z-40 mt-1 rounded-md bg-surface shadow-callout">{children(close)}</div>}
    </div>
  )
}