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
    <main className="page narrow stack">
      <div className="spread"><Logo size={64} /><LangButton /></div>
      <form className="panel" onSubmit={submit}>
        <h1>{t('staffLogin')}</h1>
        <label className="box">{t('email')}<input type="email" dir="ltr" required autoComplete="username" data-testid="login-email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="box">{t('password')}<input type="password" dir="ltr" required autoComplete="current-password" data-testid="login-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <button className="key red big" disabled={action.busy} data-testid="login-submit">{t('signIn')}</button>
      </form>
      {demo.data?.enabled && (
        <section className="stack">
          <p className="flag">{t('demoAccounts')}</p>
          <div className="picks">
            {ROLE_KEYS.map((r) => (
              <button key={r} className="pick" onClick={() => { setEmail(`${r.toLowerCase()}@lamma.demo`); setPassword('tabliya123'); }}>
                <b>{ROLE_NAMES[r][lang]}</b><small dir="ltr">{r.toLowerCase()}@lamma.demo</small>
              </button>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
