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
    <main className="page login">
      <form className="card stack" onSubmit={submit}>
        <div className="row between"><Logo size={56} /><LangButton /></div>
        <h1>{t('staffLogin')}</h1>
        <label className="field">{t('email')}<input type="email" dir="ltr" required autoComplete="username" data-testid="login-email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field">{t('password')}<input type="password" dir="ltr" required autoComplete="current-password" data-testid="login-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <button className="btn primary big" disabled={action.busy} data-testid="login-submit">{t('signIn')}</button>
      </form>
      {demo.data?.enabled && (
        <section className="stack demo-list" style={{ marginTop: 20 }}>
          <p className="muted">{t('demoAccounts')}</p>
          {ROLE_KEYS.map((r) => (
            <button key={r} className="choice" onClick={() => { setEmail(`${r.toLowerCase()}@lamma.demo`); setPassword('tabliya123'); }}>
              <span>{ROLE_NAMES[r][lang]}</span><span>{r.toLowerCase()}@lamma.demo</span>
            </button>
          ))}
        </section>
      )}
    </main>
  );
}
