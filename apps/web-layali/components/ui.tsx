'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { dismiss, imageUrl, useConnection, useInbox, useLang, useToasts, type ApiError, type PushState } from '@tabliya/api-client';

/** The tabliya (a round table) with four dots around it, lit like a neon sign. */
export function Logo({ size = 36 }: { size?: number }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 100 100" role="img" aria-label="طبلية">
      <circle cx="50" cy="50" r="22" fill="none" stroke="var(--amber)" strokeWidth="7" />
      <g fill="var(--rose)"><circle cx="50" cy="12" r="8" /><circle cx="88" cy="50" r="8" /><circle cx="50" cy="88" r="8" /><circle cx="12" cy="50" r="8" /></g>
    </svg>
  );
}

export function LangButton() {
  const { t, toggle } = useLang();
  return <button className="ghost" onClick={toggle}>{t('language')}</button>;
}

export function Loading() {
  const { t } = useLang();
  return (
    <div className="void" role="status">
      <motion.span animate={{ opacity: [0.35, 1, 0.35] }} transition={{ repeat: Infinity, duration: 1.6 }}><Logo size={56} /></motion.span>
      <p>{t('loading')}</p>
    </div>
  );
}

export function Empty({ text }: { text?: string }) {
  const { t } = useLang();
  return (
    <div className="void">
      <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="var(--line)" strokeWidth="1.5" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.500 4 8 8 0 1 0 20 14.500Z" /></svg>
      <p>{text ?? t('empty')}</p>
    </div>
  );
}

export function Failed({ error, retry }: { error: ApiError; retry?: () => void }) {
  const { t, lang } = useLang();
  return (
    <div className="void" role="alert">
      <p className="void-title">{error.text(lang)}</p>
      {retry && <button className="ghost" onClick={retry}>{t('retry')}</button>}
    </div>
  );
}

/** A drawer that slides from the side on wide screens and takes the whole screen on phones. */
export function Panel({ open, onClose, title, children, footer, wide }: {
  open: boolean; onClose: () => void; title?: string; children: ReactNode; footer?: ReactNode; wide?: boolean;
}) {
  const { t, lang } = useLang();
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    window.addEventListener('keydown', key);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', key); document.body.style.overflow = ''; before?.focus?.(); };
  }, [open]);
  // The drawer sits at the inline end: left in Arabic, right in English.
  const from = lang === 'ar' ? '-100%' : '100%';
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="veil" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} onClick={onClose}>
          <motion.div ref={box} tabIndex={-1} className={`drawer${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}
            initial={{ x: from }} animate={{ x: 0 }} exit={{ x: from }} transition={{ duration: 0.25, ease: [0.2, 0.8, 0.2, 1] }} onClick={(e) => e.stopPropagation()}>
            <header className="drawer-head">
              <button className="round" onClick={onClose} aria-label={t('close')}>✕</button>
              <h2>{title}</h2>
            </header>
            <div className="drawer-body">{children}</div>
            {footer && <footer className="drawer-foot">{footer}</footer>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Stepper({ value, onChange, min = 1 }: { value: number; onChange: (n: number) => void; min?: number }) {
  return (
    <div className="counter">
      <button onClick={() => onChange(value - 1)} disabled={value <= min} aria-label="-">−</button>
      <output>{value}</output>
      <button onClick={() => onChange(value + 1)} aria-label="+">+</button>
    </div>
  );
}

export function Shot({ id, alt, className = '' }: { id: string | null; alt: string; className?: string }) {
  const src = imageUrl(id);
  return src
    ? <img className={`shot ${className}`} src={src} alt={alt} loading="lazy" />
    : <span className={`shot shot-none ${className}`} aria-hidden="true"><Logo size={34} /></span>;
}

export function Toaster() {
  const toasts = useToasts();
  return (
    <div className="flashes" aria-live="polite">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.button key={t.id} className={`flash ${t.kind}`} data-testid="toast" onClick={() => dismiss(t.id)}
            initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ duration: 0.18 }}>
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
      <button className="round" onClick={inbox.toggle} aria-label={t('notifications')} data-testid="bell">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 8H4c0-1 2-2 2-8" /><path d="M10 20a2 2 0 0 0 4 0" /></svg>
        {inbox.unread > 0 && <span className="pip">{inbox.unread}</span>}
      </button>
      <Panel open={inbox.open} onClose={inbox.close} title={t('notifications')}>
        {push?.state === 'off' && <button className="ghost" onClick={push.enable}>{t('enablePush')}</button>}
        {push?.state === 'on' && <p className="notice">✓ {t('pushOn')}</p>}
        {push?.state === 'denied' && <p className="notice">{t('pushDenied')}</p>}
        {push?.state === 'ios-install' && <p className="notice">{t('iosInstall')}</p>}
        {inbox.loading ? <Loading /> : !inbox.items.length ? <Empty text={t('noNotifications')} /> : (
          <ul className="feed">
            {inbox.items.map((n) => <li key={n.id} className={n.read ? '' : 'unread'}><span>{n.text}</span><time>{n.at}</time></li>)}
          </ul>
        )}
      </Panel>
    </>
  );
}

export function Offline() {
  const connected = useConnection();
  const { t } = useLang();
  return connected ? null : <div className="offline" role="status">{t('offline')}</div>;
}
