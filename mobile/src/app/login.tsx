import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AuthScreen, FederatedLoginDisabled, InlineText, TextLink } from '@/components/ui/auth';
import { Button, Hint, Notice, TextField } from '@/components/ui/kit';
import { space } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { ApiError, errorMessage } from '@/lib/api';
import { useEndpoint } from '@/lib/endpoint';

export default function LoginScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ correo?: string; registro?: string }>();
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
    <AuthScreen
      title="Qué bueno verte de nuevo"
      intro="Inicia sesión para entrar a tus materias."
      footer={
        <View style={styles.footer}>
          <Hint>API: {apiUrl}</Hint>
          <Button
            title="Configuración de la API"
            onPress={() => router.push('/configuracion')}
            variant="secondary"
          />
        </View>
      }>
      {params.registro === '1' ? (
        <Notice tone="success">Tu cuenta está lista. Ya puedes iniciar sesión.</Notice>
      ) : null}
      {error ? <Notice>{error}</Notice> : null}

      <View style={styles.form}>
        <TextField
          label="Correo electrónico"
          value={email}
          onChangeText={setEmail}
          error={fields.email}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          placeholder="nombre@correo.com"
          editable={!busy}
          maxLength={254}
        />
        <TextField
          label="Contraseña"
          hint="Usa la contraseña de tu cuenta SIARE."
          value={password}
          onChangeText={setPassword}
          error={fields.password}
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
          placeholder="Tu contraseña"
          editable={!busy}
          maxLength={2048}
          onSubmitEditing={submit}
          returnKeyType="go"
        />
        <Button
          title="Iniciar sesión"
          busyLabel="Un momento…"
          onPress={submit}
          busy={busy}
        />
        <InlineText
          prompt="¿Es tu primera visita?"
          link="Crea tu cuenta"
          onPress={() => router.push('/registro')}
        />
        <TextLink label="Olvidé mi contraseña" onPress={() => router.push('/recuperar')} />
      </View>

      <FederatedLoginDisabled />
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4] },
  footer: { gap: space[3] },
});
