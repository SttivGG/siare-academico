import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Body, Button, Eyebrow, Hint, Notice, Screen, TextField } from '@/components/ui/kit';
import { Fonts, space } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError, api, errorMessage, type User } from '@/lib/api';

const MIN_PASSWORD_LENGTH = 15;

export default function RegisterScreen() {
  const theme = useTheme();
  const router = useRouter();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;

    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
      return;
    }

    setBusy(true);
    setError(null);
    setFields({});

    try {
      await api.request<User>('auth/register', {
        method: 'POST',
        auth: false,
        body: { name: name.trim(), email: email.trim(), password },
      });
      router.replace({ pathname: '/login', params: { correo: email.trim() } });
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
      <View style={styles.intro}>
        <Eyebrow>Cuenta nueva</Eyebrow>
        <Text style={[styles.title, { color: theme.text }]}>Crear cuenta</Text>
        <Body>El registro usa tu correo real: recibirás ahí los avisos de tu cuenta.</Body>
      </View>

      {error ? <Notice>{error}</Notice> : null}

      <View style={styles.form}>
        <TextField
          label="Nombre"
          value={name}
          onChangeText={setName}
          error={fields.name}
          autoComplete="name"
          textContentType="name"
          placeholder="Nombre y apellido"
          editable={!busy}
          maxLength={100}
        />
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
          maxLength={254}
        />
        <TextField
          label="Contraseña"
          value={password}
          onChangeText={setPassword}
          error={fields.password}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          placeholder={`Al menos ${MIN_PASSWORD_LENGTH} caracteres`}
          editable={!busy}
          onSubmitEditing={submit}
          returnKeyType="go"
        />
        <Hint>
          Usa una frase de {MIN_PASSWORD_LENGTH} a 1024 caracteres. El servidor rechaza las contraseñas más
          comunes.
        </Hint>
        <Button title="Crear cuenta" onPress={submit} busy={busy} />
      </View>

      <View style={styles.footer}>
        <Button title="Ya tengo cuenta" onPress={() => router.back()} variant="secondary" disabled={busy} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { gap: space[2], marginTop: space[6] },
  title: { fontFamily: Fonts.bold, fontSize: 30, lineHeight: 36 },
  form: { gap: space[4] },
  footer: { marginTop: 'auto', paddingTop: space[6] },
});
