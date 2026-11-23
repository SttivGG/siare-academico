import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Body, Button, Eyebrow, Hint, Notice, Screen, TextField } from '@/components/ui/kit';
import { Fonts, space } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { useTheme } from '@/hooks/use-theme';
import { ApiError, errorMessage } from '@/lib/api';
import { useEndpoint } from '@/lib/endpoint';

export default function LoginScreen() {
  const theme = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ correo?: string }>();
  const { status, signIn } = useSession();
  const { apiUrl } = useEndpoint();

  const [email, setEmail] = useState(typeof params.correo === 'string' ? params.correo : '');
  const [password, setPassword] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (status === 'authenticated') return <Redirect href="/inicio" />;

  async function submit() {
    if (busy) return;
    if (!email.trim() || !password) {
      setError('Ingresa tu correo y tu contraseña.');
      return;
    }

    setBusy(true);
    setError(null);
    setFields({});

    try {
      const result = await signIn(email, password);
      if (result.kind === 'mfa') router.replace('/mfa');
      else router.replace('/inicio');
    } catch (cause) {
      if (cause instanceof ApiError) {
        setFields(cause.fields);
        setError(cause.message);
      } else {
        setError(errorMessage(cause));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <View style={styles.brand}>
        <View style={[styles.mark, { backgroundColor: theme.brand }]}>
          <Text style={[styles.monogram, { color: theme.onBrand }]}>S</Text>
        </View>
        <Text style={[styles.wordmark, { color: theme.text }]}>SIARE</Text>
      </View>

      <View style={styles.intro}>
        <Eyebrow>Acceso</Eyebrow>
        <Text style={[styles.title, { color: theme.text }]}>Tu espacio académico</Text>
        <Body>Inicia sesión con tu cuenta institucional para consultar tus materias y documentos.</Body>
      </View>

      {error ? <Notice>{error}</Notice> : null}

      <View style={styles.form}>
        <TextField
          label="Correo"
          value={email}
          onChangeText={setEmail}
          error={fields.email}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          placeholder="nombre@correo.com"
          editable={!busy}
        />
        <TextField
          label="Contraseña"
          value={password}
          onChangeText={setPassword}
          error={fields.password}
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
          placeholder="Tu contraseña"
          editable={!busy}
          onSubmitEditing={submit}
          returnKeyType="go"
        />
        <Button title="Iniciar sesión" onPress={submit} busy={busy} />
      </View>

      <Hint>
        Las cuentas con doble factor piden un código adicional antes de abrir tu espacio.
      </Hint>

      <View style={styles.signup}>
        <Body>¿Todavía no tenés cuenta?</Body>
        <Button title="Crear cuenta" onPress={() => router.push('/registro')} variant="secondary" />
      </View>

      <View style={styles.footer}>
        <Hint>API: {apiUrl}</Hint>
        <Button
          title="Configuración de la API"
          onPress={() => router.push('/configuracion')}
          variant="secondary"
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  brand: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  mark: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  monogram: { fontFamily: Fonts.bold, fontSize: 24 },
  wordmark: { fontFamily: Fonts.bold, fontSize: 20, letterSpacing: 0.5 },
  intro: { gap: space[2] },
  title: { fontFamily: Fonts.bold, fontSize: 30, lineHeight: 36 },
  form: { gap: space[4], marginTop: space[2] },
  signup: { gap: space[2], marginTop: space[5] },
  footer: { marginTop: 'auto', paddingTop: space[6], gap: space[3] },
});
