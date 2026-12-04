import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { AppHeader, Body, Notice, Screen } from '@/components/ui/kit';
import { subjectsApi } from '@/features/subjects/api';
import { SubjectForm } from '@/features/subjects/SubjectForm';
import { errorMessage, type Subject, type SubjectInput } from '@/lib/api';

export default function EditSubjectScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string }>();
  const subjectId = Array.isArray(params.id) ? params.id[0] : params.id;

  const [subject, setSubject] = useState<Subject | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setSubject(await subjectsApi.get(subjectId));
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }, [subjectId]);

  useEffect(() => {
    // `load` only sets state after its `await`.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function submit(input: SubjectInput) {
    await subjectsApi.update(subjectId, input);
    router.back();
  }

  return (
    <Screen>
      <AppHeader title="Editar materia" subtitle={subject?.name} />
      {error ? <Notice>{error}</Notice> : null}
      {subject ? (
        <SubjectForm
          initialName={subject.name}
          initialDescription={subject.description}
          submitLabel="Guardar cambios"
          onSubmit={submit}
        />
      ) : (
        <Body>Cargando materia…</Body>
      )}
    </Screen>
  );
}
