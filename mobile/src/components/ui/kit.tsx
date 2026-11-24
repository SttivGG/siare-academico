/**
 * Minimal shared visual primitives.
 *
 * Colors come from `@/constants/theme`, which mirrors
 * frontend/src/styles/tokens.css and frontend/src/app/globals.css. The Web
 * blur is intentionally omitted; the exact glass colors and alphas remain.
 */

import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Fonts, glass, pastel, radius, scene, sceneGradient, space, target, typeScale } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';

import { Icon, type IconName } from './Icon';
import { bottomNavContentHeight, useMobileShell } from './shell-context';

/** Web `body::before`: study-background.webp under the neutral scene gradient. */
export function SceneBackground() {
  const scheme = useColorScheme();
  const colors = scene[scheme === 'dark' ? 'dark' : 'light'];

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Image
        source={require('@/assets/images/study-background.webp')}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
      />
      <LinearGradient
        colors={[colors.start, colors.middle, colors.end]}
        locations={sceneGradient.locations}
        start={sceneGradient.start}
        end={sceneGradient.end}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

export function Screen({
  children,
  scroll = true,
  scrollEnabled = true,
}: {
  children: ReactNode;
  scroll?: boolean;
  scrollEnabled?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { hasBottomNav } = useMobileShell();
  const padding: ViewStyle = {
    paddingTop: insets.top + space[4],
    paddingBottom: hasBottomNav
      ? Math.max(insets.bottom, 12) + bottomNavContentHeight + space[4]
      : insets.bottom + space[6],
    paddingHorizontal: space[4],
  };

  if (!scroll) return <View style={[styles.screen, padding]}>{children}</View>;

  return (
    <ScrollView
      scrollEnabled={scrollEnabled}
      style={styles.screen}
      contentContainerStyle={[{ flexGrow: 1, gap: space[4] }, padding]}
      keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

type IconButtonVariant = 'plain' | 'brand';

/** Circular header/action control. The web uses 12px corners; the circle is a structural choice. */
export function IconButton({
  name,
  label,
  onPress,
  variant = 'plain',
  size = target,
  rotate = 0,
}: {
  name: IconName;
  label: string;
  onPress: () => void;
  variant?: IconButtonVariant;
  size?: number;
  rotate?: number;
}) {
  const theme = useTheme();
  const palette =
    variant === 'brand'
      ? { background: theme.brand, border: theme.link, color: theme.onBrand }
      : { background: 'transparent', border: theme.border, color: theme.text };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.iconButton,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: pressed
            ? variant === 'brand'
              ? theme.brandHover
              : theme.hover
            : palette.background,
          borderColor: palette.border,
        },
      ]}>
      <Icon name={name} color={palette.color} rotate={rotate} />
    </Pressable>
  );
}

/** Root Stack hides the native header; this mirrors the web glass header. */
export function AppHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  const router = useRouter();
  const theme = useTheme();
  const scheme = useColorScheme();
  const g = glass[scheme === 'dark' ? 'dark' : 'light'];
  const { hasBottomNav, openAccountMenu } = useMobileShell();
  const { status } = useSession();

  return (
    <View
      style={[
        styles.appHeader,
        {
          backgroundColor: g.navigation,
          borderColor: theme.border,
          shadowColor: g.shadow,
          shadowOffset: { width: 0, height: 18 },
          shadowOpacity: 1,
          shadowRadius: 24,
          elevation: 18,
        },
      ]}>
      <IconButton name="arrow" label="Volver" rotate={180} onPress={() => router.back()} />
      <View style={styles.appHeaderText}>
        <Text style={[styles.appHeaderTitle, { color: theme.text }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.appHeaderSubtitle, { color: theme.muted }]} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {hasBottomNav && status === 'authenticated' ? (
        <IconButton name="account" label="Menú de cuenta" onPress={openAccountMenu} />
      ) : null}
    </View>
  );
}

