import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Badge, Body, Button, Eyebrow, Hint, Notice, Panel, Screen, TextField } from '@/components/ui/kit';
import { Fonts, space } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { isVolatileStorage } from '@/lib/api';
import { parseApiUrl } from '@/lib/config';
import { useEndpoint } from '@/lib/endpoint';

/**
 * The only distributable configuration, per docs/ONBOARDING_MOBILE.md.
 * The bundled URL remains the fallback; a stored value wins on the next start.
 */
export default function ConfiguracionScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { apiUrl, source, setApiUrl, resetApiUrl } = useEndpoint();

  const [value, setValue] = useState(apiUrl);
  const [edited, setEdited] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [volatileStorage, setVolatileStorage] = useState(false);

  useEffect(() => {
    let active = true;
    void isVolatileStorage()
      .then((value) => {
        if (active) {
          setVolatileStorage(value);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  // The persisted endpoint is read asynchronously. Until the user edits the
  // field, keep the input in sync with the value actually used by the client.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!edited) setValue(apiUrl);
  }, [apiUrl, edited]);

  async function save() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await setApiUrl(value);
      setEdited(false);
      setNotice('URL guardada. La sesión se cerró porque los tokens pertenecen al servidor anterior.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo guardar la URL.');
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await resetApiUrl();
      setEdited(false);
      setNotice('Volvimos a la URL incluida en la APK.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo restaurar la URL.');
    } finally {
      setBusy(false);
    }
  }

  async function testConnection() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { baseUrl } = parseApiUrl(value);
      const response = await fetch(`${baseUrl}/api/v1/auth/oidc/providers`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        setError(`El servidor respondió con HTTP ${response.status} en ${baseUrl}.`);
      } else {
        setNotice(`Conexión exitosa con SIARE en ${baseUrl}.`);
      }
    } catch (cause) {
      setError(
        cause instanceof Error && cause.name === 'ConfigurationError'
          ? cause.message
          : 'No se pudo alcanzar el servidor. Si usas celular físico por USB ejecuta "adb reverse tcp:8180 tcp:8180", o usa una URL HTTPS de túnel activa.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <View style={styles.intro}>
        <Eyebrow>Configuración</Eyebrow>
        <Text style={[styles.title, { color: theme.text }]}>Servidor de la API</Text>
        <Body>Esta es la única configuración que necesita la app para conectarse a SIARE.</Body>
      </View>

      <Panel>
        <View style={styles.current}>
          <Body>En uso:</Body>
          <Text style={[styles.endpoint, { color: theme.text }]}>{apiUrl}</Text>
          <Badge>{source === 'stored' ? 'Guardada en este dispositivo' : 'Incluida en la APK'}</Badge>
        </View>
      </Panel>

      {error ? <Notice>{error}</Notice> : null}
      {notice ? <Notice tone="info">{notice}</Notice> : null}

      <TextField
        label="URL de la API"
        value={value}
        onChangeText={(next) => {
          setEdited(true);
          setValue(next);
        }}
        error={error ?? undefined}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        placeholder="https://api.ejemplo.edu"
        editable={!busy}
        onSubmitEditing={() => void save()}
      />

      <Hint>
        Usa HTTPS con certificado válido. HTTP solo se acepta hacia el propio dispositivo o el emulador,
        nunca hacia otra máquina de la red.
      </Hint>

      {volatileStorage ? (
        <Notice tone="info">
          Este Expo Go no puede guardar datos en el dispositivo: la URL se usa ahora pero se pierde al
          cerrar la app. Instalá Expo Go 58 para que persista.
        </Notice>
      ) : null}

      <View style={styles.actions}>
        <Button title="Probar conexión" onPress={() => void testConnection()} variant="secondary" busy={busy} />
        <Button title="Guardar y usar" onPress={() => void save()} busy={busy} disabled={!edited} />
        <Button title="Usar la URL de la APK" onPress={() => void reset()} variant="secondary" disabled={busy} />
        <Button title="Ir a iniciar sesión" onPress={() => router.replace('/login')} variant="secondary" />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { gap: space[2], marginTop: space[4] },
  title: { fontFamily: Fonts.bold, fontSize: 30, lineHeight: 36 },
  current: { gap: space[2] },
  endpoint: { fontFamily: Fonts.semibold, fontSize: 15 },
  actions: { gap: space[3], marginTop: space[2] },
});
