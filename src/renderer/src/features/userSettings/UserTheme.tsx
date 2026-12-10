import { Monitor, Moon, Sun } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { PageHeader, Section, cx } from '@/components/ui'
import { useTheme, type ThemePref } from '@/shell/theme'

const OPTIONS: { value: ThemePref; label: string; description: string; icon: LucideIcon }[] = [
  { value: 'light', label: 'Claro', description: 'Fundo de papel-jornal com texto escuro.', icon: Sun },
  { value: 'dark', label: 'Escuro', description: 'Fundo escuro com texto claro.', icon: Moon },
  { value: 'system', label: 'Sistema', description: 'Acompanha o tema do sistema operacional.', icon: Monitor }
]

/** Tema do app: vale na hora e fica salvo (localStorage), aplicado em <html data-theme>. */
export function UserTheme() {
  const [theme, setTheme] = useTheme()
  return (
    <>
      <PageHeader title="Tema" breadcrumb={<span>Configurações do usuário</span>} />
      <div className="flex max-w-3xl flex-col gap-4 p-6">
        <Section title="Aparência">
          <div role="radiogroup" aria-label="Tema" className="grid gap-3 p-3 sm:grid-cols-3">
            {OPTIONS.map((o) => {
              const Icon = o.icon
              const selected = theme === o.value
              return (
                <button
                  key={o.value}
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setTheme(o.value)}
                  className={cx(
                    'flex flex-col items-start gap-1 rounded-sm border p-3 text-left transition-colors hover:bg-surface-2',
                    selected ? 'border-rule-strong bg-surface-2 ring-1 ring-rule-strong' : 'border-border'
                  )}
                >
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <Icon className="size-4" />
                    {o.label}
                  </span>
                  <span className="text-2xs text-muted">{o.description}</span>
                </button>
              )
            })}
          </div>
        </Section>
      </div>
    </>
  )
}
