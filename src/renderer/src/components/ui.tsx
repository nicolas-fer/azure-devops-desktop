// Componentes de UI compartilhados, no padrão do Azure DevOps (pacote azure-devops-ui).
// Use SEMPRE estes componentes nas features. Medidas do portal: controles de 32px, raio de 2px
// (4px em cards e menus, 6px em diálogos), corpo de 14px, azul de comunicação só para a ação
// primária e para o que está selecionado. Tokens em index.css; regras em DESIGN.md.
import { clsx } from 'clsx'
import { formatDistanceToNow, format } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { AdoIcon, type AdoIconName } from './AdoIcon'
import {
  Component,
  useEffect,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes
} from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { openExternal, type IdentityRef } from '@/lib/api'
import { zoneBg, type Zone } from '@/lib/zones'
import { useTabActive } from '@/tabs/context'

export { clsx as cx }
export type { Zone }

// ---------------------------------------------------------------- Botões e campos

type Variant = 'primary' | 'default' | 'ghost' | 'danger' | 'success'
const buttonVariant: Record<Variant, string> = {
  primary: 'bg-accent text-accent-fg hover:bg-accent-hover active:bg-accent-active disabled:bg-fill',
  // O portal não tem botão verde: aprovar e concluir são ações primárias
  success: 'bg-accent text-accent-fg hover:bg-accent-hover active:bg-accent-active disabled:bg-fill',
  default: 'bg-fill text-fg hover:bg-fill-hover active:bg-fill-active disabled:bg-fill',
  ghost: 'bg-transparent text-fg hover:bg-fill active:bg-fill-active disabled:bg-transparent',
  danger: 'bg-danger text-white hover:bg-danger-hover active:bg-danger-hover disabled:bg-fill'
}

