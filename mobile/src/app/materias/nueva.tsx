import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { AppHeader, Body, Screen } from '@/components/ui/kit';
import { Fonts, space } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { SubjectForm } from '@/features/subjects/SubjectForm';
import { subjectsApi } from '@/features/subjects/api';
import type { SubjectInput } from '@/lib/api';

export default function NewSubjectScreen() {
  const theme = useTheme();
  const router = useRouter();

  async function submit(input: SubjectInput) {
    await subjectsApi.create(input);
    router.back();
  }

  return (
    <Screen>
      <AppHeader title="Nueva materia" subtitle="Solo tú puedes verla" />
      <View style={styles.intro}>
        <Text style={[styles.title, { color: theme.text }]}>Crea una materia</Text>
        <Body>Después podrás subir apuntes, guías y presentaciones dentro de ella.</Body>
      </View>
      <SubjectForm submitLabel="Crear materia" onSubmit={submit} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { gap: space[2], marginTop: space[4] },
  title: { fontFamily: Fonts.bold, fontSize: 26, lineHeight: 32 },
});
