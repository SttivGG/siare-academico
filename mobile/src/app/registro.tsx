import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AuthScreen, FederatedLoginDisabled, InlineText } from '@/components/ui/auth';
import { Button, Hint, Notice, TextField } from '@/components/ui/kit';
import { space } from '@/constants/theme';
import { ApiError, api, errorMessage, type User } from '@/lib/api';

const MIN_PASSWORD_LENGTH = 15;
const MAX_PASSWORD_LENGTH = 2048;

export default function RegisterScreen() {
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
      router.replace({
        pathname: '/login',
        params: { correo: email.trim(), registro: '1' },
      });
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
      fixed
      title="Crea tu cuenta"
      intro="Tres datos para comenzar tu espacio de aprendizaje.">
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
          hint="Una frase de 15 a 1024 caracteres. Puedes usar espacios y Unicode; evita frases comunes."
          value={password}
          onChangeText={setPassword}
          error={fields.password}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          placeholder={`Al menos ${MIN_PASSWORD_LENGTH} caracteres`}
          editable={!busy}
          maxLength={MAX_PASSWORD_LENGTH}
          onSubmitEditing={submit}
          returnKeyType="go"
        />
        <Button
          title="Crear cuenta"
          busyLabel="Un momento…"
          onPress={submit}
          busy={busy}
        />
        <InlineText
          prompt="¿Ya tienes una cuenta?"
          link="Inicia sesión"
          onPress={() => router.back()}
        />
      </View>

      <FederatedLoginDisabled />
      <Hint>
        Si tu correo ya tiene una cuenta SIARE, inicia sesión y vincula el proveedor desde Seguridad.
      </Hint>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[3] },
});
