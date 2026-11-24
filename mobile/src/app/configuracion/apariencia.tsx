import { useState } from 'react';
import { Appearance, StyleSheet, Text, View } from 'react-native';

import { AppHeader, Badge, Body, Button, Divider, Notice, Panel, Screen } from '@/components/ui/kit';
import { Fonts, space } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';

export default function AparienciaScreen() {
  const theme = useTheme();
  const currentScheme = useColorScheme();

  const [selectedTheme, setSelectedTheme] = useState<'light' | 'dark' | 'system'>('system');
  const [selectedBackground, setSelectedBackground] = useState<'study' | 'color'>('study');
  const [transparency, setTransparency] = useState(72);
  const [blur, setBlur] = useState(10);
  const [veil, setVeil] = useState(50);
  const [message, setMessage] = useState<string | null>(null);

  const handleThemeChange = (mode: 'light' | 'dark' | 'system') => {
    setSelectedTheme(mode);
    setMessage(`Tema ${mode === 'system' ? 'del sistema' : mode === 'dark' ? 'oscuro' : 'claro'} aplicado.`);
    if (mode === 'system') {
      Appearance.setColorScheme('unspecified');
    } else {
      Appearance.setColorScheme(mode);
    }
  };

  const handleReset = () => {
    setSelectedTheme('system');
    setSelectedBackground('study');
    setTransparency(72);
    setBlur(10);
    setVeil(50);
    Appearance.setColorScheme('unspecified');
    setMessage('Apariencia predeterminada restaurada.');
  };

  return (
    <Screen>
      <AppHeader
        title="Apariencia"
        subtitle="Elige el ambiente en el que te gusta aprender. Los cambios se aplican al instante."
      />

      {message && (
        <Notice tone="success">
          <Text style={{ color: theme.text }}>{message}</Text>
        </Notice>
      )}

      {/* 01 / Color */}
      <Panel>
        <Text style={[styles.sectionStep, { color: theme.link }]}>01 / Color</Text>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Tema de la interfaz</Text>
        <Body>Claro, oscuro o al ritmo de tu sistema.</Body>

        <View style={styles.buttonRow}>
          <Button
            title="Claro"
            variant={selectedTheme === 'light' ? 'primary' : 'secondary'}
            onPress={() => handleThemeChange('light')}
          />
          <Button
            title="Oscuro"
            variant={selectedTheme === 'dark' ? 'primary' : 'secondary'}
            onPress={() => handleThemeChange('dark')}
          />
          <Button
            title="Sistema"
            variant={selectedTheme === 'system' ? 'primary' : 'secondary'}
            onPress={() => handleThemeChange('system')}
          />
        </View>
        <Text style={[styles.hint, { color: theme.muted }]}>
          Activo actualmente: {currentScheme === 'dark' ? 'Modo oscuro' : 'Modo claro'}
        </Text>
      </Panel>

      {/* 02 / Ambiente */}
      <Panel>
        <Text style={[styles.sectionStep, { color: theme.link }]}>02 / Ambiente</Text>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Imagen de fondo</Text>
        <Body>Un lugar para concentrarte y estudiar a tu ritmo.</Body>

        <View style={styles.buttonRow}>
          <Button
            title="Estudio SIARE"
            variant={selectedBackground === 'study' ? 'primary' : 'secondary'}
            onPress={() => {
              setSelectedBackground('study');
              setMessage('Fondo Estudio SIARE seleccionado.');
            }}
          />
          <Button
            title="Solo color plano"
            variant={selectedBackground === 'color' ? 'primary' : 'secondary'}
            onPress={() => {
              setSelectedBackground('color');
              setMessage('Fondo de solo color seleccionado.');
            }}
          />
        </View>
      </Panel>

      {/* 03 / Vista Previa en directo */}
      <Panel>
        <Text style={[styles.sectionStep, { color: theme.link }]}>03 / Vista previa en directo</Text>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Un espacio para aprender</Text>
        <View
          style={[
            styles.previewCard,
            {
              backgroundColor: theme.surfaceRaised,
              borderColor: theme.border,
            },
          ]}>
          <View style={styles.previewTop}>
            <Text style={[styles.previewCategory, { color: theme.link }]}>Mi cuaderno</Text>
            <Badge>SIARE Académico</Badge>
          </View>
          <Text style={[styles.previewHeading, { color: theme.text }]}>Cada idea empieza aquí.</Text>
          <Body>Tu contenido sigue siendo el protagonista, con el ambiente que tú eliges.</Body>
          <Text style={[styles.hint, { color: theme.muted }]}>
            Transparencia: {transparency}% · Desenfoque: {blur}px · Velo: {veil}%
          </Text>
        </View>
      </Panel>

      {/* 04 / Restaurar */}
      <Panel>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Volver al punto de partida</Text>
        <Body>Restablece tema Sistema, fondo educativo y valores predeterminados.</Body>
        <View style={{ marginTop: space[2] }}>
          <Button
            title="Restaurar apariencia predeterminada"
            variant="secondary"
            onPress={handleReset}
          />
        </View>
      </Panel>
    </Screen>
  );
}

const styles = StyleSheet.create({
  sectionStep: {
    fontFamily: Fonts.mono,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  sectionTitle: {
    fontFamily: Fonts.serif,
    fontSize: 18,
    fontWeight: '600',
    marginVertical: space[1],
  },
  buttonRow: {
    flexDirection: 'row',
    gap: space[2],
    marginVertical: space[2],
    flexWrap: 'wrap',
  },
  hint: {
    fontFamily: Fonts.sans,
    fontSize: 12,
    marginTop: space[1],
  },
  previewCard: {
    padding: space[4],
    borderRadius: 12,
    borderWidth: 1,
    gap: space[2],
    marginTop: space[2],
  },
  previewTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  previewCategory: {
    fontFamily: Fonts.mono,
    fontSize: 12,
    fontWeight: '600',
  },
  previewHeading: {
    fontFamily: Fonts.serif,
    fontSize: 16,
    fontWeight: '600',
  },
});
