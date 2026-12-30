'use client';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useAction, useDemo, useLang, useStaff } from '@tabliya/api-client';
import { ROLE_KEYS, ROLE_NAMES } from '@tabliya/contracts';
import { LangButton, Logo } from '@/components/ui';

export default function Login() {
  const { login } = useStaff();
  const { t, lang } = useLang();
  const router = useRouter();
  const action = useAction();
  const demo = useDemo();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const home = await action.run(() => login(email, password));
    if (home) router.replace(home);
  };
  return (
    <main className="column door">
      <div className="line-row between"><Logo size={56} /><LangButton /></div>
      <h1>{t('staffLogin')}</h1>
      <form className="stack" onSubmit={submit}>
        <label className="input">{t('email')}<input type="email" dir="ltr" required autoComplete="username" data-testid="login-email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="input">{t('password')}<input type="password" dir="ltr" required autoComplete="current-password" data-testid="login-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <button className="cta" disabled={action.busy} data-testid="login-submit">{t('signIn')}</button>
      </form>
      {demo.data?.enabled && (
        <section className="stack">
          <p className="soft">{t('demoAccounts')}</p>
          <div className="roles">
            {ROLE_KEYS.map((r) => (
              <button key={r} className="option" onClick={() => { setEmail(`${r.toLowerCase()}@lamma.demo`); setPassword('tabliya123'); }}>
                <span>{ROLE_NAMES[r][lang]}</span><small dir="ltr">{r.toLowerCase()}@</small>
              </button>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
