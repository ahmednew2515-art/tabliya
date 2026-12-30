'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { dismiss, imageUrl, useConnection, useInbox, useLang, useToasts, type ApiError, type PushState } from '@tabliya/api-client';

/** A round table seen from above, with four seats. */
export function Logo({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label="طبلية">
      <circle cx="50" cy="50" r="24" fill="var(--saffron)" />
      <circle cx="50" cy="50" r="14" fill="none" stroke="var(--green)" strokeWidth="3" opacity="0.35" />
      {[[50, 12], [88, 50], [50, 88], [12, 50]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="9" fill="var(--tomato)" />)}
    </svg>
  );
}

export function LangButton() {
  const { t, toggle } = useLang();
  return <button className="chip" onClick={toggle} data-testid="lang">{t('language')}</button>;
}

export function Loading() {
  const { t } = useLang();
  return (
    <div className="state" role="status">
      <motion.span animate={{ rotate: 360 }} transition={{ repeat: Infinity, ease: 'linear', duration: 1.4 }} style={{ display: 'inline-flex' }}><Logo size={52} /></motion.span>
      <p>{t('loading')}</p>
    </div>
  );
}
export function Empty({ text, children }: { text?: string; children?: ReactNode }) {
  const { t } = useLang();
  return (
    <div className="state">
      <svg width="88" height="60" viewBox="0 0 88 60" aria-hidden="true"><ellipse cx="44" cy="40" rx="40" ry="14" fill="var(--line)" /><ellipse cx="44" cy="34" rx="30" ry="10" fill="var(--card)" stroke="var(--saffron)" strokeWidth="3" /></svg>
      <p>{text ?? t('empty')}</p>
      {children}
    </div>
  );
}
export function Failed({ error, retry }: { error: ApiError; retry?: () => void }) {
  const { t, lang } = useLang();
  return (
    <div className="state" role="alert">
      <p className="state-title">{error.text(lang)}</p>
      {retry && <button className="btn" onClick={retry}>{t('retry')}</button>}
    </div>
  );
}

/** Bottom sheet on phones, centred dialog on wide screens. */
export function Sheet({ open, onClose, title, children, footer, wide }: {
  open: boolean; onClose: () => void; title?: string; children: ReactNode; footer?: ReactNode; wide?: boolean;
}) {
  const { t } = useLang();
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    window.addEventListener('keydown', key);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', key); document.body.style.overflow = ''; before?.focus?.(); };
  }, [open]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} onClick={onClose}>
          <motion.div
            ref={panel} tabIndex={-1} className={`sheet${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 380, damping: 36 }}
            onClick={(e) => e.stopPropagation()}
          >
            <header className="sheet-head">
              <h2>{title}</h2>
              <button className="icon-btn" onClick={onClose} aria-label={t('close')}>✕</button>
            </header>
            <div className="sheet-body">{children}</div>
            {footer && <footer className="sheet-foot">{footer}</footer>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Stepper({ value, onChange, min = 1 }: { value: number; onChange: (n: number) => void; min?: number }) {
  return (
    <div className="stepper">
      <button onClick={() => onChange(value - 1)} disabled={value <= min} aria-label="-">−</button>
      <output>{value}</output>
      <button onClick={() => onChange(value + 1)} aria-label="+">+</button>
    </div>
  );
}

export function Dish({ id, alt, className = '' }: { id: string | null; alt: string; className?: string }) {
  const src = imageUrl(id);
  return src
    ? <img className={`dish ${className}`} src={src} alt={alt} loading="lazy" />
    : <span className={`dish dish-none ${className}`} aria-hidden="true"><Logo size={34} /></span>;
}

export function Toaster() {
  const toasts = useToasts();
  return (
    <div className="toasts" aria-live="polite">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.button key={t.id} className={`toast ${t.kind}`} data-testid="toast" onClick={() => dismiss(t.id)}
            initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} transition={{ duration: 0.2 }}>
            {t.text}
          </motion.button>
        ))}
      </AnimatePresence>
    </div>
  );
}

export function Bell({ base, token, screen, push }: {
  base: '' | '/session' | '/track'; token: string; screen?: string; push?: { state: PushState; enable: () => void };
}) {
  const inbox = useInbox(base, token, screen);
  const { t } = useLang();
  return (
    <>
      <button className="icon-btn bell" onClick={inbox.toggle} aria-label={t('notifications')} data-testid="bell">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 8H4c0-1 2-2 2-8" /><path d="M10 20a2 2 0 0 0 4 0" /></svg>
        {inbox.unread > 0 && <span className="badge">{inbox.unread}</span>}
      </button>
      <Sheet open={inbox.open} onClose={inbox.close} title={t('notifications')}>
        {push?.state === 'off' && <button className="btn block" onClick={push.enable}>{t('enablePush')}</button>}
        {push?.state === 'on' && <p className="hint">✓ {t('pushOn')}</p>}
        {push?.state === 'denied' && <p className="hint">{t('pushDenied')}</p>}
        {push?.state === 'ios-install' && <p className="hint">{t('iosInstall')}</p>}
        {inbox.loading ? <Loading /> : inbox.items.length === 0 ? <Empty text={t('noNotifications')} /> : (
          <ul className="notes">
            {inbox.items.map((n) => <li key={n.id} className={n.read ? '' : 'unread'}><span>{n.text}</span><time>{n.at}</time></li>)}
          </ul>
        )}
      </Sheet>
    </>
  );
}

export function Offline() {
  const connected = useConnection();
  const { t } = useLang();
  return connected ? null : <div className="offline" role="status">{t('offline')}</div>;
}
