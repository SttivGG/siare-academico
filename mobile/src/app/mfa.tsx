import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Body, Button, Eyebrow, Hint, Notice, Panel, Screen, TextField } from '@/components/ui/kit';
import { Fonts, space } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { useTheme } from '@/hooks/use-theme';
import { errorMessage, type MfaEnrollment } from '@/lib/api';

type Mode = 'verify' | 'enroll' | 'recover';

/** otpauth://totp/Issuer:account?secret=... — parsed without a URL polyfill. */
function enrollmentDetails(uri: string): { secret: string; account: string } {
  const decoded = decodeURIComponent(uri);
  const secret = /[?&]secret=([^&]+)/.exec(decoded)?.[1] ?? '';
  const account = uri.slice(uri.indexOf('/', uri.indexOf('//') + 2) + 1).split('?')[0] || 'SIARE';
  return { secret, account: decodeURIComponent(account) };
}

export default function MfaScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { challenge, status, verifyMfa, enrollMfa, confirmMfaEnrollment, recoverMfa, cancelMfa } =
    useSession();

  const [mode, setMode] = useState<Mode>(challenge?.enrollmentRequired ? 'enroll' : 'verify');
  const [code, setCode] = useState('');
  const [enrollment, setEnrollment] = useState<MfaEnrollment | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Checked before `challenge`: confirming enrollment clears the challenge but
  // the one-time recovery codes must still be rendered on this screen.
  if (recoveryCodes) {
    return (
      <Screen>
        <AppTitle eyebrow="Doble factor activado" title="Guarda tus códigos" />
        <Notice tone="warning">
          Se muestran una sola vez. Guárdalos en un lugar seguro: cada código sirve para una sola recuperación.
        </Notice>
        <Panel>
          {recoveryCodes.map((recovery, index) => (
            <Text key={recovery} style={[styles.recoveryCode, { color: theme.text }]}>
              {index + 1}. {recovery}
            </Text>
          ))}
        </Panel>
        <Button title="Ya los guardé" onPress={() => router.replace('/inicio')} />
      </Screen>
    );
  }

  if (status === 'authenticated') return <Redirect href="/inicio" />;
  if (!challenge) return <Redirect href="/login" />;

  async function prepareEnrollment() {
    setBusy(true);
    setError(null);
    try {
      setEnrollment(await enrollMfa());
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (busy) return;
    const value = code.trim();
    if (!value) {
      setError('Ingresa el código.');
      return;
    }
    if (mode !== 'recover' && !/^\d{6}$/.test(value)) {
      setError('El código tiene seis dígitos.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      if (mode === 'verify') {
        await verifyMfa(value);
        router.replace('/inicio');
      } else if (mode === 'enroll') {
        setRecoveryCodes(await confirmMfaEnrollment(value));
      } else {
        await recoverMfa(value);
        router.replace('/inicio');
      }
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

  const details = enrollment ? enrollmentDetails(enrollment.otpauthUri) : null;

  return (
    <Screen>
      <AppTitle
        eyebrow={mode === 'recover' ? 'Recuperación' : 'Verificación en dos pasos'}
        title={mode === 'enroll' ? 'Configura tu autenticador' : 'Ingresa tu código'}
      />

      {mode === 'enroll' ? (
        <Notice tone="info">
          Tu cuenta todavía no tiene un factor configurado. Agrégalo desde una app de autenticación y vuelve
          aquí con el código de seis dígitos.
        </Notice>
      ) : null}

      {error ? <Notice>{error}</Notice> : null}

      {details ? (
        <Panel>
          <Body>Agrega esta cuenta manualmente en tu app de autenticación:</Body>
          <Text style={[styles.account, { color: theme.text }]}>{details.account}</Text>
          <Text style={[styles.secret, { color: theme.text }]}>
            {details.secret.replace(/(.{4})/g, '$1 ').trim()}
          </Text>
          <Hint>La configuración vence en diez minutos. No compartas esta semilla.</Hint>
        </Panel>
      ) : null}

      <View style={styles.form}>
        {mode === 'enroll' && !enrollment ? (
          <Button title="Generar secreto" onPress={() => void prepareEnrollment()} busy={busy} />
        ) : null}

        {mode !== 'enroll' || enrollment ? (
          <>
            <TextField
              label={mode === 'recover' ? 'Código de recuperación' : 'Código'}
              value={code}
              onChangeText={(value) =>
                setCode(mode === 'recover' ? value.replace(/\s/g, '') : value.replace(/\D/g, '').slice(0, 6))
              }
              keyboardType={mode === 'recover' ? 'default' : 'number-pad'}
              autoCapitalize="none"
              autoComplete={mode === 'recover' ? 'off' : 'one-time-code'}
              textContentType={mode === 'recover' ? 'none' : 'oneTimeCode'}
              placeholder={mode === 'recover' ? 'Tu código de un solo uso' : '000000'}
              editable={!busy}
              autoFocus
              onSubmitEditing={submit}
              returnKeyType="go"
            />
            <Button title="Continuar" onPress={() => void submit()} busy={busy} />
          </>
        ) : null}

        {mode === 'verify' ? (
          <Button
            title="Usar código de recuperación"
            onPress={() => setMode('recover')}
            variant="secondary"
            disabled={busy}
          />
        ) : null}
        {mode === 'recover' ? (
          <Button title="Volver al código TOTP" onPress={() => setMode('verify')} variant="secondary" disabled={busy} />
        ) : null}
        <Button title="Usar otra cuenta" onPress={leave} variant="secondary" disabled={busy} />
      </View>

      <Hint>El desafío de inicio de sesión vence a los cinco minutos. Si expira, vuelve a iniciar sesión.</Hint>
    </Screen>
  );
}

function AppTitle({ eyebrow, title }: { eyebrow: string; title: string }) {
  const theme = useTheme();
  return (
    <View style={styles.intro}>
      <Eyebrow>{eyebrow}</Eyebrow>
      <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  intro: { gap: space[2], marginTop: space[6] },
  title: { fontFamily: Fonts.bold, fontSize: 30, lineHeight: 36 },
  form: { gap: space[4] },
  account: { fontFamily: Fonts.semibold, fontSize: 16 },
  secret: { fontFamily: 'monospace', fontSize: 18, letterSpacing: 1 },
  recoveryCode: { fontFamily: Fonts.semibold, fontSize: 17, lineHeight: 28 },
});
