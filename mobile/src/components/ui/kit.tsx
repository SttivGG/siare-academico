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
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Fonts, glass, radius, scene, sceneGradient, space, target, typeScale } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';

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

export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  const insets = useSafeAreaInsets();
  const padding: ViewStyle = {
    paddingTop: insets.top + space[4],
    paddingBottom: insets.bottom + space[6],
    paddingHorizontal: space[4],
  };

  if (!scroll) return <View style={[styles.screen, padding]}>{children}</View>;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[{ flexGrow: 1, gap: space[4] }, padding]}
      keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

/** Minimal in-app navigation bar: the root Stack hides the native header. */
export function AppHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  const router = useRouter();
  const theme = useTheme();
  const scheme = useColorScheme();
  const g = glass[scheme === 'dark' ? 'dark' : 'light'];

  return (
    <View style={[styles.appHeader, { backgroundColor: g.navigation, borderBottomColor: g.reflection }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Volver"
        onPress={() => router.back()}
        style={({ pressed }) => [styles.back, { borderColor: theme.border, opacity: pressed ? 0.7 : 1 }]}>
        <Text style={[styles.backIcon, { color: theme.text }]}>←</Text>
      </Pressable>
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
    </View>
  );
}

export function Panel({
  children,
  style,
  variant = 'primary',
}: {
  children: ReactNode;
  style?: ViewStyle;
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

type ButtonVariant = 'primary' | 'secondary' | 'danger';

export function Button({
  title,
  onPress,
  variant = 'primary',
  busy = false,
  disabled = false,
}: {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  busy?: boolean;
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
      style={[styles.button, { backgroundColor: palette.background, borderColor: palette.border }]}>
      {({ pressed }) => (
        <>
          {pressed && !inactive ? (
            <View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, styles.pressedRing, { borderColor: theme.link }]}
            />
          ) : null}
          {busy ? (
            <ActivityIndicator color={palette.text} />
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
  error,
  ...input
}: TextInputProps & { label: string; error?: string }) {
  const theme = useTheme();
  const scheme = useColorScheme();
  const g = glass[scheme === 'dark' ? 'dark' : 'light'];

  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: theme.text }]}>{label}</Text>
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
    gap: space[3],
    paddingVertical: space[2],
    borderBottomWidth: 1,
  },
  back: {
    width: target,
    height: target,
    borderRadius: radius.control,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backIcon: { fontFamily: Fonts.semibold, fontSize: 20 },
  appHeaderText: { flexShrink: 1, gap: 2 },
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
  pressedRing: { borderWidth: 2, borderRadius: radius.control },
  field: { gap: space[2] },
  label: { fontFamily: Fonts.semibold, fontSize: 15 },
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
  divider: { height: 1, width: '100%' },
});
