/**
 * Auth-only layout shared by login, registro, recuperar and mfa.
 *
 * Text comes from the web AuthShell/AuthForm/FederatedLogin components. The
 * native card uses the same `Panel` glass surface as the web auth card; no
 * blur is simulated. OIDC buttons are deliberately disabled: the native flow
 * is not part of the approved mobile contract.
 *
 * Login and registro opt into `fixed`: the card stays put instead of living
 * inside a permanently scrollable screen. KeyboardAvoidingView handles the
 * keyboard and `Screen` only re-enables scrolling on short viewports, large
 * font scales or while the keyboard is visible. See
 * https://docs.expo.dev/guides/keyboard-handling.md
 */

import { useEffect, useState, type ReactNode } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';

import { Fonts, space, target } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { Body, Divider, Eyebrow, Heading, Hint, Panel, Screen } from './kit';

export function AuthScreen({
  title,
  intro,
  children,
  footer,
  action,
  fixed = false,
}: {
  title: string;
  intro?: string;
  children: ReactNode;
  footer?: ReactNode;
  action?: ReactNode;
  fixed?: boolean;
}) {
  const theme = useTheme();
  const { height, fontScale } = useWindowDimensions();
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const allowScroll = !fixed || height < 780 || fontScale > 1.1 || keyboardVisible;

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.fill}>
      <Screen scroll scrollEnabled={allowScroll}>
        {fixed ? null : (
          <View style={styles.brand}>
            <View style={[styles.mark, { backgroundColor: theme.brand }]}>
              <Text style={[styles.monogram, { color: theme.onBrand }]}>S</Text>
            </View>
            <Text style={[styles.wordmark, { color: theme.text }]}>SIARE</Text>
            <Text style={[styles.caption, { color: theme.muted }]}>Tu espacio de aprendizaje</Text>
          </View>
        )}

        <Panel style={fixed ? [styles.card, styles.cardCompact] : styles.card}>
          <Eyebrow>SIARE Académico</Eyebrow>
          <Heading>{title}</Heading>
          {intro ? <Body>{intro}</Body> : null}
          {children}
          {action ? <View style={styles.action}>{action}</View> : null}
        </Panel>

        {footer}
        {fixed ? null : <Hint>Un espacio para aprender, a tu ritmo.</Hint>}
      </Screen>
    </KeyboardAvoidingView>
  );
}

/** Web `FederatedLogin`: same labels, disabled because native OIDC is unapproved. */
export function FederatedLoginDisabled() {
  const theme = useTheme();

  return (
    <View style={styles.federated}>
      <Divider />
      <Text style={[styles.providerLabels, { color: theme.muted }]}>
        Continuar con Google · Continuar con GitLab
      </Text>
      <Hint>En desarrollo</Hint>
    </View>
  );
}

export function TextLink({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  const theme = useTheme();

  return (
    <Pressable
      accessibilityRole="link"
      onPress={onPress}
      style={({ pressed }) => [styles.link, { opacity: pressed ? 0.7 : 1 }]}>
      <Text style={[styles.linkLabel, { color: theme.link }]}>{label}</Text>
    </Pressable>
  );
}

export function InlineText({
  prompt,
  link,
  onPress,
}: {
  prompt: string;
  link: string;
  onPress: () => void;
}) {
  return (
    <View style={styles.inline}>
      <Body>{prompt}</Body>
      <TextLink label={link} onPress={onPress} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  brand: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space[3] },
  mark: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  monogram: { fontFamily: Fonts.bold, fontSize: 24 },
  wordmark: { fontFamily: Fonts.bold, fontSize: 20, letterSpacing: 0.5 },
  caption: { fontFamily: Fonts.regular, fontSize: 14 },
  card: { gap: space[4] },
  cardCompact: { padding: space[5], gap: space[3] },
  action: { position: 'absolute', top: space[4], right: space[4], justifyContent: 'center' },
  federated: { gap: space[2] },
  providerLabels: { fontFamily: Fonts.semibold, fontSize: 15, lineHeight: 22 },
  link: { minHeight: target, justifyContent: 'center' },
  linkLabel: { fontFamily: Fonts.semibold, fontSize: 15, lineHeight: 22 },
  inline: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space[2] },
});
