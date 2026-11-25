/**
 * Authenticated shell: floating bottom bar with four destinations and the
 * account sheet. Destinations, labels and the role rule come from
 * frontend/src/components/student-nav.tsx:23,65-67.
 */

import { usePathname, useRouter } from 'expo-router';
import { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Fonts, glass, navigationSurface, radius, space, typeScale } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';

import { Icon, type IconName } from './Icon';
import { Divider, Notice } from './kit';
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

/** Backdrop of the web dialog (`frontend/src/components/ui/dialog.module.css:2`). */
const SCRIM = 'rgba(10, 12, 15, 0.42)';

export function MobileShell() {
  const { hasBottomNav, accountMenuOpen } = useMobileShell();
  if (!hasBottomNav) return null;

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <BottomNav />
      <AccountSheet key={accountMenuOpen ? 'open' : 'closed'} />
    </View>
  );
}

function BottomNav() {
  const pathname = usePathname();
  const router = useRouter();
  const theme = useTheme();
  const scheme = useColorScheme();
  const g = glass[scheme === 'dark' ? 'dark' : 'light'];
  const surface = navigationSurface[scheme === 'dark' ? 'dark' : 'light'];
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.bar,
        {
          bottom: Math.max(insets.bottom, 12),
          left: space[3],
          right: space[3],
          // Web uses --glass-navigation (.56) + backdrop-filter; native has neither.
          // This opaque derivation of existing tokens hides scrolled content.
          backgroundColor: surface,
          borderColor: theme.border,
          shadowColor: g.shadow,
          shadowOffset: { width: 0, height: 18 },
          shadowOpacity: 1,
          shadowRadius: 24,
          elevation: 18,
        },
      ]}>
      <View style={styles.group}>
        {MAIN_LINKS.map((link) => (
          <NavItem key={link.href} link={link} pathname={pathname} onPress={() => router.push(link.href)} />
        ))}
      </View>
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

function AccountSheet() {
  const router = useRouter();
  const theme = useTheme();
  const scheme = useColorScheme();
  const g = glass[scheme === 'dark' ? 'dark' : 'light'];
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { accountMenuOpen, closeAccountMenu } = useMobileShell();
  const { user, identity, signOut } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const admin = identity?.role === 'ADMIN' || identity?.role === 'SUPERADMIN';
  const bottomInset = Math.max(insets.bottom, 12);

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
    <Modal
      visible={accountMenuOpen}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={closeAccountMenu}>
      <View style={styles.sheetRoot}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cerrar menú de cuenta"
          onPress={closeAccountMenu}
          style={[StyleSheet.absoluteFill, { backgroundColor: SCRIM }]}
        />
        <View pointerEvents="box-none" style={[styles.sheetFrame, { marginBottom: bottomInset }]}>
          <View
            accessibilityViewIsModal
            accessibilityRole="menu"
            style={[
              styles.sheet,
              {
                backgroundColor: g.modal,
                borderColor: theme.control,
                shadowColor: g.shadow,
                maxHeight: Math.round(height - insets.top - bottomInset - 72),
              },
            ]}>
            <View style={[styles.grabber, { backgroundColor: theme.control }]} />
            <ScrollView
              style={styles.sheetScroll}
              contentContainerStyle={styles.sheetContent}
              showsVerticalScrollIndicator={false}
              bounces={false}>
              <View style={styles.identity}>
                <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
                  {user?.name ?? ''}
                </Text>
                <Text style={[styles.email, { color: theme.muted }]} numberOfLines={2}>
                  {user?.email ?? ''}
                </Text>
              </View>
              <Divider />
              <MenuRow icon="shield" label="Cuenta y seguridad" onPress={() => go('/seguridad')} />
              <MenuRow icon="sessions" label="Mis sesiones" onPress={() => go('/sesiones')} />
              <MenuRow icon="appearance" label="Apariencia" onPress={() => go('/configuracion/apariencia')} />
              {admin ? <MenuRow icon="admin" label="Administración" onPress={() => go('/administracion')} /> : null}
              <Divider />
              <PanelButton title={busy ? 'Cerrando…' : 'Cerrar sesión'} onPress={logout} disabled={busy} />
              {error ? <Notice tone="error">{error}</Notice> : null}
            </ScrollView>
          </View>
        </View>
      </View>
    </Modal>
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
  sheetRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetFrame: {
    width: '100%',
    paddingHorizontal: space[4],
  },
  sheet: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    borderWidth: 1,
    borderRadius: radius.panel,
    paddingTop: space[2],
    paddingHorizontal: space[4],
    paddingBottom: space[4],
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 1,
    shadowRadius: 24,
    elevation: 18,
  },
  grabber: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: space[2],
    opacity: 0.55,
  },
  sheetScroll: { flexShrink: 1 },
  sheetContent: { gap: space[2] },
  identity: { gap: space[1], paddingTop: space[1] },
  name: { fontFamily: Fonts.semibold, fontSize: 15 },
  email: { fontFamily: Fonts.regular, fontSize: 14, lineHeight: 20 },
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
  },
  panelButtonLabel: { fontFamily: Fonts.semibold, fontSize: 15 },
});
