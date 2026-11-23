/**
 * Shared visual primitives.
 *
 * Shapes, spacing and colours come from `@/constants/theme`, which mirrors
 * frontend/src/styles/tokens.css. Every touchable element honours the 44dp
 * minimum target from the web tokens.
 */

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

import { Fonts, radius, space, target, typeScale } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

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

  return (
    <View style={styles.appHeader}>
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

export function Panel({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const theme = useTheme();
  return (
    <View style={[styles.panel, { backgroundColor: theme.surface, borderColor: theme.border }, style]}>
      {children}
    </View>
  );
}

export function Eyebrow({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <Text style={[styles.eyebrow, { color: theme.faint }]}>{children}</Text>;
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
  const palette = {
    primary: { background: theme.brand, border: theme.brand, text: theme.onBrand },
    secondary: { background: 'transparent', border: theme.control, text: theme.text },
    danger: { background: theme.danger, border: theme.danger, text: '#ffffff' },
  }[variant];

  const inactive = disabled || busy;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: palette.background, borderColor: palette.border, opacity: inactive ? 0.55 : pressed ? 0.85 : 1 },
      ]}>
      {busy ? (
        <ActivityIndicator color={palette.text} />
      ) : (
        <Text style={[styles.buttonLabel, { color: palette.text }]}>{title}</Text>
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
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: theme.text }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={theme.faint}
        style={[
          styles.input,
          {
            backgroundColor: theme.surfaceRaised,
            borderColor: error ? theme.danger : theme.border,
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
    info: { background: theme.infoBg, border: theme.info, text: theme.info },
    success: { background: theme.successBg, border: theme.success, text: theme.success },
    warning: { background: theme.warningBg, border: theme.warning, text: theme.warning },
  }[tone];

  return (
    <View accessibilityRole="alert" style={[styles.notice, { backgroundColor: palette.background, borderColor: palette.border }]}>
      <Text style={[styles.noticeText, { color: palette.text }]}>{children}</Text>
    </View>
  );
}

export function Badge({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={[styles.badge, { backgroundColor: theme.selected, borderColor: theme.border }]}>
      <Text style={[styles.badgeText, { color: theme.text }]}>{children}</Text>
    </View>
  );
}

export function Divider() {
  const theme = useTheme();
  return <View style={[styles.divider, { backgroundColor: theme.border }]} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  appHeader: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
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
  panel: { borderWidth: 1, borderRadius: radius.panel, padding: space[5], gap: space[3] },
  eyebrow: { fontFamily: Fonts.semibold, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase' },
  heading: { ...typeScale.title },
  body: { ...typeScale.body },
  hint: { ...typeScale.small },
  button: {
    minHeight: target,
    borderRadius: radius.control,
    borderWidth: 1,
    paddingHorizontal: space[4],
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonLabel: { fontFamily: Fonts.semibold, fontSize: 16 },
  field: { gap: space[2] },
  label: { fontFamily: Fonts.medium, fontSize: 14 },
  input: {
    minHeight: target,
    borderRadius: radius.control,
    borderWidth: 1,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
    fontFamily: Fonts.regular,
    fontSize: 16,
  },
  fieldError: { fontFamily: Fonts.medium, fontSize: 13 },
  notice: { borderWidth: 1, borderRadius: radius.control, padding: space[3] },
  noticeText: { fontFamily: Fonts.medium, fontSize: 14, lineHeight: 20 },
  badge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: space[3], paddingVertical: 2, alignSelf: 'flex-start' },
  badgeText: { fontFamily: Fonts.semibold, fontSize: 12 },
  divider: { height: 1, width: '100%' },
});
