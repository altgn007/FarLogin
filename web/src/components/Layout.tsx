import { Link, NavLink, Outlet } from 'react-router';
import { useAuth } from '../auth/useAuth';
import { Logo } from './Logo';

const navClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-3 py-1.5 text-sm transition ${
    isActive ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-100'
  }`;

export function Layout() {
  const { username, logout } = useAuth();

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-10 border-b border-zinc-800 bg-zinc-950/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:gap-6">
          <Link to="/">
            <Logo textClassName="hidden sm:inline" />
          </Link>
          <nav className="flex gap-1">
            <NavLink to="/" end className={navClass}>
              Devices
            </NavLink>
            <NavLink to="/sessions" className={navClass}>
              Sessions
            </NavLink>
            <NavLink to="/audit" className={navClass}>
              Audit
            </NavLink>
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="hidden text-zinc-400 sm:inline">{username}</span>
            <button
              onClick={logout}
              className="rounded-md border border-zinc-700 px-3 py-1 whitespace-nowrap text-zinc-300 transition hover:border-zinc-500 hover:text-zinc-100"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