/** Botão do portal (bolt-button): 32px, semibold, raio de 2px. "ghost" é o subtle do portal. */
export function Button({
  variant = 'default',
  size = 'md',
  loading,
  icon,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md'; loading?: boolean; icon?: ReactNode }) {
  return (
    <button
      {...rest}
      type={type}
      data-variant={variant}
      disabled={disabled || loading}
      className={clsx(
        'inline-flex shrink-0 items-center justify-center gap-2 rounded-sm border border-transparent font-semibold whitespace-nowrap transition-[background-color] duration-75 disabled:text-disabled',
        size === 'sm' ? 'h-7 px-2 text-[12px]' : 'h-8 px-3 text-sm',
        buttonVariant[variant],
        className
      )}
    >
      {loading ? <span className="ado-spinner size-3.5" /> : icon}
      {children}
    </button>
  )
}

/** Botão só com ícone (obrigatório passar title para acessibilidade). */
export function IconButton({ title, children, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { title: string }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      {...rest}
      className={clsx(
        'inline-flex size-8 shrink-0 items-center justify-center rounded-sm text-fg transition-[background-color] duration-75 hover:bg-fill active:bg-fill-active disabled:text-disabled disabled:hover:bg-transparent',
        className
      )}
    >
      {children}
    </button>
  )
}

// Campo de texto do portal (bolt-textfield): borda na cor do texto secundário, foco com halo azul
const fieldCls =
  'h-8 rounded-sm border border-field-border bg-field px-[11px] text-sm text-fg outline-none placeholder:text-muted focus:border-accent focus:shadow-[0_0_0_3px_var(--color-focus-halo),0_0_0_1px_var(--color-focus)] disabled:border-transparent disabled:bg-surface-2 disabled:text-disabled'

/** Largura total por padrão, salvo quando className já define uma largura (w-…). */
const hasWidth = (className?: string) => /(^|\s)(w-|flex-1)/.test(className ?? '')
const widthDefault = (className?: string) => !hasWidth(className) && 'w-full'

export const Input = ({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) => (
  <input {...rest} className={clsx(fieldCls, widthDefault(className), className)} />
)
export const Textarea = ({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea {...rest} className={clsx(fieldCls, widthDefault(className), 'h-auto min-h-20 py-1.5 leading-5', className)} />
)
/**
 * Dropdown do portal (bolt-dropdown): continua um <select> nativo; a aparência (botão de 32px, chevron, lista em
 * callout) vem do select customizável do Chromium, nas regras de `select` e `::picker(select)` do index.css.
 */
export const Select = ({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) => (
  // Sem largura total por padrão: em barras de filtro fica do tamanho do conteúdo; dentro de Field estica pela coluna.
  <select {...rest} className={clsx(!hasWidth(className) && 'w-auto max-w-80 min-w-32', className)}>
    {children}
  </select>
)

export function Field({ label, children, className, hint }: { label: string; children: ReactNode; className?: string; hint?: ReactNode }) {
  return (
    <label className={clsx('flex flex-col gap-1.5', className)}>
      <span className="text-sm font-semibold">{label}</span>
      {children}
      {hint && <span className="text-[12px] text-muted">{hint}</span>}
    </label>
  )
}

// ---------------------------------------------------------------- Estados de carregamento

/** Spinner do portal (bolt-spinner): anel fino com o arco azul. O tamanho vem de className (size-…). */
export const Spinner = ({ className }: { className?: string }) => <span role="status" aria-label="Carregando" className={clsx('ado-spinner size-4', className)} />

export function Loading({ label = 'Carregando…' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2.5 px-6 py-6 text-muted">
      <Spinner /> {label}
    </div>
  )
}

/** Mensagem em pt-BR com o problema e a saída, a partir do status HTTP do ADO. */
function errorCopy(error: unknown): { title: string; hint: string } {
  const status = (error as { status?: number })?.status
  if (status === 401) return { title: 'PAT recusado', hint: 'O token em AZURE_DEVOPS_EXT_PAT expirou ou é inválido. Gere outro e reinicie o app.' }
  if (status === 403) return { title: 'Sem permissão', hint: 'O PAT não tem o escopo necessário para este recurso. Ajuste os escopos do token.' }
  if (status === 404) return { title: 'Não encontrado', hint: 'O item não existe mais ou o nome mudou.' }
  if (status === 0) return { title: 'Sem conexão com o Azure DevOps', hint: 'Verifique a rede e tente de novo.' }
  if (status && status >= 500) return { title: 'O Azure DevOps falhou ao responder', hint: 'Costuma ser passageiro. Tente de novo em instantes.' }
  return { title: 'Não foi possível carregar', hint: 'A requisição foi recusada pelo servidor.' }
}

export function ErrorBox({
  error,
  className,
  onRetry,
  copy
}: {
  error: unknown
  className?: string
  onRetry?: () => void
  copy?: { title: string; hint: string }
}) {
  const msg = error instanceof Error ? error.message : String(error)
  const { title, hint } = copy ?? errorCopy(error)
  return (
    <div role="alert" className={clsx('mx-6 my-4 flex flex-wrap items-start gap-x-3 gap-y-2 rounded-md bg-danger-bg px-4 py-3', className)}>
      <AdoIcon name="ErrorBadge" className="mt-0.5 text-zone-fail" />
      <div className="min-w-[12rem] flex-1">
        <div className="font-semibold">{title}</div>
        <div className="break-words text-muted">{hint}</div>
        <details className="mt-1 text-[12px] text-muted">
          <summary className="cursor-pointer select-none">Detalhes técnicos</summary>
          <div className="mt-1 font-mono break-words">{msg}</div>
        </details>
      </div>
      {onRetry && <Button onClick={onRetry}>Tentar de novo</Button>}
    </div>
  )
}

/**
 * Contém erros de renderização de uma tela: sem isso o React desmonta a árvore inteira e a janela fica vazia.
 * Mudar `resetKey` (ex.: a rota) limpa o erro sem remontar a tela.
 */
export class ScreenBoundary extends Component<{ children: ReactNode; resetKey?: string }, { error: unknown }> {
  state: { error: unknown } = { error: null }

  static getDerivedStateFromError(error: unknown) {
    return { error }
  }

  componentDidUpdate(prev: { resetKey?: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error != null) this.setState({ error: null })
  }

  componentDidCatch(error: unknown) {
    console.error('Erro ao renderizar a tela:', error)
  }

  render() {
    if (this.state.error == null) return this.props.children
    return (
      <ErrorBox
        error={this.state.error}
        copy={{ title: 'Esta tela falhou ao abrir', hint: 'Um dado veio num formato inesperado. Tente de novo ou volte para a tela anterior.' }}
        onRetry={() => this.setState({ error: null })}
      />
    )
  }
}

/** Estado vazio (ZeroData do portal): texto principal em destaque e a explicação logo abaixo. */
export function Empty({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center text-muted">
      {icon}
      <div className="text-lg font-semibold text-fg">{title}</div>
      {children && <div className="max-w-[520px]">{children}</div>}
    </div>
  )
}

/** Renderiza loading/erro/vazio de uma query do TanStack e chama children com os dados. */
export function QueryView<T>({
  query,
  children,
  empty,
  emptyTitle = 'Nada por aqui'
}: {
  query: UseQueryResult<T>
  children: (data: T) => ReactNode
  empty?: (data: T) => boolean
  emptyTitle?: string
}) {
  if (query.isLoading) return <Loading />
  if (query.isError) return <ErrorBox error={query.error} onRetry={() => query.refetch()} />
  if (query.data === undefined) return null
  if (empty?.(query.data)) return <Empty title={emptyTitle} />
  return <>{children(query.data)}</>
}

// ---------------------------------------------------------------- Estrutura de página

/**
 * Cabeçalho da página (bolt-header): trilha opcional, título em title-m (21px semibold),
 * ações à direita e abas (children) logo abaixo. Fica direto sobre o fundo da página, sem faixa nem régua.
 */
export function PageHeader({
  title,
  subtitle,
  breadcrumb,
  actions,
  children,
  variant = 'page',
  idPrefix
}: {
  title: ReactNode
  subtitle?: ReactNode
  breadcrumb?: ReactNode
  actions?: ReactNode
  children?: ReactNode
  /** "page": título de seção. "entity": título longo de um item (quebra linha). */
  variant?: 'page' | 'entity'
  /** Prefixo de ID esmaecido (ex.: "!1287", "#4821") para variant="entity". */
  idPrefix?: ReactNode
}) {
  return (
    <div className={clsx('px-6 pt-5', children ? 'pb-0' : 'pb-3')}>
      {breadcrumb && <div className="mb-1 flex items-center gap-2 text-[12px] text-muted">{breadcrumb}</div>}
      <div className={clsx('flex min-h-8 gap-3', variant === 'entity' ? 'items-start' : 'items-center')}>
        {variant === 'entity' ? (
          <h1 className="min-w-0 text-xl font-semibold tracking-[-0.02em] text-balance">
            {idPrefix && <span className="narrow mr-2 font-normal text-muted">{idPrefix}</span>}
            {title}
          </h1>
        ) : (
          <h1 className="min-w-0 truncate text-xl font-semibold tracking-[-0.02em]">{title}</h1>
        )}
        {subtitle && <div className="min-w-0 truncate text-sm text-muted">{subtitle}</div>}
        <div className="flex-1" />
        {/* Toda ação direta tem 32px e texto de 14px, mesmo que o chamador passe size="sm" */}
        {actions && (
          <div className="flex shrink-0 items-center gap-2 [&>:is(button,a,select,input)]:h-8 [&>:is(button,a,select,input)]:text-sm">{actions}</div>
        )}
      </div>
      {/* As abas têm 8px de respiro lateral: o recuo alinha o texto da primeira com o título */}
      {children && <div className="mt-2 [&>[role=tablist]]:-mx-2">{children}</div>}
    </div>
  )
}

/** Abas (bolt-tabbar, controladas): 40px, a ativa em semibold com sublinhado azul de 2px. */
export function Tabs<K extends string>({
  tabs,
  value,
  onChange,
  className
}: {
  tabs: { key: K; label: ReactNode; count?: number }[]
  value: K
  onChange: (k: K) => void
  className?: string
}) {
  return (
    <div role="tablist" className={clsx('flex', className)}>
      {tabs.map((t) => {
        const selected = value === t.key
        return (
          <button key={t.key} role="tab" aria-selected={selected} onClick={() => onChange(t.key)} className="h-10 shrink-0 px-2 text-sm text-fg">
            <span className={clsx('flex h-full items-center border-b-2 pt-0.5', selected ? 'border-accent' : 'border-transparent')}>
              {/* A cópia invisível em semibold reserva a largura: a aba não "pula" ao ser selecionada */}
              <span className="grid">
                <span className={clsx('col-start-1 row-start-1', selected && 'font-semibold')}>{t.label}</span>
                <span aria-hidden className="invisible col-start-1 row-start-1 font-semibold">
                  {t.label}
                </span>
              </span>
              {t.count !== undefined && <span className="narrow ml-1.5 rounded-full bg-fill px-2 text-[12px] leading-5 font-semibold">{t.count}</span>}
            </span>
          </button>
        )
      })}
    </div>
  )
}

// Campos de texto e selects aninhados na barra de filtros: sem borda nem fundo próprios, 32px, raio de 2px.
// O foco mantém a borda azul e o anel de foco do fieldCls (o :focus tem mais especificidade que estas variantes).
const filterBarFieldCls =
  '[&_select]:h-8 [&_select]:rounded-sm [&_select]:border-transparent [&_select]:bg-transparent [&_select]:hover:bg-fill ' +
  '[&_input:not([type=checkbox]):not([type=radio])]:h-8 [&_input:not([type=checkbox]):not([type=radio])]:rounded-sm ' +
  '[&_input:not([type=checkbox]):not([type=radio])]:border-transparent [&_input:not([type=checkbox]):not([type=radio])]:bg-transparent ' +
  '[&_input:not([type=checkbox]):not([type=radio])]:hover:bg-fill'

/**
 * Classes do botão-gatilho de um dropdown de filtro dentro da Toolbar (vss-FilterBar): 32px, sem borda,
 * fundo transparente e hover neutro. Uso: <button className={clsx(filterTriggerCls, 'inline-flex items-center gap-1')}>.
 */
export const filterTriggerCls = 'h-8 px-2 rounded-sm border-0 bg-transparent text-sm text-fg hover:bg-fill'

// Barra de comandos do portal: o Button de variante default (data-variant="default") fica sutil, sem fundo, com hover neutro.
// O primário (azul), o perigo e o ghost não são afetados.
const commandBarButtonCls =
  '[&_button[data-variant=default]]:bg-transparent [&_button[data-variant=default]]:hover:bg-fill ' +
  '[&_button[data-variant=default]]:active:bg-fill-active [&_button[data-variant=default]]:disabled:bg-transparent'

/**
 * Barra do topo da lista, logo abaixo do cabeçalho. Duas variantes:
 * - "filter" (padrão): barra de filtros (vss-FilterBar), caixa de 4px de raio com preenchimento neutro. Input de texto
 *   e select aninhados ficam transparentes (sem borda), com hover neutro, e voltam à borda azul no foco.
 * - "command": barra de comandos do portal, sem faixa nem padding de faixa; Button default dentro dela é sutil.
 */
export function Toolbar({ children, className, variant = 'filter' }: { children: ReactNode; className?: string; variant?: 'filter' | 'command' }) {
  return (
    <div
      className={clsx(
        'mx-6 my-2 flex flex-wrap items-center gap-y-1',
        variant === 'command' ? ['gap-x-1', commandBarButtonCls] : ['gap-x-2 rounded-md bg-fill p-2', filterBarFieldCls],
        className
      )}
    >
      {children}
    </div>
  )
}

/**
 * Campo de palavra-chave da Toolbar: lupa à esquerda, flex-1 min-w-48, 32px, sem borda (hover neutro, foco com o anel do
 * campo). As props de input vão para o <input>; className vai para o contêiner (use para a largura).
 */
export function ToolbarSearch({ className, type = 'text', ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={clsx('relative flex h-8 min-w-48 flex-1 items-center', className)}>
      <AdoIcon name="Search" size={16} className="pointer-events-none absolute left-2 text-muted" />
      <input
        {...rest}
        type={type}
        className="h-8 w-full rounded-sm border border-transparent bg-transparent pr-2 pl-8 text-sm text-fg outline-none placeholder:text-muted hover:bg-fill focus:border-accent focus:shadow-[0_0_0_3px_var(--color-focus-halo),0_0_0_1px_var(--color-focus)]"
      />
    </label>
  )
}

/** Grupo de controles da Toolbar que não quebra por dentro (a quebra de linha acontece entre grupos). end empurra o grupo para a direita. */
export function ToolbarGroup({ children, end, className }: { children: ReactNode; end?: boolean; className?: string }) {
  return <div className={clsx('flex shrink-0 flex-nowrap items-center gap-2', end && 'ml-auto', className)}>{children}</div>
}

/** Card (bolt-card): superfície com raio de 4px e elevação, título em title-xs. Use em painéis e trilhos. */
export function Section({ title, actions, children, className }: { title: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={clsx('rounded-md bg-surface shadow-sm', className)}>
      <div className="flex min-h-10 items-center gap-2 px-3 pt-1">
        <span className="min-w-0 flex-1 truncate text-base font-semibold">{title}</span>
        {actions}
      </div>
      {children}
    </section>
  )
}

// ---------------------------------------------------------------- Estados

const statusIconByZone: Record<Zone, { name: AdoIconName; cls: string }> = {
  done: { name: 'StatusSuccess', cls: 'text-zone-done' },
  fail: { name: 'StatusFailed', cls: 'text-zone-fail' },
  review: { name: 'StatusWarning', cls: 'text-zone-review' },
  progress: { name: 'StatusRunning', cls: 'text-zone-progress' },
  new: { name: 'StatusQueued', cls: 'text-muted' },
  idle: { name: 'StatusCanceled', cls: 'text-muted' }
}

/**
 * Ícone de status do portal (sucesso, falha, aviso, em execução, na fila, cancelado) escolhido pela zona.
 * Uso: resultado de build/run, status de PR e de etapas; informe title para leitores de tela.
 */
export function StatusIcon({ zone, size = 16, title, className }: { zone: Zone; size?: number; title?: string; className?: string }) {
  const s = statusIconByZone[zone]
  return <AdoIcon name={s.name} size={size} title={title} className={clsx('shrink-0', s.cls, className)} />
}

/**
 * Barra vertical de 3px na borda esquerda de um card de work item (cards do quadro do portal), pintada com a cor
 * do tipo (string CSS, ex.: "#009ccc"). Sem cor usa bg-fill-active. Uso: primeiro filho de um card flex.
 */
export function TypeBar({ color }: { color?: string }) {
  return <span aria-hidden className={clsx('w-[3px] shrink-0 self-stretch', !color && 'bg-fill-active')} style={color ? { backgroundColor: color } : undefined} />
}

/** Bolinha de estado de 8px (o indicador de estado dos work items no portal). */
export const ZoneSquare = ({ zone, className }: { zone: Zone | 'mine'; className?: string }) => (
  <span aria-hidden className={clsx('inline-block size-2 shrink-0 rounded-full', zone === 'mine' ? 'bg-accent' : zoneBg[zone], className)} />
)

/** Rótulo de estado: bolinha colorida + texto na cor normal, como a coluna State do portal. */
export function StateLabel({ zone, children, icon, className }: { zone: Zone; children: ReactNode; icon?: ReactNode; className?: string }) {
  return (
    <span className={clsx('inline-flex items-center gap-1.5 text-[12px] whitespace-nowrap text-fg', className)}>
      {icon ?? <ZoneSquare zone={zone} />}
      {children}
    </span>
  )
}

/**
 * Contadores por estado em pills (bolt-pill). Clicar num contador chama onSelect(key);
 * o ativo fica com o preenchimento azul claro de seleção.
 */
export function Standings<K extends string>({
  items,
  value,
  onSelect
}: {
  items: { key: K; label: string; zone: Zone; count: number }[]
  value?: K | null
  onSelect?: (key: K | null) => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {items.map((it) => (
        <button
          key={it.key}
          type="button"
          aria-pressed={value === it.key}
          onClick={() => onSelect?.(value === it.key ? null : it.key)}
          className={clsx(
            'inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-[12px] whitespace-nowrap transition-[background-color] duration-75',
            value === it.key ? 'bg-tint font-semibold' : 'bg-fill hover:bg-fill-hover'
          )}
        >
          <ZoneSquare zone={it.zone} />
          {it.label}
          <b className="narrow font-semibold">{it.count}</b>
        </button>
      ))}
    </div>
  )
}

/** Filtro "atribuídos a mim": pill que liga e desliga, com o preenchimento azul claro quando ativo. */
export function MineToggle({ active, onChange, label = 'Atribuídos a mim', count }: { active: boolean; onChange: (v: boolean) => void; label?: string; count?: number }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => onChange(!active)}
      className={clsx(
        'inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-[12px] whitespace-nowrap transition-[background-color] duration-75',
        active ? 'border-transparent bg-tint font-semibold' : 'border-rule-strong hover:bg-fill'
      )}
    >
      <AdoIcon name="Contact" size={12} />
      {label}
      {count !== undefined && <span className="narrow font-semibold">{count}</span>}
    </button>
  )
}

/** Pill neutra (tags de work item, labels). Estados usam StateLabel, não Badge. */
export function Badge({ children, tone = 'default', className }: { children: ReactNode; tone?: 'default' | 'danger'; className?: string }) {
  return (
    <span
      className={clsx(
        'inline-flex h-5 items-center rounded-full px-2 text-[12px] whitespace-nowrap',
        tone === 'danger' ? 'bg-danger-bg text-fail-ink' : 'bg-fill text-fg',
        className
      )}
    >
      {children}
    </span>
  )
}

/** Trecho de código inline (branch, caminho, hash). */
export const Code = ({ children, className }: { children: ReactNode; className?: string }) => (
  <span className={clsx('rounded-sm bg-fill px-1.5 font-mono text-[12px] whitespace-nowrap', className)}>{children}</span>
)

// ---------------------------------------------------------------- Pessoas e datas

const avatarPalette = ['#3E7C6B', '#8A5A2B', '#4B5FA8', '#9C3D5A', '#5B7A2E', '#2D6E8A', '#6B6B3A', '#A0522D']

/**
 * Avatar com iniciais (as imagens do ADO exigem auth). Com imageUrl mostra a foto; se ela falhar ao carregar,
 * volta para as iniciais.
 */
export function Avatar({ identity, name, size = 22, imageUrl }: { identity?: IdentityRef | null; name?: string; size?: number; imageUrl?: string | null }) {
  const [imgFailed, setImgFailed] = useState(false)
  const n = identity?.displayName ?? name ?? '?'
  const initials = n
    .replace(/[<[(].*$/, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('')
  let h = 0
  for (const c of n) h = (h * 31 + c.charCodeAt(0)) >>> 0
  if (imageUrl && !imgFailed) {
    return (
      <img
        src={imageUrl}
        alt=""
        title={n}
        width={size}
        height={size}
        style={{ width: size, height: size }}
        className="shrink-0 rounded-full object-cover"
        onError={() => setImgFailed(true)}
      />
    )
  }
  return (
    <span
      title={n}
      style={{ width: size, height: size, fontSize: Math.max(9, size * 0.42), background: avatarPalette[h % avatarPalette.length] }}
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white"
    >
      {initials || '?'}
    </span>
  )
}

/** Pessoa do portal (persona): avatar redondo + nome em uma linha (reticências) + linha secundária opcional. */
export function Persona({ name, secondary, size = 24, imageUrl }: { name: string; secondary?: ReactNode; size?: number; imageUrl?: string | null }) {
  return (
    <span className="inline-flex max-w-full min-w-0 items-center gap-2">
      <Avatar name={name} size={size} imageUrl={imageUrl} />
      <span className="flex min-w-0 flex-col">
        <span className="truncate">{name}</span>
        {secondary && <span className="truncate text-[12px] leading-4 text-muted">{secondary}</span>}
      </span>
    </span>
  )
}

export function Person({ identity, size = 20 }: { identity?: IdentityRef | null; size?: number }) {
  if (!identity) return <span className="text-muted">Não atribuído</span>
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <Avatar identity={identity} size={size} />
      <span className="truncate">{identity.displayName}</span>
    </span>
  )
}

export function TimeAgo({ date }: { date?: string | Date | null }) {
  if (!date) return null
  const d = new Date(date)
  if (isNaN(d.getTime())) return null
  return <span title={format(d, 'dd/MM/yyyy HH:mm')}>{formatDistanceToNow(d, { addSuffix: true, locale: ptBR })}</span>
}

export const formatDate = (date?: string | Date | null, pattern = 'dd/MM/yyyy HH:mm') => (date ? format(new Date(date), pattern) : '')

/** Duração legível: "4m 31s", "1h 02m". */
export function formatDuration(start?: string | null, end?: string | null): string {
  if (!start) return ''
  const ms = (end ? new Date(end) : new Date()).getTime() - new Date(start).getTime()
  if (ms < 0 || isNaN(ms)) return ''
  const s = Math.round(ms / 1000)
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, '0')}s`
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`
}

// ---------------------------------------------------------------- Sobreposições

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  width = 560
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  footer?: ReactNode
  width?: number
}) {
  // Abas escondidas continuam montadas: só a aba visível responde ao Esc
  const tabActive = useTabActive()
  useEffect(() => {
    if (!open || !tabActive) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose, tabActive])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        style={{ width }}
        className="flex max-h-[90vh] max-w-[95vw] flex-col overflow-hidden rounded-lg bg-surface shadow-xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pt-4 pr-3 pb-3 pl-5">
          <div className="min-w-0 pt-0.5 text-xl font-semibold tracking-[-0.02em]">{title}</div>
          <IconButton title="Fechar" onClick={onClose}>
            <AdoIcon name="Cancel" />
          </IconButton>
        </div>
        <div className="flex-1 overflow-auto px-5 pb-5">{children}</div>
        {footer && <div className="flex justify-end gap-2 px-5 py-4">{footer}</div>}
      </div>
    </div>
  )
}

