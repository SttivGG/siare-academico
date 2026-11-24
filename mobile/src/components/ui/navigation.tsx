/**
 * Authenticated shell: floating bottom bar with a real "Crear materia" action
 * in the centre, plus the account panel. Destinations, labels and the role
 * rule come from frontend/src/components/student-nav.tsx:23,65-67.
 */

import { usePathname, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Fonts, glass, radius, space, target, typeScale } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';

import { Icon, type IconName } from './Icon';
import { Notice } from './kit';
import { bottomNavContentHeight, useMobileShell } from './shell-context';

type Href = Parameters<ReturnType<typeof useRouter>['push']>[0];
type NavHref = Extract<Href, string>;
type NavLink = { href: NavHref; label: string; icon: IconName };

/** Web order from `student-nav.tsx:23`; Administración moves to the account panel. */
const MAIN_LINKS: NavLink[] = [
  { href: '/inicio', label: 'Inicio', icon: 'home' },
  { href: '/materias', label: 'Mis materias', icon: 'book' },
  { href: '/sesiones', label: 'Sesiones', icon: 'sessions' },
  { href: '/seguridad', label: 'Seguridad', icon: 'shield' },
];

function isActive(pathname: string, href: NavHref): boolean {
  return pathname === href || (href === '/materias' && pathname.startsWith('/materias/'));
}

export function MobileShell() {
  const { hasBottomNav, accountMenuOpen } = useMobileShell();
  if (!hasBottomNav) return null;

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <BottomNav />
      {accountMenuOpen ? <BottomPanel /> : null}
    </View>
  );
}

function BottomNav() {
  const pathname = usePathname();
  const router = useRouter();
  const theme = useTheme();
  const scheme = useColorScheme();
  const g = glass[scheme === 'dark' ? 'dark' : 'light'];
  const insets = useSafeAreaInsets();

  const left = MAIN_LINKS.slice(0, 2);
  const right = MAIN_LINKS.slice(2);

  return (
    <View
      style={[
        styles.bar,
        {
          bottom: Math.max(insets.bottom, 12),
          left: space[3],
          right: space[3],
          backgroundColor: g.navigation,
          borderColor: theme.border,
          shadowColor: g.shadow,
          shadowOffset: { width: 0, height: 18 },
          shadowOpacity: 1,
          shadowRadius: 24,
          elevation: 18,
        },
      ]}>
      <View style={styles.group}>{left.map((link) => <NavItem key={link.href} link={link} pathname={pathname} onPress={() => router.push(link.href)} />)}</View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Crear materia"
        onPress={() => router.push('/materias/nueva')}
        style={({ pressed }) => [
          styles.plus,
          {
            backgroundColor: pressed ? theme.brandHover : theme.brand,
            borderColor: theme.link,
          },
        ]}>
        <Text style={[styles.plusGlyph, { color: theme.onBrand }]}>+</Text>
      </Pressable>
      <View style={styles.group}>{right.map((link) => <NavItem key={link.href} link={link} pathname={pathname} onPress={() => router.push(link.href)} />)}</View>
    </View>
  );
}

function NavItem({ link, pathname, onPress }: { link: NavLink; pathname: string; onPress: () => void }) {
  const theme = useTheme();
  const active = isActive(pathname, link.href);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={link.label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.item,
        {
          backgroundColor: active ? theme.brand : pressed ? theme.hover : 'transparent',
        },
      ]}>
      {active ? <View pointerEvents="none" style={[styles.activeRail, { backgroundColor: theme.link }]} /> : null}
      <Icon name={link.icon} color={active ? theme.onBrand : theme.muted} />
      <Text
        numberOfLines={1}
        style={[styles.itemLabel, { color: active ? theme.onBrand : theme.muted }]}>
        {link.label}
      </Text>
    </Pressable>
  );
}

