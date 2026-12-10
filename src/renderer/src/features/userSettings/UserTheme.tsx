import { AdoIcon, type AdoIconName } from '@/components/AdoIcon'
import { PageHeader, Section, cx } from '@/components/ui'
import { useTheme, type ThemePref } from '@/shell/theme'

const OPTIONS: { value: ThemePref; label: string; description: string; icon: AdoIconName }[] = [
  { value: 'light', label: 'Claro', description: 'Fundo de papel-jornal com texto escuro.', icon: 'Sun' },
  { value: 'dark', label: 'Escuro', description: 'Fundo escuro com texto claro.', icon: 'Moon' },
  { value: 'system', label: 'Sistema', description: 'Acompanha o tema do sistema operacional.', icon: 'Desktop' }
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
              const selected = theme === o.value
              return (
                <button
                  key={o.value}
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setTheme(o.value)}
                  className={cx(
                    'flex flex-col items-start gap-1 rounded-sm border p-3 text-left transition-colors hover:bg-row-hover',
                    selected ? 'border-accent bg-tint ring-1 ring-accent' : 'border-border'
                  )}
                >
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <AdoIcon name={o.icon} size={16} />
                    {o.label}
                  </span>
                  <span className="text-[12px] text-muted">{o.description}</span>
                </button>
              )
            })}
          </div>
        </Section>
      </div>
    </>
  )
}
