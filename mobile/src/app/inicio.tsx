import { Redirect, useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Body, Button, Eyebrow, IconButton, Panel, Screen } from '@/components/ui/kit';
import { Icon } from '@/components/ui/Icon';
import { useMobileShell } from '@/components/ui/shell-context';
import { Fonts, space } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { ProgressDashboard } from '@/features/progress/ProgressDashboard';
import { useTheme } from '@/hooks/use-theme';

export default function HomeScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { status, user } = useSession();
  const { openAccountMenu } = useMobileShell();

  if (status !== 'authenticated' || !user) return <Redirect href="/login" />;

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.greeting}>
          <Eyebrow>Mi espacio</Eyebrow>
          <Text style={[styles.name, { color: theme.text }]}>Hola, {user.name}.</Text>
          <Text style={[styles.lead, { color: theme.muted }]}>
            Todo empieza con una materia. Dale un lugar a lo que quieres aprender.
          </Text>
        </View>
        <IconButton name="account" label="Menú de cuenta" onPress={openAccountMenu} />
      </View>

      <Panel>
        <Eyebrow>ORGANIZA TU APRENDIZAJE</Eyebrow>
        <Text style={[styles.heroTitle, { color: theme.text }]}>Tus materias, en un solo lugar</Text>
        <Body>
          Crea un espacio para cada asignatura, añade una descripción y mantén a mano lo que estás estudiando.
        </Body>
        <View style={styles.actions}>
          <Button title="Ir a mis materias →" onPress={() => router.push('/materias')} />
          <Button title="Crear materia" variant="secondary" onPress={() => router.push('/materias/nueva')} />
        </View>
      </Panel>

      <Panel variant="secondary">
        <Eyebrow>Un espacio a tu ritmo</Eyebrow>
        <Text style={[styles.noteTitle, { color: theme.text }]}>Fuentes · Aprendizaje · Estudio</Text>
        <Body>
          Abre una materia para leer tus documentos, generar una actividad o continuar estudiando.
        </Body>
      </Panel>

      <ProgressDashboard />

      <View style={styles.toolsSection}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Herramientas de tu espacio</Text>

        <Panel style={styles.toolCard}>
          <View style={styles.toolHeader}>
            <Icon name="book" color={theme.link} size={22} />
            <Text style={[styles.toolTitle, { color: theme.text }]}>Tu cuaderno</Text>
          </View>
          <Body>Consulta materias activas o archivadas y encuentra tus fuentes.</Body>
          <Pressable onPress={() => router.push('/materias')} style={styles.textLink}>
            <Text style={[styles.textLinkText, { color: theme.link }]}>Explorar materias →</Text>
          </Pressable>
        </Panel>

        <Panel style={styles.toolCard}>
          <View style={styles.toolHeader}>
            <Icon name="shield" color={theme.link} size={22} />
            <Text style={[styles.toolTitle, { color: theme.text }]}>Tu cuenta</Text>
          </View>
          <Body>Revisa tu identidad, el segundo factor y tus vías de acceso.</Body>
          <Pressable onPress={() => router.push('/seguridad')} style={styles.textLink}>
            <Text style={[styles.textLinkText, { color: theme.link }]}>Cuenta y seguridad →</Text>
          </Pressable>
        </Panel>

        <Panel style={styles.toolCard}>
          <View style={styles.toolHeader}>
            <Icon name="sessions" color={theme.link} size={22} />
            <Text style={[styles.toolTitle, { color: theme.text }]}>Tus accesos</Text>
          </View>
          <Body>Consulta las sesiones registradas y cierra las que ya no necesites.</Body>
          <Pressable onPress={() => router.push('/sesiones')} style={styles.textLink}>
            <Text style={[styles.textLinkText, { color: theme.link }]}>Revisar sesiones →</Text>
          </Pressable>
        </Panel>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: space[3],
  },
  greeting: { gap: space[1], flexShrink: 1 },
  name: { fontFamily: Fonts.bold, fontSize: 26, lineHeight: 32 },
  lead: { fontFamily: Fonts.regular, fontSize: 15, lineHeight: 22, marginTop: space[1] },
  heroTitle: { fontFamily: Fonts.bold, fontSize: 20, lineHeight: 26, marginVertical: space[1] },
  actions: { gap: space[2], marginTop: space[3] },
  noteTitle: { fontFamily: Fonts.semibold, fontSize: 16, lineHeight: 22, marginVertical: space[1] },
  toolsSection: { gap: space[3], marginTop: space[2] },
  sectionTitle: { fontFamily: Fonts.semibold, fontSize: 18, lineHeight: 24 },
  toolCard: { gap: space[2] },
  toolHeader: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  toolTitle: { fontFamily: Fonts.semibold, fontSize: 16, lineHeight: 22 },
  textLink: { marginTop: space[1], alignSelf: 'flex-start' },
  textLinkText: { fontFamily: Fonts.semibold, fontSize: 14 },
});
