import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppHeader, Body, Button, Notice, Panel, Screen } from '@/components/ui/kit';
import { Fonts, space } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { subjectsApi } from '@/features/subjects/api';
import { errorMessage, type Subject } from '@/lib/api';
import { formatDateTime } from '@/lib/display-date';

type Filter = 'active' | 'archived';

export default function SubjectsScreen() {
  const theme = useTheme();
  const router = useRouter();

  const [subjects, setSubjects] = useState<Subject[] | null>(null);
  const [filter, setFilter] = useState<Filter>('active');
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setSubjects(await subjectsApi.list());
      setError(null);
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const shown = (subjects ?? []).filter((item) => item.archived === (filter === 'archived'));
  const archivedCount = (subjects ?? []).filter((item) => item.archived).length;

  return (
    <Screen>
      <AppHeader title="Materias" subtitle="Organiza tus documentos por curso" />

      <View style={styles.filters}>
        <Button
          title="Activas"
          variant={filter === 'active' ? 'primary' : 'secondary'}
          onPress={() => setFilter('active')}
        />
        <Button
          title={`Archivadas${archivedCount > 0 ? ` (${archivedCount})` : ''}`}
          variant={filter === 'archived' ? 'primary' : 'secondary'}
          onPress={() => setFilter('archived')}
        />
      </View>

      {error ? <Notice>{error}</Notice> : null}

      <Panel>
        {subjects === null && !error ? <Body>Cargando materias…</Body> : null}
        {shown.map((subject) => (
          <View key={subject.id} style={[styles.row, { borderTopColor: theme.border }]}>
            <Button
              title={subject.name}
              variant="secondary"
              onPress={() =>
                router.push({ pathname: '/materias/[id]/index', params: { id: subject.id } })
              }
            />
            <Text style={[styles.meta, { color: theme.muted }]}>
              Actualizada {formatDateTime(subject.updatedAt)}
            </Text>
          </View>
        ))}
        {subjects !== null && shown.length === 0 ? (
          <Body>
            {filter === 'active'
              ? 'Todavía no tienes materias activas. Crea una para empezar.'
              : 'No hay materias archivadas.'}
          </Body>
        ) : null}
      </Panel>

      <View style={styles.actions}>
        <Button title="Nueva materia" onPress={() => router.push('/materias/nueva')} />
        <Button title="Actualizar" onPress={() => void refresh()} variant="secondary" busy={refreshing} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  filters: { flexDirection: 'row', gap: space[2] },
  row: { borderTopWidth: 1, paddingTop: space[3], gap: space[2] },
  meta: { fontFamily: Fonts.regular, fontSize: 13 },
  actions: { gap: space[3], marginTop: 'auto' },
});
