import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AuthScreen, TextLink } from '@/components/ui/auth';
import { Body, Button, Hint, Notice, Panel, TextField } from '@/components/ui/kit';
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
      <AuthScreen title="Verificación en dos pasos">
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          Guarda tus códigos de recuperación
        </Text>
        <Notice tone="success">
          Cada código se puede usar una sola vez, después de verificar tu contraseña o proveedor. No
          volverán a mostrarse.
        </Notice>
        <Panel>
          {recoveryCodes.map((recovery) => (
            <Text key={recovery} style={[styles.recoveryCode, { color: theme.text }]}>
              {recovery}
            </Text>
          ))}
        </Panel>
        <Body>
          Guárdalos en tu gestor de contraseñas o en un lugar seguro fuera del dispositivo
          autenticador.
        </Body>
        <Button title="Ya guardé los códigos · continuar" onPress={() => router.replace('/inicio')} />
      </AuthScreen>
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

  function switchMode(next: Mode) {
    setError(null);
    setCode('');
    setMode(next);
  }

  const details = enrollment ? enrollmentDetails(enrollment.otpauthUri) : null;

  return (
    <AuthScreen
      title="Verificación en dos pasos"
      footer={<TextLink label="Volver a iniciar sesión" onPress={leave} />}>
      {error ? <Notice>{error}</Notice> : null}

      {mode === 'enroll' ? (
        <>
          <Body>
            Tu rol exige MFA. Puedes registrar el factor con este desafío provisional; los permisos
            administrativos se habilitan tras confirmarlo.
          </Body>

          {details ? (
            <Panel>
              <Body>También puedes copiar la clave manualmente. Esta configuración vence en diez minutos.</Body>
              <Text style={[styles.label, { color: theme.text }]}>
                Clave de configuración (solo se muestra ahora)
              </Text>
              <Text style={[styles.account, { color: theme.text }]}>{details.account}</Text>
              <Text style={[styles.secret, { color: theme.text }]}>
                {details.secret.replace(/(.{4})/g, '$1 ').trim()}
              </Text>
              <Hint>
                Algoritmo SHA-1 · seis dígitos · periodo de 30 segundos. Conserva la hora automática
                de tu dispositivo.
              </Hint>
            </Panel>
          ) : null}

          <View style={styles.form}>
            {!enrollment ? (
              <Button
                title="Configurar aplicación autenticadora"
                busyLabel="Preparando…"
                onPress={() => void prepareEnrollment()}
                busy={busy}
              />
            ) : (
              <>
                <TextField
                  label="Código de tu nueva aplicación"
                  hint="Escribe o pega los seis dígitos para activar el factor."
                  value={code}
                  onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))}
                  keyboardType="number-pad"
                  autoComplete="one-time-code"
                  textContentType="oneTimeCode"
                  placeholder="000000"
                  editable={!busy}
                  autoFocus
                  onSubmitEditing={submit}
                  returnKeyType="go"
                />
                <Button
                  title="Confirmar y activar MFA"
                  busyLabel="Verificando…"
                  onPress={() => void submit()}
                  busy={busy}
                />
              </>
            )}
          </View>
        </>
      ) : (
        <>
          <Body>
            Tu identidad fue validada. Completa el segundo factor en cinco minutos para abrir tu
            sesión.
          </Body>

          <View style={styles.form}>
            <TextField
              label={
                mode === 'recover'
                  ? 'Código de recuperación'
                  : 'Código de tu aplicación autenticadora'
              }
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
            <Button
              title="Verificar segundo factor"
              busyLabel="Verificando…"
              onPress={() => void submit()}
              busy={busy}
            />
            <Button
              title={
                mode === 'recover'
                  ? 'Usar mi aplicación autenticadora'
                  : 'Usar un código de recuperación'
              }
              onPress={() => switchMode(mode === 'recover' ? 'verify' : 'recover')}
              variant="secondary"
              disabled={busy}
            />
          </View>

          <Hint>
            Si perdiste todos los factores, contacta al responsable institucional para la
            verificación independiente de identidad.
          </Hint>
        </>
      )}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  sectionTitle: { fontFamily: Fonts.semibold, fontSize: 22, lineHeight: 28 },
  form: { gap: space[4] },
  label: { fontFamily: Fonts.semibold, fontSize: 15 },
  account: { fontFamily: Fonts.semibold, fontSize: 16 },
  secret: { fontFamily: 'monospace', fontSize: 18, letterSpacing: 1 },
  recoveryCode: { fontFamily: Fonts.semibold, fontSize: 17, lineHeight: 28 },
});
