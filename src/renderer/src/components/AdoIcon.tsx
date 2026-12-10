import type { CSSProperties } from 'react'
import { clsx } from 'clsx'
import { ADO_ICONS, type AdoIconName } from './adoIconMap'

export type { AdoIconName }

/**
 * Ícone do Azure DevOps pelos mesmos nomes que o portal usa (iconName), desenhado com a fonte
 * Fluent UI System Icons que vem no pacote azure-devops-ui (MIT).
 */
export function AdoIcon({ name, size = 16, className, style, title }: { name: AdoIconName; size?: number; className?: string; style?: CSSProperties; title?: string }) {
  const [code, filled] = ADO_ICONS[name]
  return (
    <span
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      title={title}
      style={{ fontSize: size, width: size, height: size, ...style }}
      className={clsx('ado-icon', filled === 1 && 'ado-icon-filled', className)}
    >
      {String.fromCodePoint(code)}
    </span>
  )
}