/** Painel lateral deslizante (detalhe de item sem sair da lista). */
export function SidePanel({
  open,
  onClose,
  title,
  actions,
  children,
  width = 760
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  actions?: ReactNode
  children: ReactNode
  width?: number
}) {
  // Abas escondidas continuam montadas: só a aba visível responde ao Esc
  const tabActive = useTabActive()
  useEffect(() => {
    if (!open || !tabActive) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose, tabActive])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-overlay" onMouseDown={onClose}>
      <div
        style={{ width }}
        className="flex h-full max-w-[95vw] animate-[slidein_160ms_cubic-bezier(0.215,0.61,0.355,1)] flex-col bg-surface shadow-xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 py-3 pr-3 pl-5">
          <div className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</div>
          {actions}
          <IconButton title="Fechar" onClick={onClose}>
            <AdoIcon name="Cancel" />
          </IconButton>
        </div>
        <div className="flex-1 overflow-auto">{children}</div>
      </div>
      <style>{'@keyframes slidein{from{transform:translateX(16px);opacity:.6}to{transform:none;opacity:1}}'}</style>
    </div>
  )
}

// ---------------------------------------------------------------- Larguras de coluna redimensionáveis
//
// Larguras ficam salvas por tela (persistKey) no localStorage e num cache em memória com assinantes:
// como todas as abas vivem na mesma janela, ajustar uma coluna numa aba atualiza as outras na hora.

