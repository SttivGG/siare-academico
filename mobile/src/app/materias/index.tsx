import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  AppHeader,
  Badge,
  Body,
  Button,
  Eyebrow,
  Notice,
  Panel,
  Screen,
  TextField,
} from '@/components/ui/kit';
import { Fonts, radius, space } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { subjectsApi } from '@/features/subjects/api';
import { errorMessage, type Subject } from '@/lib/api';

type Filter = 'active' | 'archived' | 'all';

export default function SubjectsScreen() {
  const theme = useTheme();
  const router = useRouter();

  const [subjects, setSubjects] = useState<Subject[] | null>(null);
  const [filter, setFilter] = useState<Filter>('active');
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);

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

  const normalized = query.trim().toLocaleLowerCase('es');
  const visible = (subjects ?? []).filter((subject) => {
    const matchesFilter =
      filter === 'all' ||
      (filter === 'active' && !subject.archived) ||
      (filter === 'archived' && subject.archived);

    const matchesQuery =
      !normalized ||
      `${subject.name} ${subject.description ?? ''}`.toLocaleLowerCase('es').includes(normalized);

    return matchesFilter && matchesQuery;
  });

  return (
    <Screen>
      <AppHeader title="Mis materias" subtitle="Un espacio para cada cosa que estás aprendiendo." />

      <View style={styles.topAction}>
        <Button
          title="+ Crear materia"
          onPress={() => router.push('/materias/nueva')}
        />
      </View>

      <Panel style={styles.toolbar}>
        <TextField
          label="Buscar materias"
          placeholder="Nombre o descripción"
          value={query}
          onChangeText={setQuery}
        />

        <View style={styles.filterRow}>
          <Text style={[styles.filterLabel, { color: theme.muted }]}>Mostrar:</Text>
          <View style={styles.filterTabs}>
            <Pressable
              onPress={() => setFilter('active')}
              style={[
                styles.filterTab,
                filter === 'active' && { backgroundColor: theme.brand, borderColor: theme.link },
                { borderColor: theme.border },
              ]}>
              <Text
                style={[
                  styles.filterTabText,
                  { color: filter === 'active' ? theme.onBrand : theme.muted },
                ]}>
                Activas
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setFilter('archived')}
              style={[
                styles.filterTab,
                filter === 'archived' && { backgroundColor: theme.brand, borderColor: theme.link },
                { borderColor: theme.border },
              ]}>
              <Text
                style={[
                  styles.filterTabText,
                  { color: filter === 'archived' ? theme.onBrand : theme.muted },
                ]}>
                Archivadas
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setFilter('all')}
              style={[
                styles.filterTab,
                filter === 'all' && { backgroundColor: theme.brand, borderColor: theme.link },
                { borderColor: theme.border },
              ]}>
              <Text
                style={[
                  styles.filterTabText,
                  { color: filter === 'all' ? theme.onBrand : theme.muted },
                ]}>
                Todas
              </Text>
            </Pressable>
          </View>
        </View>

        {subjects !== null ? (
          <Text style={[styles.counter, { color: theme.muted }]}>
            {visible.length} {visible.length === 1 ? 'materia' : 'materias'}
          </Text>
        ) : null}
      </Panel>

      {error ? <Notice>{error}</Notice> : null}

      {subjects === null && !error ? <Body>Cargando tus materias…</Body> : null}

      {subjects !== null && visible.length === 0 ? (
        <Panel style={styles.emptyState}>
          <Eyebrow>Tu próximo paso</Eyebrow>
          <Text style={[styles.emptyTitle, { color: theme.text }]}>
            {normalized
              ? 'No encontramos materias'
              : filter === 'archived'
                ? 'No hay materias archivadas'
                : 'Un espacio para cada materia'}
          </Text>
          <Text style={[styles.emptyDesc, { color: theme.muted }]}>
            {normalized
              ? 'Prueba con otro nombre o cambia el filtro. La búsqueda usa tus materias disponibles.'
              : filter === 'archived'
                ? 'Las materias que archives seguirán disponibles aquí.'
                : 'Crea una materia para empezar a organizar tu aprendizaje.'}
          </Text>
          {normalized ? (
            <Button title="Limpiar búsqueda" variant="secondary" onPress={() => setQuery('')} />
          ) : filter !== 'archived' ? (
            <Button
              title="Crear mi primera materia"
              onPress={() => router.push('/materias/nueva')}
            />
          ) : null}
        </Panel>
      ) : null}

      {visible.map((subject, index) => (
        <Panel key={subject.id} style={styles.card}>
          <View style={styles.cardTop}>
            <Text style={[styles.number, { color: theme.muted }]}>
              {String(index + 1).padStart(2, '0')}
            </Text>
            <Badge>
              {subject.archived ? 'Archivada' : 'Activa'}
            </Badge>
          </View>

          <Text style={[styles.cardTitle, { color: theme.text }]}>{subject.name}</Text>
          <Text style={[styles.cardDesc, { color: theme.muted }]}>
            {subject.description || 'Sin descripción por ahora.'}
          </Text>

          <Pressable
            onPress={() =>
              router.push({ pathname: '/materias/[id]', params: { id: subject.id } })
            }
            style={styles.cardLink}>
            <Text style={[styles.cardLinkText, { color: theme.link }]}>Abrir materia →</Text>
          </Pressable>
        </Panel>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topAction: { marginBottom: space[1] },
  toolbar: { gap: space[3] },
  filterRow: { gap: space[2] },
  filterLabel: { fontFamily: Fonts.medium, fontSize: 13 },
  filterTabs: { flexDirection: 'row', gap: space[2] },
  filterTab: {
    flex: 1,
    paddingVertical: space[2],
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.control,
    borderWidth: 1,
  },
  filterTabText: { fontFamily: Fonts.medium, fontSize: 13 },
  counter: { fontFamily: Fonts.regular, fontSize: 13 },
  card: { gap: space[2] },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  number: { fontFamily: Fonts.bold, fontSize: 16 },
  cardTitle: { fontFamily: Fonts.bold, fontSize: 18, lineHeight: 24 },
  cardDesc: { fontFamily: Fonts.regular, fontSize: 14, lineHeight: 20 },
  cardLink: { marginTop: space[1], alignSelf: 'flex-start' },
  cardLinkText: { fontFamily: Fonts.semibold, fontSize: 14 },
  emptyState: { gap: space[2] },
  emptyTitle: { fontFamily: Fonts.bold, fontSize: 18, lineHeight: 24 },
  emptyDesc: { fontFamily: Fonts.regular, fontSize: 14, lineHeight: 20, marginBottom: space[2] },
});
