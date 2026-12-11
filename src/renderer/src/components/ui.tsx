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
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes
} from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { openExternal, type IdentityRef } from '@/lib/api'
import { useAvatarSrc } from '@/lib/avatar'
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
const enhancedSelects = new WeakSet<HTMLSelectElement>()

/**
 * Callback ref que prepara um <select> nativo para mostrar reticências no valor selecionado: insere, uma única vez por
 * elemento, <button><selectedcontent></selectedcontent></button> como primeiro filho (o Chromium copia para o
 * selectedcontent o texto da opção selecionada, e o index.css corta esse texto com text-overflow sem cobrir o chevron).
 * É feito pela DOM, não por JSX: o React acusa aninhamento inválido de button em select. Não mexe em select multiple
 * nem onde o select customizável (appearance: base-select) não existe. O componente Select já usa; telas que ainda
 * usam <select> cru podem passar `ref={enhanceSelect}`.
 */
export function enhanceSelect(el: HTMLSelectElement | null) {
  if (!el || el.multiple || enhancedSelects.has(el)) return
  if (typeof CSS === 'undefined' || !CSS.supports('appearance', 'base-select')) return
  enhancedSelects.add(el)
  const button = document.createElement('button')
  button.appendChild(document.createElement('selectedcontent'))
  el.prepend(button)
}

/**
 * Dropdown do portal (bolt-dropdown): continua um <select> nativo; a aparência (botão de 32px, chevron, lista em
 * callout) vem do select customizável do Chromium, nas regras de `select` e `::picker(select)` do index.css.
 */
export const Select = ({ className, children, ref, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { ref?: Ref<HTMLSelectElement> }) => {
  const setRef = useCallback(
    (el: HTMLSelectElement | null) => {
      enhanceSelect(el)
      if (typeof ref === 'function') ref(el)
      else if (ref) ref.current = el
    },
    [ref]
  )
  return (
    // Sem largura total por padrão: em barras de filtro fica do tamanho do conteúdo; dentro de Field estica pela coluna.
    <select {...rest} ref={setRef} className={clsx(!hasWidth(className) && 'w-auto max-w-80 min-w-32', className)}>
      {children}
    </select>
  )
}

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
    <div className={clsx('max-w-full min-w-0 px-6 pt-5', children ? 'pb-0' : 'pb-3')}>
      {breadcrumb && <div className="mb-1 flex min-w-0 flex-wrap items-center gap-x-2 text-[12px] text-muted">{breadcrumb}</div>}
      {/* A linha quebra: título e subtítulo mantêm o próprio texto até 50% da linha (só depois disso, reticências) e o
          bloco de ações desce para uma segunda linha, alinhado à direita, quando não cabe. */}
      <div className={clsx('flex min-h-8 max-w-full min-w-0 flex-wrap gap-x-3 gap-y-1', variant === 'entity' ? 'items-start' : 'items-center')}>
        {variant === 'entity' ? (
          <h1 className="max-w-full min-w-0 flex-[1_1_50%] text-xl font-semibold tracking-[-0.02em] text-balance">
            {idPrefix && <span className="narrow mr-2 font-normal text-muted">{idPrefix}</span>}
            {title}
          </h1>
        ) : (
          <h1 className="max-w-[50%] shrink-0 truncate text-xl font-semibold tracking-[-0.02em]">{title}</h1>
        )}
        {subtitle && <div className="max-w-[50%] shrink-0 truncate text-sm text-muted">{subtitle}</div>}
        {/* Toda ação direta tem 32px e texto de 14px, mesmo que o chamador passe size="sm" */}
        {actions && (
          <div className="ml-auto flex max-w-full min-w-0 flex-wrap items-center justify-end gap-2 [&>:is(button,a,select,input)]:h-8 [&>:is(button,a,select,input)]:text-sm">
            {actions}
          </div>
        )}
      </div>
      {/* As abas têm 8px de respiro lateral: o recuo alinha o texto da primeira com o título */}
      {children && <div className="mt-2 min-w-0 [&>[role=tablist]]:-mx-2">{children}</div>}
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
  const listRef = useRef<HTMLDivElement>(null)
  // A aba selecionada nunca fica cortada na borda da faixa rolável
  useEffect(() => {
    const list = listRef.current
    const sel = list?.querySelector<HTMLElement>('[role=tab][aria-selected=true]')
    if (!list || !sel) return
    const l = list.getBoundingClientRect()
    const s = sel.getBoundingClientRect()
    if (s.left < l.left) list.scrollLeft -= l.left - s.left
    else if (s.right > l.right) list.scrollLeft += s.right - l.right
  }, [value])
  return (
    // Quando as abas não cabem, a faixa rola na horizontal sem barra visível (a página não ganha rolagem)
    <div
      ref={listRef}
      role="tablist"
      // Inline: o scrollbar-width: thin do index.css (fora de camada) vence as utilidades do Tailwind
      style={{ scrollbarWidth: 'none' }}
      className={clsx('flex max-w-full min-w-0 overflow-x-auto overflow-y-hidden [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden', className)}
    >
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
    // min-w-0 max-w-full: nada dentro da faixa passa da largura dela (o que não cabe quebra de linha ou encolhe).
    // [:where(&)>*] mantém a especificidade zero: max-w-* que a tela puser num filho continua valendo.
    <div
      className={clsx(
        'mx-6 my-2 flex max-w-full min-w-0 flex-wrap items-center gap-y-1 [:where(&)>*]:max-w-full',
        variant === 'command' ? ['gap-x-1', commandBarButtonCls] : ['gap-x-2 rounded-md bg-fill p-2', filterBarFieldCls],
        className
      )}
    >
      <ToolbarContext.Provider value>{children}</ToolbarContext.Provider>
    </div>
  )
}

