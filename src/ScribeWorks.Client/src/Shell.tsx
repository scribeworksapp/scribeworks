import { NavLink, Outlet } from 'react-router-dom';
import lockupDark from './assets/lockup-dark.svg';
import lockupLight from './assets/lockup-light.svg';
import { useMe } from './SignInGate';

const navClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-lg px-2.5 py-1.5 text-[13.5px] font-semibold no-underline ${
    isActive ? 'bg-ground text-ink' : 'text-ink-muted hover:text-ink'
  }`;

// The layout every signed-in page renders inside: the top bar, then the routed page.
export function Shell() {
  const me = useMe();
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
          {/* TODO: person menu with sign-out */}
          <span className="flex items-center gap-2 text-[13px] text-ink-muted" data-testid="who">
            {me?.name}
          </span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1240px] px-6 py-6">
        <Outlet />
      </main>
    </>
  );
}
