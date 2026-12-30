'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { dismiss, imageUrl, useConnection, useInbox, useLang, useToasts, type ApiError, type PushState } from '@tabliya/api-client';

/** The tabliya with four dots, drawn heavy like a fast-food sign. */
export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 100 100" role="img" aria-label="طبلية">
      <circle cx="50" cy="50" r="23" fill="var(--red)" stroke="var(--black)" strokeWidth="6" />
      <g fill="var(--black)"><circle cx="50" cy="11" r="10" /><circle cx="89" cy="50" r="10" /><circle cx="50" cy="89" r="10" /><circle cx="11" cy="50" r="10" /></g>
    </svg>
  );
}

export function LangButton() {
  const { t, toggle } = useLang();
  return <button className="key small" onClick={toggle}>{t('language')}</button>;
}

export function Loading() {
  const { t } = useLang();
  return (
    <div className="blank" role="status">
      <motion.span animate={{ y: [0, -12, 0] }} transition={{ repeat: Infinity, duration: 0.7 }}><Logo size={56} /></motion.span>
      <p>{t('loading')}</p>
    </div>
  );
}

export function Empty({ text }: { text?: string }) {
  const { t } = useLang();
  return <div className="blank"><div className="blank-mark" aria-hidden="true">0</div><p>{text ?? t('empty')}</p></div>;
}

export function Failed({ error, retry }: { error: ApiError; retry?: () => void }) {
  const { t, lang } = useLang();
  return (
    <div className="blank" role="alert">
      <p className="blank-title">{error.text(lang)}</p>
      {retry && <button className="key red" onClick={retry}>{t('retry')}</button>}
    </div>
  );
}

/** A block that punches up from the bottom. */
export function Modal({ open, onClose, title, children, footer, wide }: {
  open: boolean; onClose: () => void; title?: string; children: ReactNode; footer?: ReactNode; wide?: boolean;
}) {
  const { t } = useLang();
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
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="shade" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} onClick={onClose}>
          <motion.div ref={box} tabIndex={-1} className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}
            initial={{ y: 60, scale: 0.97 }} animate={{ y: 0, scale: 1 }} exit={{ y: 60 }} transition={{ duration: 0.18 }} onClick={(e) => e.stopPropagation()}>
            <header className="modal-head"><h2>{title}</h2><button className="square" onClick={onClose} aria-label={t('close')}>✕</button></header>
            <div className="modal-body">{children}</div>
            {footer && <footer className="modal-foot">{footer}</footer>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Stepper({ value, onChange, min = 1 }: { value: number; onChange: (n: number) => void; min?: number }) {
  return (
    <div className="qtybox">
      <button onClick={() => onChange(value - 1)} disabled={value <= min} aria-label="-">−</button>
      <output>{value}</output>
      <button onClick={() => onChange(value + 1)} aria-label="+">+</button>
    </div>
  );
}

export function Pic({ id, alt, className = '' }: { id: string | null; alt: string; className?: string }) {
  const src = imageUrl(id);
  return src
    ? <img className={`pic ${className}`} src={src} alt={alt} loading="lazy" />
    : <span className={`pic pic-none ${className}`} aria-hidden="true"><Logo size={34} /></span>;
}

export function Toaster() {
  const toasts = useToasts();
  return (
    <div className="shouts" aria-live="polite">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.button key={t.id} className={`shout ${t.kind}`} data-testid="toast" onClick={() => dismiss(t.id)}
            initial={{ y: -30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -30, opacity: 0 }} transition={{ duration: 0.16 }}>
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
      <button className="square" onClick={inbox.toggle} aria-label={t('notifications')} data-testid="bell">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 6-2 7-2 8h18c0-1-2-2-2-8a7 7 0 0 0-7-7Zm-3 17a3 3 0 0 0 6 0Z" /></svg>
        {inbox.unread > 0 && <span className="dot">{inbox.unread}</span>}
      </button>
      <Modal open={inbox.open} onClose={inbox.close} title={t('notifications')}>
        {push?.state === 'off' && <button className="key yellow" onClick={push.enable}>{t('enablePush')}</button>}
        {push?.state === 'on' && <p className="flag">✓ {t('pushOn')}</p>}
        {push?.state === 'denied' && <p className="flag">{t('pushDenied')}</p>}
        {push?.state === 'ios-install' && <p className="flag">{t('iosInstall')}</p>}
        {inbox.loading ? <Loading /> : !inbox.items.length ? <Empty text={t('noNotifications')} /> : (
          <ul className="news">{inbox.items.map((n) => <li key={n.id} className={n.read ? '' : 'unread'}><span>{n.text}</span><time>{n.at}</time></li>)}</ul>
        )}
      </Modal>
    </>
  );
}

export function Offline() {
  const connected = useConnection();
  const { t } = useLang();
  return connected ? null : <div className="offline" role="status">{t('offline')}</div>;
}
