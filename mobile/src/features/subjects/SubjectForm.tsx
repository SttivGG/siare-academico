import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Notice, TextField } from '@/components/ui/kit';
import { space } from '@/constants/theme';
import { ApiError, errorMessage, type SubjectInput } from '@/lib/api';

const NAME_MAX = 120;
const DESCRIPTION_MAX = 2000;

export function SubjectForm({
  initialName = '',
  initialDescription = '',
  submitLabel,
  onSubmit,
}: {
  initialName?: string;
  initialDescription?: string | null;
  submitLabel: string;
  onSubmit: (input: SubjectInput) => Promise<void>;
}) {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription ?? '');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError('El nombre de la materia es obligatorio.');
      return;
    }

    setBusy(true);
    setError(null);
    setFields({});
    try {
      // An empty description is sent as null so PATCH can clear it.
      await onSubmit({ name: trimmed, description: description.trim() || null });
    } catch (cause) {
      if (cause instanceof ApiError) {
        setFields(cause.fields);
        setError(cause.message);
      } else {
        setError(errorMessage(cause));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.form}>
      {error ? <Notice>{error}</Notice> : null}
      <TextField
        label="Nombre"
        value={name}
        onChangeText={setName}
        error={fields.name}
        placeholder="Ej. Estructuras de datos"
        maxLength={NAME_MAX}
        editable={!busy}
        autoCapitalize="words"
        onSubmitEditing={submit}
      />
      <TextField
        label="Descripción (opcional)"
        value={description}
        onChangeText={setDescription}
        error={fields.description}
        placeholder="Contenido, docente o cualquier nota útil"
        maxLength={DESCRIPTION_MAX}
        multiline
        textAlignVertical="top"
        editable={!busy}
      />
      <Button title={submitLabel} onPress={submit} busy={busy} />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4] },
});