const COLW_PREFIX = 'devops-desktop:colw:'
const COLW_MIN = 48
type ColWidths = Readonly<Record<string, number>>
const colwCache = new Map<string, ColWidths>()
const colwListeners = new Set<() => void>()
const EMPTY_WIDTHS: ColWidths = Object.freeze({})

function readColWidths(key: string): ColWidths {
  let v = colwCache.get(key)
  if (!v) {
    try {
      const raw = localStorage.getItem(COLW_PREFIX + key)
      v = raw ? (JSON.parse(raw) as ColWidths) : EMPTY_WIDTHS
    } catch {
      v = EMPTY_WIDTHS
    }
    colwCache.set(key, v)
  }
  return v
}

function writeColWidths(key: string, next: ColWidths, persist: boolean) {
  colwCache.set(key, next)
  if (persist) {
    try {
      if (Object.keys(next).length) localStorage.setItem(COLW_PREFIX + key, JSON.stringify(next))
      else localStorage.removeItem(COLW_PREFIX + key)
    } catch {
      /* sem armazenamento: a largura vale só nesta sessão */
    }
  }
  colwListeners.forEach((l) => l())
}

const subscribeColWidths = (l: () => void) => {
  colwListeners.add(l)
  return () => colwListeners.delete(l)
}

/**
 * Colunas redimensionáveis com largura persistida por tela (`persistKey`), compartilhada entre abas.
 * Use em tabelas próprias: aplique `tableStyle` no <table>, `width(key)` no style de cada <th>
 * (que precisa de `relative` e `data-col={key}`) e coloque `handle(key)` dentro do <th>.
 * Arrastar a alça ajusta; duplo clique restaura a largura original da coluna.
 */
