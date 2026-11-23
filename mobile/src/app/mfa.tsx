import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Body, Button, Eyebrow, Hint, Notice, Screen, TextField } from '@/components/ui/kit';
import { Fonts, space } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { useTheme } from '@/hooks/use-theme';
import { errorMessage } from '@/lib/api';

export default function MfaScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { challenge, status, verifyMfa, cancelMfa } = useSession();

  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (status === 'authenticated') return <Redirect href="/inicio" />;
  if (!challenge) return <Redirect href="/login" />;

  async function submit() {
    if (busy) return;
    if (!/^\d{6}$/.test(code.trim())) {
      setError('El código tiene seis dígitos.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await verifyMfa(code);
      router.replace('/inicio');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  function leave() {
    cancelMfa();
    router.replace('/login');
  }

  return (
    <Screen>
      <View style={styles.intro}>
        <Eyebrow>Verificación en dos pasos</Eyebrow>
        <Text style={[styles.title, { color: theme.text }]}>Ingresa tu código</Text>
        <Body>Abre tu aplicación de autenticación y escribe el código de seis dígitos.</Body>
      </View>

      {challenge.enrollmentRequired ? (
        <Notice tone="info">
          Tu cuenta todavía no tiene un factor configurado. La configuración del autenticador desde el móvil
          estará disponible en la próxima entrega; por ahora complétala desde la web.
        </Notice>
      ) : null}

      {error ? <Notice>{error}</Notice> : null}

      <View style={styles.form}>
        <TextField
          label="Código"
          value={code}
          onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          placeholder="000000"
          maxLength={6}
          editable={!busy}
          autoFocus
          onSubmitEditing={submit}
          returnKeyType="go"
        />
        <Button title="Verificar" onPress={submit} busy={busy} />
        <Button title="Usar otra cuenta" onPress={leave} variant="secondary" disabled={busy} />
      </View>

      <Hint>El desafío vence a los cinco minutos. Si expira, vuelve a iniciar sesión.</Hint>
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { gap: space[2], marginTop: space[6] },
  title: { fontFamily: Fonts.bold, fontSize: 30, lineHeight: 36 },
  form: { gap: space[4] },
});
