import { Redirect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Badge, Body, Button, Eyebrow, Hint, IconButton, Notice, Panel, Screen } from '@/components/ui/kit';
import { useMobileShell } from '@/components/ui/shell-context';
import { Fonts, space } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { useTheme } from '@/hooks/use-theme';
import { api, errorMessage, type Subject } from '@/lib/api';

export default function HomeScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { status, user, identity, signOut } = useSession();
  const { openAccountMenu } = useMobileShell();

  const [subjects, setSubjects] = useState<Subject[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  /**
   * `isActive` lets the mount effect drop a response that arrives after the
   * screen unmounted, so a late failure never sets state on a dead component.
   */
  const load = useCallback(async (isActive: () => boolean = () => true) => {
    try {
      const data = await api.request<Subject[]>('subjects');
      if (!isActive()) return;
      setSubjects(data);
      setError(null);
    } catch (cause) {
      if (!isActive()) return;
      setError(errorMessage(cause));
    }
  }, []);

  useEffect(() => {
    if (status !== 'authenticated') return;
    let cancelled = false;
    // `load` only updates state after its `await`; the rule cannot see that
    // boundary. `cancelled` prevents a late response from touching the UI.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(() => !cancelled);
    return () => {
      cancelled = true;
    };
  }, [status, load]);

  if (status !== 'authenticated' || !user) return <Redirect href="/login" />;

  const active = subjects?.filter((subject) => !subject.archived) ?? [];
  const archived = subjects?.filter((subject) => subject.archived) ?? [];

  async function logout() {
    setSigningOut(true);
    setNotice(null);
    try {
      const result = await signOut();
      if (!result.revoked) {
        setNotice('Cerraste la sesión en este dispositivo, pero no pudimos confirmar la revocación en el servidor.');
        setSigningOut(false);
        return;
      }
      router.replace('/login');
    } catch (cause) {
      setNotice(errorMessage(cause));
      setSigningOut(false);
    }
  }

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.greeting}>
          <Eyebrow>Mi espacio</Eyebrow>
          <Text style={[styles.name, { color: theme.text }]}>{user.name}</Text>
          <Hint>{user.email}</Hint>
        </View>
        <View style={styles.headerActions}>
          <Badge>{identity?.role ?? 'USER'}</Badge>
          <IconButton name="account" label="Menú de cuenta" onPress={openAccountMenu} />
        </View>
      </View>

      {notice ? <Notice tone="info">{notice}</Notice> : null}
      {error ? <Notice>{error}</Notice> : null}

      <Panel>
        <Text style={[styles.panelTitle, { color: theme.text }]}>Materias</Text>
        {subjects === null && !error ? (
          <ActivityIndicator color={theme.brand} />
        ) : (
          <>
            <Text style={[styles.count, { color: theme.text }]}>
              {active.length} activa{active.length === 1 ? '' : 's'}
              {archived.length > 0 ? ` · ${archived.length} archivada${archived.length === 1 ? '' : 's'}` : ''}
            </Text>
            {active.slice(0, 5).map((subject) => (
              <View key={subject.id} style={[styles.row, { borderTopColor: theme.border }]}>
                <Text style={[styles.rowTitle, { color: theme.text }]} numberOfLines={1}>
                  {subject.name}
                </Text>
                {subject.description ? (
                  <Text style={[styles.rowHint, { color: theme.muted }]} numberOfLines={2}>
                    {subject.description}
                  </Text>
                ) : null}
              </View>
            ))}
            {active.length === 0 ? (
              <Body>Todavía no tienes materias activas. La gestión completa llega en la siguiente entrega.</Body>
            ) : null}
          </>
        )}
        <Button title="Ver mis materias" onPress={() => router.push('/materias')} />
        <Button title="Volver a cargar" onPress={() => void load()} variant="secondary" />
      </Panel>

      <View style={styles.footer}>
        <Button
          title="Configuración de la API"
          onPress={() => router.push('/configuracion')}
          variant="secondary"
        />
        <Button title="Cerrar sesión" onPress={logout} variant="secondary" busy={signingOut} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: space[3] },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  greeting: { gap: space[1], flexShrink: 1 },
  name: { fontFamily: Fonts.bold, fontSize: 26, lineHeight: 32 },
  panelTitle: { fontFamily: Fonts.semibold, fontSize: 18 },
  count: { fontFamily: Fonts.medium, fontSize: 16 },
  row: { borderTopWidth: 1, paddingTop: space[3], gap: 2 },
  rowTitle: { fontFamily: Fonts.semibold, fontSize: 15 },
  rowHint: { fontFamily: Fonts.regular, fontSize: 13, lineHeight: 18 },
  footer: { marginTop: 'auto', paddingTop: space[6], gap: space[3] },
});
