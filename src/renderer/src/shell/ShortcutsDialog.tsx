import { Fragment } from 'react'
import { Button, Modal } from '@/components/ui'
import { SHORTCUT_GROUPS } from './shortcuts'

function Kbd({ children }: { children: string }) {
  return (
    <kbd className="narrow inline-flex h-5 min-w-5 items-center justify-center rounded-sm border border-border bg-surface-2 px-1 text-2xs font-semibold text-fg">
      {children}
    </kbd>
  )
}

/** Diálogo de atalhos de teclado (abre com "?" ou pelo menu Ajuda). */
export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Atalhos de teclado"
      width={520}
      footer={
        <Button variant="primary" onClick={onClose}>
          Fechar
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        {SHORTCUT_GROUPS.map((g) => (
          <section key={g.title}>
            <h3 className="colhead mb-1 border-b-2 border-rule-strong pb-1">{g.title}</h3>
            <ul>
              {g.items.map((it) => (
                <li key={it.label} className="flex min-h-8 items-center gap-3 border-b border-border py-1 text-sm">
                  <span className="min-w-0 flex-1">{it.label}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    {it.keys.map((combo, i) => (
                      <Fragment key={combo.join('+')}>
                        {i > 0 && <span className="text-2xs text-muted">ou</span>}
                        <span className="flex items-center gap-1">
                          {combo.map((k, j) => (
                            <Fragment key={k}>
                              {j > 0 && combo[0] === 'g' && <span className="text-2xs text-muted">depois</span>}
                              <Kbd>{k}</Kbd>
                            </Fragment>
                          ))}
                        </span>
                      </Fragment>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <p className="text-2xs text-muted">Os atalhos de uma tecla não disparam enquanto você digita em um campo de texto.</p>
      </div>
    </Modal>
  )
}