export function Panel({
  children,
  style,
  variant = 'primary',
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  variant?: 'primary' | 'secondary';
}) {
  const theme = useTheme();
  const scheme = useColorScheme();
  const g = glass[scheme === 'dark' ? 'dark' : 'light'];
  const background = variant === 'secondary' ? g.secondary : g.primary;

  return (
    <View style={[styles.panel, { backgroundColor: background, borderColor: theme.border }, style]}>
      {variant === 'primary' ? (
        <LinearGradient
          pointerEvents="none"
          colors={[g.glint, 'transparent']}
          locations={[0, 0.42]}
          start={[0, 0]}
          end={[1, 1]}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      {children}
    </View>
  );
}

/** Panel with the web's `source-note` accent rail: `globals.css:192`. */
export function AccentCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return (
    <Panel
      style={[
        {
          padding: space[6],
          borderLeftWidth: 3,
          borderLeftColor: theme.link,
          paddingLeft: space[3],
        },
        style,
      ]}>
      {children}
    </Panel>
  );
}

export function Chip({ children, selected = false }: { children: ReactNode; selected?: boolean }) {
  const theme = useTheme();
  const scheme = useColorScheme();
  const p = pastel[scheme === 'dark' ? 'dark' : 'light'];

  return (
    <View
      style={[
        styles.chip,
        {
          backgroundColor: selected ? p.rose : glass[scheme === 'dark' ? 'dark' : 'light'].reading,
          borderColor: selected ? theme.link : theme.border,
        },
      ]}>
      <Text style={[styles.chipText, { color: theme.link }]}>{children}</Text>
    </View>
  );
}

export function SectionHeader({
  title,
  eyebrow,
  actionLabel,
  onAction,
}: {
  title: string;
  eyebrow?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const theme = useTheme();

  return (
    <View style={styles.sectionHeader}>
      <View style={styles.sectionHeaderText}>
        {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
        <Text style={[styles.sectionTitle, { color: theme.text }]}>{title}</Text>
      </View>
      {actionLabel && onAction ? (
        <Pressable accessibilityRole="button" onPress={onAction} style={styles.sectionAction}>
          <Text style={[styles.sectionActionText, { color: theme.link }]}>{actionLabel}</Text>
          <Text style={[styles.sectionActionArrow, { color: theme.link }]}>→</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Eyebrow({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <Text style={[styles.eyebrow, { color: theme.link }]}>{children}</Text>;
}

export function Heading({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <Text style={[styles.heading, { color: theme.text }]}>{children}</Text>;
}

export function Body({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <Text style={[styles.body, { color: theme.text }]}>{children}</Text>;
}

export function Hint({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <Text style={[styles.hint, { color: theme.muted }]}>{children}</Text>;
}

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'subtle';

export function Button({
  title,
  onPress,
  variant = 'primary',
  busy = false,
  busyLabel,
  disabled = false,
}: {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  busy?: boolean;
  busyLabel?: string;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const scheme = useColorScheme();
  const g = glass[scheme === 'dark' ? 'dark' : 'light'];
  const inactive = disabled || busy;

  const activePalette = {
    primary: { background: theme.brand, border: theme.link, text: theme.onBrand },
    secondary: { background: g.form, border: theme.control, text: theme.text },
    danger: { background: theme.dangerBg, border: theme.danger, text: theme.danger },
    subtle: { background: 'transparent', border: 'transparent', text: theme.muted },
  }[variant];

  const palette = inactive
    ? { background: theme.surfaceRaised, border: theme.border, text: theme.muted }
    : activePalette;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor:
            pressed && !inactive && variant === 'subtle' ? theme.selected : palette.background,
          borderColor: palette.border,
        },
      ]}>
      {({ pressed }) => (
        <>
          {pressed && !inactive ? (
            <View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, styles.pressedRing, { borderColor: theme.link }]}
            />
          ) : null}
          {busy ? (
            <View style={styles.buttonContent}>
              <ActivityIndicator color={palette.text} />
              {busyLabel ? (
                <Text style={[styles.buttonLabel, { color: palette.text }]}>{busyLabel}</Text>
              ) : null}
            </View>
          ) : (
            <Text style={[styles.buttonLabel, { color: palette.text }]}>{title}</Text>
          )}
        </>
      )}
    </Pressable>
  );
}

export function TextField({
  label,
  hint,
  error,
  ...input
}: TextInputProps & { label: string; hint?: string; error?: string }) {
  const theme = useTheme();
  const scheme = useColorScheme();
  const g = glass[scheme === 'dark' ? 'dark' : 'light'];

  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: theme.text }]}>{label}</Text>
      {hint ? <Text style={[styles.fieldHint, { color: theme.muted }]}>{hint}</Text> : null}
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={theme.faint}
        style={[
          styles.input,
          {
            backgroundColor: g.form,
            borderColor: error ? theme.danger : theme.control,
            color: theme.text,
          },
        ]}
        {...input}
      />
      {error ? <Text style={[styles.fieldError, { color: theme.danger }]}>{error}</Text> : null}
    </View>
  );
}

export function Notice({
  children,
  tone = 'error',
}: {
  children: ReactNode;
  tone?: 'error' | 'info' | 'success' | 'warning';
}) {
  const theme = useTheme();
  const palette = {
    error: { background: theme.dangerBg, border: theme.danger, text: theme.danger },
    info: { background: theme.infoBg, border: theme.border, text: theme.info },
    success: { background: theme.successBg, border: theme.success, text: theme.success },
    warning: { background: theme.warningBg, border: theme.border, text: theme.warning },
  }[tone];

  return (
    <View
      accessibilityRole="alert"
      style={[styles.notice, { backgroundColor: palette.background, borderColor: palette.border }]}>
      <Text style={[styles.noticeText, { color: palette.text }]}>{children}</Text>
    </View>
  );
}

export function Badge({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const scheme = useColorScheme();
  const g = glass[scheme === 'dark' ? 'dark' : 'light'];

  return (
    <View style={[styles.badge, { backgroundColor: g.reading, borderColor: theme.border }]}>
      <Text style={[styles.badgeText, { color: theme.link }]}>{children}</Text>
    </View>
  );
}

export function Divider() {
  const theme = useTheme();
  return <View style={[styles.divider, { backgroundColor: theme.border }]} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'transparent' },
  appHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    minHeight: 56,
    paddingHorizontal: space[2],
    paddingVertical: space[1],
    borderWidth: 1,
    borderRadius: 16,
  },
  iconButton: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  appHeaderText: { flex: 1, gap: 2 },
  appHeaderTitle: { fontFamily: Fonts.bold, fontSize: 20, lineHeight: 26 },
  appHeaderSubtitle: { fontFamily: Fonts.regular, fontSize: 13 },
  panel: { borderWidth: 1, borderRadius: radius.panel, padding: space[8], gap: space[3], overflow: 'hidden' },
  eyebrow: {
    fontFamily: Fonts.bold,
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginBottom: space[4],
  },
  heading: { ...typeScale.title },
  body: { ...typeScale.body },
  hint: { ...typeScale.small },
  button: {
    minHeight: 46,
    borderRadius: radius.control,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: space[5],
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonLabel: { fontFamily: Fonts.semibold, fontSize: 15, lineHeight: 22 },
  buttonContent: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  pressedRing: { borderWidth: 2, borderRadius: radius.control },
  field: { gap: space[2] },
  label: { fontFamily: Fonts.semibold, fontSize: 15 },
  fieldHint: { fontFamily: Fonts.regular, fontSize: 14, lineHeight: 20 },
  input: {
    minHeight: 46,
    borderRadius: radius.control,
    borderWidth: 1,
    paddingHorizontal: space[3],
    paddingVertical: 10,
    fontFamily: Fonts.regular,
    fontSize: 16,
  },
  fieldError: { fontFamily: Fonts.medium, fontSize: 14 },
  notice: { borderWidth: 1, borderRadius: radius.sm, paddingVertical: 14, paddingHorizontal: 16, marginBottom: space[5], overflow: 'hidden' },
  noticeText: { fontFamily: Fonts.medium, fontSize: 14, lineHeight: 20 },
  badge: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: space[2],
    paddingVertical: 2,
    alignSelf: 'flex-start',
  },
  badgeText: { fontFamily: Fonts.semibold, fontSize: 12 },
  chip: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: space[2],
    paddingVertical: 2,
    alignSelf: 'flex-start',
  },
  chipText: { fontFamily: Fonts.semibold, fontSize: 12 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[6],
  },
  sectionHeaderText: { flexShrink: 1 },
  sectionTitle: { fontFamily: Fonts.semibold, fontSize: 24, lineHeight: 29, letterSpacing: -0.6 },
  sectionAction: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space[3] },
  sectionActionText: { fontFamily: Fonts.semibold, fontSize: 15 },
  sectionActionArrow: { fontFamily: Fonts.regular, fontSize: 16 },
  divider: { height: 1, width: '100%' },
});
