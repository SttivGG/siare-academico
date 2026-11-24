import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AuthScreen, TextLink } from '@/components/ui/auth';
import { Button, Notice, TextField } from '@/components/ui/kit';
import { space } from '@/constants/theme';
import { ApiError, api, errorMessage } from '@/lib/api';

type RecoveryResponse = { message: string };

export default function RecoveryScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    if (!email.trim()) {
      setError('Ingresa tu correo electrónico.');
      return;
    }

    setBusy(true);
    setError(null);
    setMessage(null);
    setFields({});

    try {
      const result = await api.request<RecoveryResponse>('auth/password-reset/request', {
        method: 'POST',
        auth: false,
        body: { email: email.trim() },
      });
      setMessage(result.message);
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
    <AuthScreen title="Recuperar contraseña">
      {error ? <Notice>{error}</Notice> : null}
      {message ? <Notice tone="success">{message}</Notice> : null}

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
        <Button
          title="Solicitar recuperación"
          busyLabel="Un momento…"
          onPress={submit}
          busy={busy}
        />
        <TextLink label="Volver a iniciar sesión" onPress={() => router.back()} />
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4] },
});
