import { Fragment } from 'react'
import { Button, Modal } from '@/components/ui'
import { SHORTCUT_GROUPS } from './shortcuts'

function Kbd({ children }: { children: string }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-sm bg-fill px-1.5 font-sans text-[12px] font-semibold text-fg">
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
            <h3 className="mb-1 text-base font-semibold">{g.title}</h3>
            <ul>
              {g.items.map((it) => (
                <li key={it.label} className="flex min-h-8 items-center gap-3 border-b border-grid-line py-1 text-sm">
                  <span className="min-w-0 flex-1">{it.label}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    {it.keys.map((combo, i) => (
                      <Fragment key={combo.join('+')}>
                        {i > 0 && <span className="text-[12px] text-muted">ou</span>}
                        <span className="flex items-center gap-1">
                          {combo.map((k, j) => (
                            <Fragment key={k}>
                              {j > 0 && combo[0] === 'g' && <span className="text-[12px] text-muted">depois</span>}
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
        <p className="text-[12px] text-muted">Os atalhos de uma tecla não disparam enquanto você digita em um campo de texto.</p>
      </div>
    </Modal>
  )
}
