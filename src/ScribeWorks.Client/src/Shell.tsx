import { NavLink, Outlet } from 'react-router-dom';
import lockupDark from './assets/lockup-dark.svg';
import lockupLight from './assets/lockup-light.svg';
import { useAuthOptions } from './AuthOptionsContext';
import { AiAlertsBanner } from './components/AiAlertsBanner';
import { ShieldIcon } from './components/icons';
import { FindingsNotice } from './findings/FindingsNotice';
import { PersonMenu } from './PersonMenu';
import { useMe } from './SignInGate';
import { WebhookNotices } from './WebhookNotices';

const navClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-lg px-3 py-1.5 text-[15px] no-underline ${
    isActive ? 'bg-signal-soft font-bold text-ink' : 'font-semibold text-ink-muted hover:text-ink'
  }`;

// The layout every signed-in page renders inside: the top bar, then the routed page.
export function Shell() {
  const options = useAuthOptions();
  const me = useMe();
  const proxyName = options?.mode === 'proxy' ? options.proxy?.name : null;
  return (
    <>
      <header className="sticky top-0 z-10 border-b border-edge bg-panel">
        <div className="mx-auto flex w-full max-w-[1240px] items-center gap-6 px-6 py-2.5">
          <picture>
            <source media="(prefers-color-scheme: dark)" srcSet={lockupDark} />
            <img src={lockupLight} alt="ScribeWorks" className="h-6 w-auto" />
          </picture>
          <nav className="flex flex-1 gap-1" aria-label="Main">
            <NavLink to="/" end className={navClass}>
              Recordings
            </NavLink>
            <NavLink to="/settings" className={navClass}>
              Settings
            </NavLink>
          </nav>
          {proxyName && (
            <span
              data-testid="proxy-label"
              className="inline-flex items-center gap-1.5 rounded-full border border-edge px-2.5 py-1 text-xs font-semibold text-ink-muted"
            >
              <ShieldIcon size={14} data-testid="proxy-shield" />
              {proxyName}
            </span>
          )}
          <PersonMenu />
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1240px] px-6 py-6">
        {me?.isAdmin === true && <AiAlertsBanner />}
        <FindingsNotice />
        <WebhookNotices />
        <Outlet />
      </main>
    </>
  );
}