export function useResizableColumns(persistKey: string, cols: { key: string; width?: number | string; flex?: boolean }[], extraPx = 0) {
  const widths = useSyncExternalStore(subscribeColWidths, () => readColWidths(persistKey))
  const saved = (k: string): number | string | undefined => widths[k] ?? cols.find((c) => c.key === k)?.width
  const custom = Object.keys(widths).length > 0
  // Coluna flexível: a que absorve a sobra quando o contêiner é maior que a soma das larguras. É a marcada com flex,
  // senão a primeira sem largura padrão, senão a de maior largura padrão (estável durante o arraste).
  const flexKey =
    cols.find((c) => c.flex)?.key ??
    cols.find((c) => typeof c.width !== 'number')?.key ??
    cols.reduce<{ key?: string; w: number }>((best, c) => ((c.width as number) > best.w ? { key: c.key, w: c.width as number } : best), { w: -1 }).key
  // Com larguras salvas a coluna flexível fica sem width (auto) e as demais, fixas.
  const width = (k: string): number | string | undefined => (custom && k === flexKey ? undefined : saved(k))
  // Largura mínima: a soma das larguras (a flexível conta com a sua), mais as colunas extras fora de cols.
  const minTotal = cols.reduce((s, c) => {
    const w = saved(c.key)
    return s + (typeof w === 'number' ? w : COLW_MIN)
  }, extraPx)
  // Com larguras salvas a tabela passa a layout fixo com width 100% e min-width igual à soma: a sobra vai para a coluna
  // flexível e a rolagem horizontal só aparece quando o contêiner for menor que a soma.
  const tableStyle: CSSProperties | undefined = custom ? { tableLayout: 'fixed', width: '100%', minWidth: minTotal } : undefined

  const onPointerDown = (k: string) => (e: ReactPointerEvent<HTMLSpanElement>) => {
    e.preventDefault()
    e.stopPropagation()
    const th = e.currentTarget.closest('th')
    if (!th) return
    // Congela as colunas de largura definida pela medida atual, para nenhuma "pular" quando o layout virar fixo
    const current = { ...readColWidths(persistKey) }
    th.parentElement?.querySelectorAll<HTMLTableCellElement>('th[data-col]').forEach((cell) => {
      const key = cell.dataset.col!
      const def = cols.find((c) => c.key === key)?.width
      // A coluna flexível não congela (continua absorvendo a sobra), a não ser que seja a que está sendo arrastada
      if (current[key] === undefined && (key === k || (def !== undefined && key !== flexKey))) current[key] = Math.round(cell.getBoundingClientRect().width)
    })
    writeColWidths(persistKey, current, false)
    const startX = e.clientX
    const startW = current[k]!
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    // Ouve na janela inteira: o ponteiro sai da alça (e até da tabela) durante o arraste
    const move = (ev: PointerEvent) =>
      writeColWidths(persistKey, { ...readColWidths(persistKey), [k]: Math.max(COLW_MIN, Math.round(startW + ev.clientX - startX)) }, false)
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      window.removeEventListener('blur', up)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
      writeColWidths(persistKey, readColWidths(persistKey), true)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    window.addEventListener('blur', up)
  }

  const reset = (k: string) => {
    const next = { ...readColWidths(persistKey) }
    delete next[k]
    // Se só restaram colunas que já tinham largura padrão igual à salva, volta ao layout original
    const meaningful = Object.entries(next).filter(([key, v]) => cols.find((c) => c.key === key)?.width !== v)
    writeColWidths(persistKey, meaningful.length ? next : EMPTY_WIDTHS, true)
  }

  const handle = (k: string) => (
    <span
      role="separator"
      aria-orientation="vertical"
      aria-label="Redimensionar coluna"
      title="Arraste para redimensionar · duplo clique restaura"
      onPointerDown={onPointerDown(k)}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => {
        e.stopPropagation()
        reset(k)
      }}
      className="absolute top-0 -right-1 z-[2] h-full w-2.5 cursor-col-resize touch-none select-none after:absolute after:inset-y-2 after:left-1 after:w-px after:bg-border hover:after:w-0.5 hover:after:bg-focus"
    />
  )

  return { tableStyle, width, handle, custom }
}

