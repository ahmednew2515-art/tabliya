'use client';
import { useEffect, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Live, useGate, useLang, usePush } from '@tabliya/api-client';
import { SCREENS, type Me, type Permission } from '@tabliya/contracts';
import { Bell, Empty, LangButton, Loading, Logo, Offline } from './ui';

const TITLES = { '/cashier': 'cashier', '/kitchen': 'kitchen', '/waiter': 'floor', '/driver': 'driver', '/admin': 'admin' } as const;

/** Guards a staff screen and lays it out: a rail beside the content, or a bar under it on phones. */
export function StaffScreen({ permission, screen, path, children }: {
  permission: Permission; screen?: 'cashier' | 'kitchen' | 'floor' | 'drivers'; path: keyof typeof TITLES; children: ReactNode;
}) {
  const gate = useGate(permission);
  const router = useRouter();
  const { t } = useLang();
  useEffect(() => { if (gate.state === 'anon') router.replace('/login'); }, [gate.state, router]);
  if (gate.state === 'loading' || gate.state === 'anon') return <Loading />;
  return (
    <Live auth={{ token: gate.token, screen }} sound={screen !== undefined}>
      <Shell me={gate.me!} token={gate.token!} screen={screen} path={path} logout={() => { gate.logout(); router.replace('/login'); }}>
        {gate.state === 'forbidden' ? <Empty text={t('forbidden')} /> : children}
      </Shell>
    </Live>
  );
}

function Shell({ me, token, screen, path, logout, children }: {
  me: Me; token: string; screen?: string; path: keyof typeof TITLES; logout: () => void; children: ReactNode;
}) {
  const { t, name } = useLang();
  const here = usePathname();
  const push = usePush(`/push${screen ? `?screen=${screen}` : ''}`, token);
  const links = SCREENS.filter((s) => me.permissions.includes(s.needs));
  return (
    <div className={`shell${links.length > 1 ? ' with-rail' : ''}`}>
      {links.length > 1 && (
        <nav className="rail">
          <Logo size={34} />
          {links.map((l) => <Link key={l.path} href={l.path} aria-current={here === l.path ? 'page' : undefined}>{t(TITLES[l.path])}</Link>)}
        </nav>
      )}
      <div className="work">
        <header className="bar">
          {links.length <= 1 && <Logo />}
          <div className="bar-title"><h1>{t(TITLES[path])}</h1><p>{name(me.restaurant)} · {me.name}</p></div>
          <Bell base="" token={token} screen={screen} push={push} />
          <LangButton />
          <button className="ghost" onClick={logout}>{t('signOut')}</button>
        </header>
        <Offline />
        {children}
      </div>
    </div>
  );
}