/** Diz aos filhos (Standings) que estão numa Toolbar. */
const ToolbarContext = createContext(false)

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

/**
 * Grupo de controles da Toolbar que não quebra por dentro (a quebra de linha acontece entre grupos). end empurra o grupo
 * para a direita. wrap deixa o grupo encolher e quebrar em várias linhas (flex-wrap, min-w-0); um grupo que contém
 * Standings já se comporta assim e ocupa a linha inteira.
 */
export function ToolbarGroup({ children, end, wrap, className }: { children: ReactNode; end?: boolean; wrap?: boolean; className?: string }) {
  return (
    <div
      className={clsx(
        'flex items-center gap-2',
        wrap
          ? 'max-w-full min-w-0 shrink flex-wrap'
          : 'shrink-0 flex-nowrap has-[>[data-standings]]:max-w-full has-[>[data-standings]]:min-w-0 has-[>[data-standings]]:shrink has-[>[data-standings]]:basis-full has-[>[data-standings]]:flex-wrap',
        end && 'ml-auto',
        className
      )}
    >
      {children}
    </div>
  )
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
  // Numa Toolbar ocupa a linha inteira e quebra em várias linhas, em vez de vazar da faixa
  const inToolbar = useContext(ToolbarContext)
  return (
    <div data-standings className={clsx('flex flex-wrap items-center gap-1.5', inToolbar && 'w-full max-w-full min-w-0 basis-full')}>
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
 * Foto da pessoa (identity.imageUrl ou imageUrl, buscada com o PAT). Sem foto, enquanto ela carrega ou se
 * falhar, mostra as iniciais.
 */
export function Avatar({ identity, name, size = 22, imageUrl }: { identity?: IdentityRef | null; name?: string; size?: number; imageUrl?: string | null }) {
  const [imgFailed, setImgFailed] = useState(false)
  const src = useAvatarSrc(identity, imageUrl)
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
  if (src && !imgFailed) {
    return (
      <img
        src={src}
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

/** Responsável de um card de work item: foto e nome; sem responsável, o boneco cinza e "Não atribuído". */
export function CardAssignee({ identity, size = 20 }: { identity?: IdentityRef | null; size?: number }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-[12px]">
      {identity ? (
        <Avatar identity={identity} size={size} />
      ) : (
        <span aria-hidden style={{ width: size, height: size }} className="inline-flex shrink-0 items-center justify-center rounded-full bg-fill-active">
          <AdoIcon name="Person" size={Math.round(size * 0.65)} />
        </span>
      )}
      <span className="truncate">{identity ? identity.displayName : 'Não atribuído'}</span>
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
      </div>    </div>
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

// Larguras são preferência, não mínimo: se a soma passa do contêiner as colunas encolhem na proporção até o mínimo de
// cada uma (só abaixo disso a tabela rola na horizontal); a sobra vai para a coluna flexível (texto principal).
const COLW_FLEX_PREF = 240
const COLW_FLEX_MIN = 120
// Coluna leading (seleção, expansão, ações): checkbox de 16px + padding horizontal de 12px de cada lado da célula
const COLW_LEADING_MIN = 40

export interface FitColumn {
  key: string
  /** Largura preferida em px (número) ou CSS (ex.: "30%", repassado como está). */
  width?: number | string
  /** Coluna que absorve a sobra (padrão: a primeira sem largura numérica, senão a de maior largura). */
  flex?: boolean
  /** Largura mínima em px antes de a tabela passar a rolar (padrão: 60% da preferida, no mínimo 48px). */
  minWidth?: number
  /** Coluna de seleção, expansão ou ações: nunca encolhe abaixo do necessário para um checkbox inteiro (veja COLW_LEADING_MIN). */
  leading?: boolean
}

/** A coluna que absorve a sobra: a marcada com flex, senão a primeira sem largura numérica, senão a de maior largura. */
function pickFlexKey(cols: FitColumn[]): string | undefined {
  return (
    cols.find((c) => c.flex)?.key ??
    cols.find((c) => typeof c.width !== 'number')?.key ??
    cols.reduce<{ key?: string; w: number }>((best, c) => ((c.width as number) > best.w ? { key: c.key, w: c.width as number } : best), { w: -1 }).key
  )
}

/**
 * Ajusta as larguras das colunas ao contêiner. Recebe as colunas, a largura útil do contêiner em px e, em options, as
 * larguras salvas (têm prioridade sobre as padrão), a coluna flexível e os px de colunas fora de cols (extraPx, ex.: ações).
 * Devolve o style do <table> (layout fixo, 100% e min-width = soma dos mínimos) e width(key) para o style de cada <th>:
 * número em px, o valor CSS original (ex.: "30%") ou undefined para a coluna flexível, que fica com o resto da linha.
 * Use nas tabelas montadas à parte quando não usarem o hook useResizableColumns (que já chama esta função).
 */
export function fitColumnWidths(
  cols: FitColumn[],
  containerWidth: number,
  options: { saved?: ColWidths; flexKey?: string; extraPx?: number } = {}
): { tableStyle: CSSProperties; width: (key: string) => number | string | undefined; minTotal: number } {
  const saved = options.saved ?? EMPTY_WIDTHS
  const extraPx = options.extraPx ?? 0
  const flexKey = options.flexKey ?? pickFlexKey(cols)
  const avail = Math.max(0, containerWidth - extraPx)
  const out: Record<string, number | string | undefined> = {}
  const items: { key: string; pref: number; min: number; flex: boolean }[] = []
  let reserved = 0 // colunas com largura CSS (%, px como texto): acompanham o contêiner sozinhas
  for (const c of cols) {
    const isFlex = c.key === flexKey
    let pref: number | undefined = saved[c.key] ?? (typeof c.width === 'number' ? c.width : undefined)
    if (pref === undefined && typeof c.width === 'string') {
      const m = /^(\d+(?:\.\d+)?)(%|px)$/.exec(c.width.trim())
      const est = m ? (m[2] === '%' ? (avail * parseFloat(m[1]!)) / 100 : parseFloat(m[1]!)) : undefined
      if (!isFlex) {
        out[c.key] = c.width
        reserved += est ?? 0
        continue
      }
      pref = est
    }
    const leading = isLeadingColumn(c)
    const p = leading ? Math.max(pref ?? COLW_FLEX_PREF, COLW_LEADING_MIN) : (pref ?? COLW_FLEX_PREF)
    let min = isFlex ? Math.min(p, c.minWidth ?? COLW_FLEX_MIN) : Math.min(p, c.minWidth ?? Math.max(COLW_MIN, Math.round(p * 0.6)))
    // Uma coluna leading nunca encolhe abaixo do necessário para o checkbox inteiro
    if (leading) min = Math.max(min, COLW_LEADING_MIN)
    items.push({ key: c.key, pref: p, min, flex: isFlex })
  }
  const room = avail - reserved
  const sumPref = items.reduce((s, i) => s + i.pref, 0)
  const sumMin = items.reduce((s, i) => s + i.min, 0)
  const t = room >= sumPref ? 1 : sumPref > sumMin ? Math.min(1, Math.max(0, (room - sumMin) / (sumPref - sumMin))) : 0
  for (const i of items) {
    // A flexível fica sem width: no layout fixo ela recebe o que sobra da linha (a soma dos pisos nunca passa do contêiner)
    out[i.key] = i.flex ? undefined : Math.floor(i.min + (i.pref - i.min) * t)
  }
  const minTotal = Math.ceil(sumMin + reserved + extraPx)
  return { tableStyle: { tableLayout: 'fixed', width: '100%', minWidth: minTotal }, width: (key) => out[key], minTotal }
}

/** Largura útil (sem padding nem barra de rolagem) do elemento. */
const contentWidth = (el: HTMLElement) => {
  const cs = getComputedStyle(el)
  return Math.floor(el.clientWidth - parseFloat(cs.paddingLeft || '0') - parseFloat(cs.paddingRight || '0'))
}

/**
 * Colunas redimensionáveis com largura persistida por tela (`persistKey`), compartilhada entre abas.
 * Use em tabelas próprias: aplique `tableStyle` no <table>, `width(key)` no style de cada <th>
 * (que precisa de `relative` e `data-col={key}`) e coloque `handle(key)` dentro do <th>.
 * Arrastar a alça ajusta; duplo clique restaura a largura original da coluna.
 * As larguras (salvas ou padrão) são preferência: a alça também mede o contêiner (o pai do <table>) e, se a soma passa
 * dele, as colunas encolhem na proporção até o mínimo de cada uma; a sobra vai para a coluna flexível (veja fitColumnWidths).
 * `fitRef` faz a mesma medição numa tabela sem alça: passe como ref de qualquer elemento dentro do <table>.
 */
export function useResizableColumns(persistKey: string, cols: FitColumn[], extraPx = 0) {
  const widths = useSyncExternalStore(subscribeColWidths, () => readColWidths(persistKey))
  const saved = (k: string): number | string | undefined => widths[k] ?? cols.find((c) => c.key === k)?.width
  const hasSaved = Object.keys(widths).length > 0
  // Coluna flexível: a que absorve a sobra quando o contêiner é maior que a soma das larguras (estável durante o arraste).
  const flexKey = pickFlexKey(cols)

  // Largura útil do contêiner da tabela (o pai do <table>), medida a partir da alça de redimensionar (ou de fitRef) e
  // acompanhada por ResizeObserver. Sem ela (primeira renderização, sem alça) vale o layout antigo.
  const [box, setBox] = useState<number | null>(null)
  const observed = useRef<{ el: HTMLElement; ro: ResizeObserver } | null>(null)
  const anchor = useRef<Element | null>(null)
  const fitRef = useCallback((from: Element | null) => {
    if (from) anchor.current = from
    const el = (from?.closest('table')?.parentElement ?? null) as HTMLElement | null
    if (!el || observed.current?.el === el) return
    observed.current?.ro.disconnect()
    const apply = (w: number) => setBox((b) => (b !== null && Math.abs(b - w) < 1 ? b : w))
    const ro = new ResizeObserver(() => apply(contentWidth(el)))
    ro.observe(el)
    observed.current = { el, ro }
    apply(contentWidth(el))
  }, [])
  useEffect(() => {
    // Reata a observação se o efeito foi desfeito e refeito (StrictMode) com a alça ainda na página
    if (anchor.current?.isConnected) fitRef(anchor.current)
    return () => {
      observed.current?.ro.disconnect()
      observed.current = null
    }
  }, [fitRef])

  // Medido o contêiner, as larguras (salvas ou padrão) são só preferência: se a soma passa do contêiner as colunas encolhem
  // na proporção até o mínimo de cada uma, e a sobra vai para a coluna flexível. Layout fixo com width 100%; a rolagem
  // horizontal só aparece abaixo da soma dos mínimos. `extraPx` (colunas fora de cols) entra uma única vez, como px fixos.
  const fit = box !== null && box > 0 ? fitColumnWidths(cols, box, { saved: widths, flexKey, extraPx }) : null
  // custom: layout fixo ativo (larguras salvas ou ajustadas ao contêiner); as telas usam para [&_td]:overflow-hidden.
  const custom = fit !== null || hasSaved
  // Sem medida e com larguras salvas a coluna flexível fica sem width (auto) e as demais, fixas.
  const width = (k: string): number | string | undefined => (fit ? fit.width(k) : hasSaved && k === flexKey ? undefined : saved(k))
  const legacyMin = cols.reduce((s, c) => {
    const w = saved(c.key)
    return s + (typeof w === 'number' ? w : COLW_MIN)
  }, extraPx)
  const tableStyle: CSSProperties | undefined = fit ? fit.tableStyle : hasSaved ? { tableLayout: 'fixed', width: '100%', minWidth: legacyMin } : undefined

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
    // Parte da largura que a coluna mostra agora (pode ser menor que a salva quando a tabela foi ajustada ao contêiner)
    const startW = Math.round(th.getBoundingClientRect().width)
    current[k] = startW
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
      ref={fitRef}
      onPointerDown={onPointerDown(k)}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => {
        e.stopPropagation()
        reset(k)
      }}
      className="absolute top-0 -right-1 [th:last-child>&]:right-0 z-[2] h-full w-2.5 cursor-col-resize touch-none select-none after:absolute after:inset-y-2 after:left-1 after:w-px after:bg-border hover:after:w-0.5 hover:after:bg-focus"
    />
  )

  return { tableStyle, width, handle, custom, fitRef }
}

// ---------------------------------------------------------------- Tabela

export interface Column<T> {
  key: string
  header: ReactNode
  render: (row: T) => ReactNode
  width?: number | string
  /** Coluna que absorve a sobra de largura (o texto principal; padrão: a primeira sem width numérica, senão a de maior width). */
  flex?: boolean
  /** Largura mínima em px antes de a tabela rolar na horizontal (padrão: 60% da largura preferida, no mínimo 48px). */
  minWidth?: number
  /**
   * Coluna de seleção (checkbox), de expansão ou de ações: não é "conteúdo real", então a bolinha de estado (zone) vai para
   * a primeira coluna que não é leading, e a coluna nunca encolhe abaixo do necessário para um checkbox inteiro. As chaves
   * select, selection, sel, check, checkbox, expand, expander, toggle, chevron, drag, handle, actions e more já contam
   * como leading sem precisar marcar; leading: false desfaz o reconhecimento pela chave.
   */
  leading?: boolean
  /**
   * O render da coluna posiciona a bolinha de estado com <RowZone /> (ex.: depois do recuo de árvore, logo antes do texto)
   * em vez de recebê-la no começo da célula.
   */
  zoneSlot?: boolean
  align?: 'left' | 'right' | 'center'
  className?: string
  /** Valor para ordenação ao clicar no cabeçalho. */
  sortValue?: (row: T) => string | number | null | undefined
}

const LEADING_KEYS = /^(select|selection|sel|check|checkbox|expand|expander|toggle|chevron|drag|handle|actions|more)$/i
function isLeadingColumn(c: { key: string; leading?: boolean }): boolean {
  return c.leading ?? LEADING_KEYS.test(c.key)
}

const RowZoneContext = createContext<Zone | null | undefined>(undefined)

/**
 * Posição da bolinha de estado da linha numa coluna com zoneSlot: use no render, depois do recuo de árvore e logo antes
 * do texto. Fora de uma célula de Table com zone (ou sem estado na linha) não renderiza nada.
 */
export function RowZone() {
  const zone = useContext(RowZoneContext)
  return zone ? <ZoneSquare zone={zone} /> : null
}

/**
 * Primeira célula de conteúdo real de uma Table com zone (depois das colunas de seleção e expansão): bolinha de estado
 * (se houver) logo antes do conteúdo. Com slot, quem renderiza a coluna a posiciona com <RowZone />.
 */
function ZoneCell({ zone, slot, children }: { zone: Zone | null | undefined; slot?: boolean; children: ReactNode }) {
  if (slot) return <RowZoneContext.Provider value={zone}>{children}</RowZoneContext.Provider>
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
 * por uma linha fina, bolinha de estado opcional (zone) na primeira célula de conteúdo real (depois das colunas de
 * seleção e expansão, logo antes do texto) e ordenação por clique. As larguras das colunas são preferência: se a soma
 * passa do contêiner elas encolhem na proporção até o mínimo de cada uma (só abaixo disso a tabela rola) e a sobra vai
 * para a coluna de texto principal (flex).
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
  /** Estado da linha: bolinha na primeira célula de conteúdo (depois de seleção e expansão), antes do texto; sem bolinha quando devolve undefined ou null. */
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
  // A bolinha de estado vai para a primeira coluna que não é de seleção, expansão ou ações
  const zoneCol = zone ? Math.max(0, columns.findIndex((c) => !isLeadingColumn(c))) : -1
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
                    {i === zoneCol && zone ? (
                      <ZoneCell zone={zone(r)} slot={c.zoneSlot}>
                        {c.render(r)}
                      </ZoneCell>
                    ) : (
                      c.render(r)
                    )}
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