function BottomPanel() {
  const router = useRouter();
  const theme = useTheme();
  const scheme = useColorScheme();
  const g = glass[scheme === 'dark' ? 'dark' : 'light'];
  const insets = useSafeAreaInsets();
  const { closeAccountMenu } = useMobileShell();
  const { user, identity, signOut } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const admin = identity?.role === 'ADMIN' || identity?.role === 'SUPERADMIN';

  function go(href: NavHref) {
    closeAccountMenu();
    router.push(href);
  }

  async function logout() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await signOut();
      if (!result.revoked) {
        setError('No se pudo cerrar la sesión. Inténtalo de nuevo.');
        setBusy(false);
        return;
      }
      closeAccountMenu();
      router.replace('/login');
    } catch {
      setError('No se pudo cerrar la sesión. Inténtalo de nuevo.');
      setBusy(false);
    }
  }

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Cerrar menú de cuenta"
        onPress={closeAccountMenu}
        style={StyleSheet.absoluteFill}
      />
      <View
        style={[
          styles.panelWrap,
          {
            left: space[3],
            right: space[3],
            bottom: Math.max(insets.bottom, 12) + bottomNavContentHeight + space[2],
          },
        ]}>
        <View
          accessibilityRole="menu"
          style={[
            styles.panel,
            {
              backgroundColor: g.modal,
              borderColor: theme.control,
              shadowColor: g.shadow,
              shadowOffset: { width: 0, height: 18 },
              shadowOpacity: 1,
              shadowRadius: 24,
              elevation: 18,
            },
          ]}>
          <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
            {user?.name ?? ''}
          </Text>
          <Text style={[styles.email, { color: theme.muted }]} numberOfLines={1}>
            {user?.email ?? ''}
          </Text>
          <MenuRow icon="shield" label="Cuenta y seguridad" onPress={() => go('/seguridad')} />
          <MenuRow icon="sessions" label="Mis sesiones" onPress={() => go('/sesiones')} />
          <MenuRow icon="appearance" label="Apariencia" onPress={() => go('/configuracion/apariencia')} />
          {admin ? <MenuRow icon="admin" label="Administración" onPress={() => go('/administracion')} /> : null}
          <PanelButton title={busy ? 'Cerrando…' : 'Cerrar sesión'} onPress={logout} disabled={busy} />
          {error ? <Notice tone="error">{error}</Notice> : null}
        </View>
      </View>
    </View>
  );
}

function MenuRow({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="menuitem"
      onPress={onPress}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? theme.hover : 'transparent' }]}>
      <Icon name={icon} color={theme.text} />
      <Text style={[styles.rowLabel, { color: theme.text }]}>{label}</Text>
    </Pressable>
  );
}

function PanelButton({ title, onPress, disabled }: { title: string; onPress: () => void; disabled: boolean }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.panelButton,
        {
          backgroundColor: pressed && !disabled ? theme.selected : 'transparent',
          borderColor: pressed && !disabled ? theme.link : 'transparent',
        },
      ]}>
      <Text style={[styles.panelButtonLabel, { color: theme.muted }]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: bottomNavContentHeight,
    paddingVertical: space[2],
    paddingHorizontal: space[1],
    borderWidth: 1,
    borderRadius: radius.panel,
    zIndex: 20,
  },
  group: { flex: 1, flexDirection: 'row', justifyContent: 'space-around' },
  item: {
    minWidth: 64,
    minHeight: 46,
    borderRadius: radius.control,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    overflow: 'hidden',
    paddingHorizontal: space[1],
  },
  activeRail: { position: 'absolute', left: 0, top: 8, bottom: 8, width: 3 },
  itemLabel: { ...typeScale.small, textAlign: 'center' },
  plus: {
    width: target + space[2],
    height: target + space[2],
    marginTop: -space[5],
    borderRadius: (target + space[2]) / 2,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusGlyph: { fontFamily: Fonts.semibold, fontSize: 28, lineHeight: 32 },
  panelWrap: { position: 'absolute', zIndex: 30 },
  panel: {
    borderWidth: 1,
    borderRadius: 16,
    padding: space[4],
    gap: space[2],
    maxHeight: '80%',
  },
  name: { fontFamily: Fonts.semibold, fontSize: 14 },
  email: { fontFamily: Fonts.regular, fontSize: 12, marginBottom: space[2] },
  row: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2] + 2,
    borderRadius: radius.sm,
    paddingHorizontal: space[2],
  },
  rowLabel: { fontFamily: Fonts.medium, fontSize: 14 },
  panelButton: {
    minHeight: 46,
    borderRadius: radius.control,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space[2],
  },
  panelButtonLabel: { fontFamily: Fonts.semibold, fontSize: 15 },
});