// ---------------------------------------------------------------- Tabela

export interface Column<T> {
  key: string
  header: ReactNode
  render: (row: T) => ReactNode
  width?: number | string
  /** Coluna que absorve a sobra de largura quando há larguras salvas (padrão: a primeira sem width, senão a de maior width). */
  flex?: boolean
  align?: 'left' | 'right' | 'center'
  className?: string
  /** Valor para ordenação ao clicar no cabeçalho. */
  sortValue?: (row: T) => string | number | null | undefined
}

/** Primeira célula de uma Table com zone: bolinha de estado (se houver) antes do conteúdo. */
function ZoneCell({ zone, children }: { zone: Zone | null | undefined; children: ReactNode }) {
  if (!zone) return <>{children}</>
  return (
    <span className="flex min-w-0 items-center gap-2">
      <ZoneSquare zone={zone} />
      <span className="min-w-0 flex-1">{children}</span>
    </span>
  )
}

/**
 * Tabela do portal (bolt-table): cabeçalho em body-s semibold secundário, linhas de 40px separadas
 * por uma linha fina, bolinha de estado opcional (zone) dentro da primeira célula, antes do conteúdo, e ordenação por clique.
 */
export function Table<T>({
  rows,
  columns,
  rowKey,
  onRowClick,
  zone,
  sort,
  onSortChange,
  selectedKey,
  className,
  rowClassName,
  persistKey
}: {
  rows: T[]
  columns: Column<T>[]
  rowKey: (r: T) => string | number
  onRowClick?: (r: T) => void
  /** Estado da linha: bolinha na primeira célula, antes do conteúdo; sem bolinha quando devolve undefined ou null. */
  zone?: (r: T) => Zone | null | undefined
  mine?: (r: T) => boolean
  sort?: { key: string; dir: 'asc' | 'desc' } | null
  onSortChange?: (s: { key: string; dir: 'asc' | 'desc' }) => void
  selectedKey?: string | number | null
  className?: string
  rowClassName?: (r: T) => string | undefined
  /** Chave da tela para salvar as larguras das colunas (ex.: "pipelines.runs"). Sem ela, deriva das colunas. */
  persistKey?: string
}) {
  const resize = useResizableColumns(persistKey ?? `auto:${columns.map((c) => c.key).join('|')}`, columns)
  let shown = rows
  const sortCol = sort && columns.find((c) => c.key === sort.key)
  if (sortCol?.sortValue) {
    const sv = sortCol.sortValue
    shown = [...rows].sort((a, b) => {
      const va = sv(a) ?? ''
      const vb = sv(b) ?? ''
      const r = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'pt-BR', { numeric: true })
      return sort!.dir === 'asc' ? r : -r
    })
  }
  return (
    <div className={clsx('overflow-auto bg-surface', className)}>
      <table className={clsx('w-full border-collapse text-sm', resize.custom && '[&_td]:overflow-hidden')} style={resize.tableStyle}>
        <thead className="sticky top-0 z-[1] bg-surface">
          <tr className="border-b border-grid-line">
            {columns.map((c) => {
              const active = sort?.key === c.key
              return (
                <th
                  key={c.key}
                  data-col={c.key}
                  style={{ width: resize.width(c.key) }}
                  className={clsx(
                    'colhead relative h-10 overflow-visible px-3',
                    c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left'
                  )}
                >
                  {c.sortValue && onSortChange ? (
                    <button
                      type="button"
                      className={clsx('-mx-1.5 inline-flex items-center gap-1 rounded-sm px-1.5 py-1 font-semibold hover:bg-row-hover hover:text-fg', active && 'text-fg')}
                      onClick={() => onSortChange({ key: c.key, dir: active && sort!.dir === 'asc' ? 'desc' : 'asc' })}
                    >
                      {c.header}
                      {active && <AdoIcon name={sort!.dir === 'asc' ? 'SortUp' : 'SortDown'} size={12} />}
                    </button>
                  ) : (
                    c.header
                  )}
                  {resize.handle(c.key)}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => {
            const k = rowKey(r)
            return (
              <tr
                key={k}
                onClick={onRowClick ? () => onRowClick(r) : undefined}
                className={clsx(
                  'h-10 border-b border-grid-line transition-colors duration-75',
                  onRowClick && 'cursor-pointer',
                  selectedKey === k ? 'bg-row-selected' : onRowClick && 'hover:bg-row-hover',
                  rowClassName?.(r)
                )}
              >
                {columns.map((c, i) => (
                  <td
                    key={c.key}
                    className={clsx('px-3 py-1 align-middle', c.align === 'right' && 'text-right', c.align === 'center' && 'text-center', c.className)}
                  >
                    {i === 0 && zone ? <ZoneCell zone={zone(r)}>{c.render(r)}</ZoneCell> : c.render(r)}
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** Célula de ID (#1234, !1287): números alinhados, em cor secundária como no portal. */
export const IdCell = ({ children, className }: { children: ReactNode; className?: string }) => (
  <span className={clsx('narrow whitespace-nowrap text-muted', className)}>{children}</span>
)

// ---------------------------------------------------------------- Conteúdo rico

/** Markdown com GFM. Links abrem no navegador padrão. */
export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={clsx('prose-ado', className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => (
            <a
              href={href}
              onClick={(e) => {
                e.preventDefault()
                if (href) openExternal(href)
              }}
            >
              {children}
            </a>
          )
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  )
}

/** HTML vindo do ADO (descrições de work item etc.). Sanitização básica. */
export function Html({ html, className }: { html?: string | null; className?: string }) {
  if (!html) return null
  const clean = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son\w+="[^"]*"/gi, '')
    .replace(/\son\w+='[^']*'/gi, '')
    .replace(/javascript:/gi, '')
    // Estilos inline do editor do ADO (fundos cinza, cores fixas) brigam com o tema; a tipografia vem de .prose-ado
    .replace(/\s(style|bgcolor|color|background)="[^"]*"/gi, '')
    .replace(/\s(style|bgcolor|color|background)='[^']*'/gi, '')
  return (
    <div
      className={clsx('prose-ado', className)}
      onClick={(e) => {
        const a = (e.target as HTMLElement).closest('a')
        if (a?.href) {
          e.preventDefault()
          openExternal(a.href)
        }
      }}
      dangerouslySetInnerHTML={{ __html: clean }}
    />
  )
}

export function ExternalButton({ url, label = 'Abrir no navegador' }: { url: string; label?: string }) {
  return (
    <Button variant="ghost" size="sm" icon={<AdoIcon name="NavigateExternalInline" size={14} />} onClick={() => openExternal(url)}>
      {label}
    </Button>
  )
}
