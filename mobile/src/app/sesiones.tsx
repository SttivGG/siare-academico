import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { AppHeader, Badge, Body, Button, Divider, Notice, Panel, Screen } from '@/components/ui/kit';
import { Fonts, space } from '@/constants/theme';
import { useAuthSession } from '@/features/auth/session';
import { useTheme } from '@/hooks/use-theme';
import { api, errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/display-date';

type SessionEntry = {
  id: string;
  createdAt: string;
  lastSeenAt?: string | null;
  lastUsedAt?: string | null;
  absoluteExpiresAt?: string | null;
  expiresAt?: string | null;
  current?: boolean;
};

export default function SesionesScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { signOut } = useAuthSession();

  const [sessions, setSessions] = useState<SessionEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await api.request<SessionEntry[]>('users/me/sessions');
      setSessions(Array.isArray(data) ? data : []);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadSessions();
  }, [loadSessions]);

  const confirmRevokeOthers = () => {
    Alert.alert(
      'Cerrar otras sesiones',
      'Continuarás en esta sesión. Los otros dispositivos deberán volver a iniciar sesión.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Cerrar otras sesiones',
          style: 'destructive',
          onPress: async () => {
            try {
              setBusy(true);
              setError(null);
              setMessage(null);
              await api.request('users/me/sessions/revoke-others', { method: 'POST' });
              setMessage('Las otras sesiones se han cerrado.');
              await loadSessions();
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

  const confirmRevokeAll = () => {
    Alert.alert(
      'Cerrar todas las sesiones',
      'También saldrás de este dispositivo. Se revocarán todas las sesiones activas.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Cerrar todas',
          style: 'destructive',
          onPress: async () => {
            try {
              setBusy(true);
              setError(null);
              await api.request('users/me/sessions/revoke-all', { method: 'POST' });
              await signOut();
              router.replace('/login');
            } catch (cause) {
              setError(errorMessage(cause));
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  const confirmRevokeOne = (item: SessionEntry) => {
    const isCurrent = item.current === true;
    Alert.alert(
      'Cerrar esta sesión',
      `Se revocará el acceso iniciado el ${formatDateTime(item.createdAt)}.${
        isCurrent ? ' Si corresponde a este dispositivo, deberás iniciar sesión de nuevo.' : ''
      }`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Confirmar cierre',
          style: 'destructive',
          onPress: async () => {
            try {
              setBusy(true);
              setError(null);
              setMessage(null);
              await api.request(`users/me/sessions/${item.id}`, { method: 'DELETE' });
              if (isCurrent) {
                await signOut();
                router.replace('/login');
                return;
              }
              setMessage('La sesión seleccionada se ha cerrado.');
              await loadSessions();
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

  return (
    <Screen>
      <AppHeader
        title="Controla tus accesos"
        subtitle="Cada entrada corresponde a una sesión registrada en el servidor."
      />

      <Panel>
        <View style={styles.topRow}>
          <Text style={[styles.panelTitle, { color: theme.text }]}>Sesiones activas</Text>
          {!loading && !error && (
            <Badge>{`${sessions.length} ${sessions.length === 1 ? 'sesión' : 'sesiones'}`}</Badge>
          )}
        </View>

        <View style={styles.actionButtons}>
          <Button
            title="Cerrar otras sesiones"
            variant="secondary"
            disabled={loading || busy || sessions.length <= 1}
            onPress={confirmRevokeOthers}
          />
          <Button
            title="Cerrar todas las sesiones"
            variant="danger"
            disabled={loading || busy || sessions.length === 0}
            onPress={confirmRevokeAll}
          />
        </View>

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

        {loading ? (
          <Body>Actualizando sesiones…</Body>
        ) : sessions.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>No hay sesiones activas</Text>
            <Body>La lista no contiene accesos activos. Puedes volver a consultarla.</Body>
            <Button title="Actualizar sesiones" variant="secondary" onPress={loadSessions} />
          </View>
        ) : (
          <View style={styles.list}>
            {sessions.map((item, index) => {
              const lastSeen = item.lastSeenAt || item.lastUsedAt || null;
              const expires = item.absoluteExpiresAt || item.expiresAt || null;

              return (
                <View key={item.id} style={styles.itemWrapper}>
                  {index > 0 && <Divider />}
                  <View style={styles.cardHeader}>
                    <Text style={[styles.sessionTitle, { color: theme.text }]}>
                      Sesión iniciada el {formatDateTime(item.createdAt)}
                    </Text>
                    {item.current === true && <Badge>Sesión actual</Badge>}
                  </View>

                  <View style={styles.metaRow}>
                    <Text style={[styles.metaLabel, { color: theme.muted }]}>Última actividad:</Text>
                    <Text style={[styles.metaValue, { color: theme.text }]}>{formatDateTime(lastSeen)}</Text>
                  </View>

                  <View style={styles.metaRow}>
                    <Text style={[styles.metaLabel, { color: theme.muted }]}>Vencimiento máximo:</Text>
                    <Text style={[styles.metaValue, { color: theme.text }]}>{formatDateTime(expires)}</Text>
                  </View>

                  <View style={styles.cardAction}>
                    <Button
                      title="Cerrar esta sesión"
                      variant="secondary"
                      disabled={loading || busy}
                      onPress={() => confirmRevokeOne(item)}
                    />
                  </View>
                </View>
              );
            })}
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
  panelTitle: {
    fontFamily: Fonts.serif,
    fontSize: 18,
    fontWeight: '600',
  },
  actionButtons: {
    gap: space[2],
    marginVertical: space[2],
  },
  emptyContainer: {
    paddingVertical: space[4],
    gap: space[2],
  },
  emptyTitle: {
    fontFamily: Fonts.serif,
    fontSize: 16,
    fontWeight: '600',
  },
  list: {
    gap: space[3],
    marginTop: space[2],
  },
  itemWrapper: {
    gap: space[2],
    paddingVertical: space[2],
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: space[1],
  },
  sessionTitle: {
    fontFamily: Fonts.sans,
    fontSize: 14,
    fontWeight: '600',
    flex: 1,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  metaLabel: {
    fontFamily: Fonts.sans,
    fontSize: 12,
  },
  metaValue: {
    fontFamily: Fonts.mono,
    fontSize: 12,
  },
  cardAction: {
    marginTop: space[1],
  },
});
