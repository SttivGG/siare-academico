/**
 * Auth-only layout shared by login, registro, recuperar and mfa.
 *
 * Text comes from the web AuthShell/AuthForm/FederatedLogin components. The
 * native card uses the same `Panel` glass surface as the web auth card; no
 * blur is simulated. OIDC buttons are deliberately disabled: the native flow
 * is not part of the approved mobile contract.
 */

import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Fonts, space, target } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { Body, Button, Divider, Eyebrow, Heading, Hint, Panel, Screen } from './kit';

export function AuthScreen({
  title,
  intro,
  children,
  footer,
}: {
  title: string;
  intro?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const theme = useTheme();

  return (
    <Screen>
      <View style={styles.brand}>
        <View style={[styles.mark, { backgroundColor: theme.brand }]}>
          <Text style={[styles.monogram, { color: theme.onBrand }]}>S</Text>
        </View>
        <Text style={[styles.wordmark, { color: theme.text }]}>SIARE</Text>
        <Text style={[styles.caption, { color: theme.muted }]}>Tu espacio de aprendizaje</Text>
      </View>

      <Panel style={styles.card}>
        <Eyebrow>SIARE Académico</Eyebrow>
        <Heading>{title}</Heading>
        {intro ? <Body>{intro}</Body> : null}
        {children}
      </Panel>

      {footer}
      <Hint>Un espacio para aprender, a tu ritmo.</Hint>
    </Screen>
  );
}

/** Web `FederatedLogin`: same labels, disabled because native OIDC is unapproved. */
export function FederatedLoginDisabled() {
  return (
    <View style={styles.federated}>
      <Divider />
      {(['Google', 'GitLab'] as const).map((provider) => (
        <View key={provider} style={styles.provider}>
          <Button
            title={`Continuar con ${provider}`}
            onPress={() => undefined}
            variant="secondary"
            disabled
          />
          <Hint>En desarrollo</Hint>
        </View>
      ))}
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
  brand: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space[3] },
  mark: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  monogram: { fontFamily: Fonts.bold, fontSize: 24 },
  wordmark: { fontFamily: Fonts.bold, fontSize: 20, letterSpacing: 0.5 },
  caption: { fontFamily: Fonts.regular, fontSize: 14 },
  card: { gap: space[4] },
  federated: { gap: space[3] },
  provider: { gap: space[1] },
  link: { minHeight: target, justifyContent: 'center' },
  linkLabel: { fontFamily: Fonts.semibold, fontSize: 15, lineHeight: 22 },
  inline: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space[2] },
});
