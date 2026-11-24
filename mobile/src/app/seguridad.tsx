import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppHeader, Badge, Body, Button, Divider, Notice, Panel, Screen } from '@/components/ui/kit';
import { Fonts, space } from '@/constants/theme';
import { useAuthSession } from '@/features/auth/session';
import { useTheme } from '@/hooks/use-theme';
import { api, errorMessage, type MfaEnrollment, type MfaStatus } from '@/lib/api';

export default function SeguridadScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { user, identity } = useAuthSession();

  const [status, setStatus] = useState<MfaStatus | null>(null);
  const [enrollment, setEnrollment] = useState<MfaEnrollment | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Form states
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');

  const loadStatus = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.request<MfaStatus>('users/me/mfa');
      setStatus(res);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadStatus();
  }, [loadStatus]);

  const handleStartEnrollment = async () => {
    try {
      setBusy(true);
      setError(null);
      setMessage(null);
      const res = await api.request<MfaEnrollment>('users/me/mfa/enroll', {
        method: 'POST',
        body: { password: password.trim(), code: totpCode.trim() },
      });
      setEnrollment(res);
      setPassword('');
      setTotpCode('');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmEnrollment = async () => {
    if (!totpCode.trim()) {
      setError('Escribe el código de seis dígitos de tu aplicación.');
      return;
    }
    try {
      setBusy(true);
      setError(null);
      const res = await api.request<{ recoveryCodes: string[] }>('users/me/mfa/confirm', {
        method: 'POST',
        body: { code: totpCode.trim() },
      });
      setEnrollment(null);
      setTotpCode('');
      setRecoveryCodes(res.recoveryCodes);
      setMessage('MFA activado con éxito. Guarda tus códigos de recuperación.');
      await loadStatus();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const handleDisableMfa = () => {
    Alert.alert(
      'Desactivar MFA',
      '¿Seguro que deseas desactivar el segundo factor de autenticación?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Desactivar',
          style: 'destructive',
          onPress: async () => {
            try {
              setBusy(true);
              setError(null);
              await api.request('users/me/mfa/disable', {
                method: 'POST',
                body: { password: password.trim(), code: totpCode.trim() },
              });
              setPassword('');
              setTotpCode('');
              setMessage('Autenticación de dos factores desactivada.');
              await loadStatus();
            } catch (cause) {
              setError(errorMessage(cause));
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  const handleRegenerateCodes = async () => {
    try {
      setBusy(true);
      setError(null);
      const res = await api.request<{ recoveryCodes: string[] }>('users/me/mfa/recovery-codes', {
        method: 'POST',
        body: { password: password.trim(), code: totpCode.trim() },
      });
      setPassword('');
      setTotpCode('');
      setRecoveryCodes(res.recoveryCodes);
      setMessage('Nuevos códigos de recuperación generados.');
      await loadStatus();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const getSeed = (uri: string) => {
    const match = uri.match(/[?&]secret=([^&]+)/i);
    return match ? decodeURIComponent(match[1]) : uri;
  };

  const isEnabled = status?.state === 'ENABLED';

  return (
    <Screen>
      <AppHeader
        title="Seguridad y Protección"
        subtitle="Gestiona tu acceso, factores de verificación y credenciales."
      />

      {/* Account Info */}
      <Panel>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Tu cuenta</Text>
        <View style={styles.accountRow}>
          <Text style={[styles.metaLabel, { color: theme.muted }]}>Nombre:</Text>
          <Text style={[styles.metaValue, { color: theme.text }]}>{user?.name ?? '—'}</Text>
        </View>
        <View style={styles.accountRow}>
          <Text style={[styles.metaLabel, { color: theme.muted }]}>Correo:</Text>
          <Text style={[styles.metaValue, { color: theme.text }]}>{user?.email ?? '—'}</Text>
        </View>
        <View style={styles.accountRow}>
          <Text style={[styles.metaLabel, { color: theme.muted }]}>Rol:</Text>
          <Badge>{identity?.role ?? 'USER'}</Badge>
        </View>

        <View style={{ marginTop: space[2] }}>
          <Button
            title="Administrar sesiones activas →"
            variant="secondary"
            onPress={() => router.push('/sesiones')}
          />
        </View>
      </Panel>

      {/* Feedback notices */}
      {error && (
        <Notice tone="error">
          <Text style={{ color: theme.text }}>{error}</Text>
        </Notice>
      )}

      {message && (
        <Notice tone="success">
          <Text style={{ color: theme.text }}>{message}</Text>
        </Notice>
      )}

      {/* MFA Main Section */}
      <Panel>
        <View style={styles.topRow}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            Autenticación de dos factores
          </Text>
          {status && (
            <Badge>{isEnabled ? 'Activado' : 'Desactivado'}</Badge>
          )}
        </View>

        {recoveryCodes ? (
          <View style={styles.codesContainer}>
            <Text style={[styles.subTitle, { color: theme.text }]}>
              Guarda tus códigos de recuperación
            </Text>
            <Body>
              Cada código se puede usar una sola vez para acceder. Guárdalos en un lugar seguro fuera de este dispositivo.
            </Body>
            <View style={[styles.codesBox, { backgroundColor: theme.surfaceRaised, borderColor: theme.border }]}>
              {recoveryCodes.map((code, idx) => (
                <Text key={idx} selectable style={[styles.codeText, { color: theme.text }]}>
                  {code}
                </Text>
              ))}
            </View>
            <Button
              title="Ya guardé los códigos · Continuar"
              variant="primary"
              onPress={() => {
                setRecoveryCodes(null);
                setMessage(null);
              }}
            />
          </View>
        ) : enrollment ? (
          <View style={styles.enrollmentContainer}>
            <Text style={[styles.subTitle, { color: theme.text }]}>Configurar autenticador</Text>
            <Body>
              Ingresa la siguiente clave en tu aplicación de autenticación (Google Authenticator, Authy, etc.):
            </Body>
            <View style={[styles.seedBox, { backgroundColor: theme.surfaceRaised, borderColor: theme.border }]}>
              <Text selectable style={[styles.seedText, { color: theme.link }]}>
                {getSeed(enrollment.otpauthUri)}
              </Text>
            </View>
            <Text style={[styles.hint, { color: theme.muted }]}>
              Algoritmo SHA-1 · 6 dígitos · periodo de 30 segundos.
            </Text>

            <Divider />

            <Text style={[styles.inputLabel, { color: theme.text }]}>
              Código de 6 dígitos de tu aplicación:
            </Text>
            <TextInput
              style={[
                styles.input,
                {
                  color: theme.text,
                  backgroundColor: theme.surfaceRaised,
                  borderColor: theme.border,
                },
              ]}
              placeholder="000000"
              placeholderTextColor={theme.muted}
              keyboardType="number-pad"
              maxLength={6}
              value={totpCode}
              onChangeText={setTotpCode}
            />

            <View style={styles.actionButtons}>
              <Button
                title="Confirmar y activar MFA"
                variant="primary"
                busy={busy}
                onPress={handleConfirmEnrollment}
              />
              <Button
                title="Cancelar"
                variant="subtle"
                disabled={busy}
                onPress={() => {
                  setEnrollment(null);
                  setTotpCode('');
                }}
              />
            </View>
          </View>
        ) : isEnabled ? (
          <View style={styles.mfaActiveContainer}>
            <Body>
              Tu cuenta está protegida con un segundo factor de autenticación.
            </Body>
            <Text style={[styles.hint, { color: theme.muted }]}>
              Códigos de recuperación restantes: {status?.recoveryCodesRemaining ?? 0}
            </Text>

            <Divider />

            <Text style={[styles.subTitle, { color: theme.text }]}>Opciones de gestión</Text>
            <Text style={[styles.inputLabel, { color: theme.text }]}>Contraseña actual:</Text>
            <TextInput
              style={[
                styles.input,
                {
                  color: theme.text,
                  backgroundColor: theme.surfaceRaised,
                  borderColor: theme.border,
                },
              ]}
              secureTextEntry
              placeholder="••••••••"
              placeholderTextColor={theme.muted}
              value={password}
              onChangeText={setPassword}
            />

            <Text style={[styles.inputLabel, { color: theme.text }]}>Código TOTP actual:</Text>
            <TextInput
              style={[
                styles.input,
                {
                  color: theme.text,
                  backgroundColor: theme.surfaceRaised,
                  borderColor: theme.border,
                },
              ]}
              keyboardType="number-pad"
              maxLength={6}
              placeholder="000000"
              placeholderTextColor={theme.muted}
              value={totpCode}
              onChangeText={setTotpCode}
            />

            <View style={styles.actionButtons}>
              <Button
                title="Regenerar códigos de recuperación"
                variant="secondary"
                busy={busy}
                disabled={!password || !totpCode}
                onPress={handleRegenerateCodes}
              />
              <Button
                title="Desactivar MFA"
                variant="danger"
                busy={busy}
                disabled={!password || !totpCode}
                onPress={handleDisableMfa}
              />
            </View>
          </View>
        ) : (
          <View style={styles.mfaInactiveContainer}>
            <Body>
              Añade una capa adicional de protección a tu cuenta solicitando un código temporal al iniciar sesión.
            </Body>

            <Divider />

            <Text style={[styles.inputLabel, { color: theme.text }]}>Contraseña actual para activar:</Text>
            <TextInput
              style={[
                styles.input,
                {
                  color: theme.text,
                  backgroundColor: theme.surfaceRaised,
                  borderColor: theme.border,
                },
              ]}
              secureTextEntry
              placeholder="••••••••"
              placeholderTextColor={theme.muted}
              value={password}
              onChangeText={setPassword}
            />

            <View style={{ marginTop: space[2] }}>
              <Button
                title="Comenzar configuración de MFA"
                variant="primary"
                busy={busy}
                disabled={!password}
                onPress={handleStartEnrollment}
              />
            </View>
          </View>
        )}
      </Panel>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: space[2],
  },
  sectionTitle: {
    fontFamily: Fonts.serif,
    fontSize: 18,
    fontWeight: '600',
    marginBottom: space[2],
  },
  subTitle: {
    fontFamily: Fonts.sans,
    fontSize: 15,
    fontWeight: '600',
    marginVertical: space[1],
  },
  accountRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: space[1],
  },
  metaLabel: {
    fontFamily: Fonts.sans,
    fontSize: 13,
  },
  metaValue: {
    fontFamily: Fonts.mono,
    fontSize: 13,
  },
  codesContainer: {
    gap: space[2],
    marginVertical: space[2],
  },
  codesBox: {
    padding: space[3],
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space[2],
  },
  codeText: {
    fontFamily: Fonts.mono,
    fontSize: 14,
    fontWeight: '600',
    minWidth: '45%',
  },
  enrollmentContainer: {
    gap: space[2],
    marginVertical: space[2],
  },
  seedBox: {
    padding: space[3],
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
  },
  seedText: {
    fontFamily: Fonts.mono,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  hint: {
    fontFamily: Fonts.sans,
    fontSize: 12,
  },
  inputLabel: {
    fontFamily: Fonts.sans,
    fontSize: 13,
    fontWeight: '500',
    marginTop: space[1],
  },
  input: {
    height: 44,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: space[3],
    fontFamily: Fonts.sans,
    fontSize: 14,
  },
  actionButtons: {
    gap: space[2],
    marginTop: space[2],
  },
  mfaActiveContainer: {
    gap: space[2],
  },
  mfaInactiveContainer: {
    gap: space[2],
  },
});
