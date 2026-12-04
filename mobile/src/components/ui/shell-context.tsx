/**
 * State shared by the authenticated shell: bottom navigation visibility and
 * the account panel. Kept separate from the visual components so `kit` and
 * `navigation` can both consume it without a circular import.
 */

import { usePathname } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { useSession } from '@/features/auth/session';
import { space } from '@/constants/theme';

/** 8px top + 46px item + 8px bottom: `navigation.module.css:1,10` + `tokens.css:43-44`. */
export const bottomNavContentHeight = space[2] * 2 + 46;

const AUTH_ROUTES = ['/', '/login', '/registro', '/mfa', '/recuperar'];

function isAuthRoute(pathname: string): boolean {
  return AUTH_ROUTES.some((route) =>
    route === '/' ? pathname === '/' : pathname === route || pathname.startsWith(`${route}/`),
  );
}

type ShellValue = {
  hasBottomNav: boolean;
  accountMenuOpen: boolean;
  openAccountMenu: () => void;
  closeAccountMenu: () => void;
};

const defaultValue: ShellValue = {
  hasBottomNav: false,
  accountMenuOpen: false,
  openAccountMenu: () => undefined,
  closeAccountMenu: () => undefined,
};

const ShellContext = createContext<ShellValue>(defaultValue);

export function MobileShellProvider({ children }: { children: ReactNode }) {
  const { status } = useSession();
  const pathname = usePathname();
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  const hasBottomNav = status === 'authenticated' && !isAuthRoute(pathname);

  const closeAccountMenu = useCallback(() => setAccountMenuOpen(false), []);
  const openAccountMenu = useCallback(() => setAccountMenuOpen(true), []);

  useEffect(() => {
    // Route changes can come from the hardware back button, not only our links.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAccountMenuOpen(false);
  }, [pathname, hasBottomNav]);

  const value = useMemo<ShellValue>(
    () => ({ hasBottomNav, accountMenuOpen, openAccountMenu, closeAccountMenu }),
    [hasBottomNav, accountMenuOpen, openAccountMenu, closeAccountMenu],
  );

  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
}

export function useMobileShell(): ShellValue {
  return useContext(ShellContext);
}
