import {
  AppHeader,
  Badge,
  Body,
  Button,
  Divider,
  Eyebrow,
  Hint,
  Notice,
  Panel,
  Screen,
  TextField,
} from '@/components/ui/kit';

/** Dev-only visual check for the Fase 1 primitives. Never shipped to EAS builds. */
export default function KitScreen() {
  if (!__DEV__) return null;

  return (
    <Screen>
      <AppHeader title="Kit visual" subtitle="Solo __DEV__" />
      <Panel>
        <Eyebrow>Componentes base</Eyebrow>
        <Body>Fondo scene + imagen study-background.webp sin blur.</Body>
        <Badge>En desarrollo</Badge>
        <Divider />
        <Hint>Textos, botones y superficies usan los tokens exactos del web.</Hint>
      </Panel>
      <Panel variant="secondary">
        <Notice tone="info">Aviso informativo con glass-reading.</Notice>
        <Notice tone="warning">Aviso de advertencia.</Notice>
        <Notice tone="success">Aviso de éxito.</Notice>
        <Notice>Error de ejemplo.</Notice>
      </Panel>
      <TextField label="Correo electrónico" placeholder="nombre@correo.com" />
      <Button title="Primario" onPress={() => undefined} />
      <Button title="Secundario" variant="secondary" onPress={() => undefined} />
      <Button title="Peligro" variant="danger" onPress={() => undefined} />
      <Button title="Deshabilitado" disabled onPress={() => undefined} />
    </Screen>
  );
}
