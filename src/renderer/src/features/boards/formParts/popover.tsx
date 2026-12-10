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
          'flex h-7 w-full min-w-0 items-center justify-between gap-1 rounded-sm border border-field-border bg-field px-2 text-left text-sm outline-none focus:border-accent focus:shadow-[0_0_0_3px_var(--color-focus-halo),0_0_0_1px_var(--color-focus)] disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-disabled',
          invalid ? 'border-zone-fail' : 'border-border'
        )}
      >
        <span className="min-w-0 flex-1 truncate">{trigger}</span>
        {!disabled && <AdoIcon name="ChevronDown" className="size-3.5 shrink-0 text-muted" />}
      </button>
      {open && <div className="absolute top-full left-0 z-40 mt-1 rounded-md bg-surface shadow-callout">{children(close)}</div>}
    </div>
  )
}