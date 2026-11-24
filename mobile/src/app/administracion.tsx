import { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { AppHeader, Badge, Body, Button, Divider, Notice, Panel, Screen } from '@/components/ui/kit';
import { Fonts, space } from '@/constants/theme';
import { useAuthSession } from '@/features/auth/session';
import { useTheme } from '@/hooks/use-theme';
import { api, errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/display-date';

type Access = {
  userId: string;
  role: string;
  scopeId: string;
  enabled: boolean;
  version: number;
};

type Scope = {
  id: string;
  name: string;
};

type AuditEvent = {
  id: string;
  operation: string;
  occurredAt: string;
  outcome: string;
  resource: string;
};

type Parameter = {
  enabled: boolean;
  version: number;
};

export default function AdministracionScreen() {
  const theme = useTheme();
  const { user, identity } = useAuthSession();

  const role = identity?.role ?? 'USER';
  const isSuperadmin = role === 'SUPERADMIN';
  const isAdmin = role === 'ADMIN' || isSuperadmin;

  const [users, setUsers] = useState<Access[]>([]);
  const [scopes, setScopes] = useState<Scope[]>([]);
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [parameter, setParameter] = useState<Parameter | null>(null);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // New scope state
  const [newScopeName, setNewScopeName] = useState('');

  const loadData = useCallback(async () => {
    if (!isAdmin) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const [u, s, a, p] = await Promise.all([
        api.request<Access[]>('admin/users').catch(() => []),
        api.request<Scope[]>('admin/scopes').catch(() => []),
        isSuperadmin ? api.request<AuditEvent[]>('admin/audit').catch(() => []) : Promise.resolve([]),
        isSuperadmin
          ? api.request<Parameter>('admin/parameters/public-registration').catch(() => null)
          : Promise.resolve(null),
      ]);
      setUsers(u);
      setScopes(s);
      setEvents(a);
      setParameter(p);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, [isAdmin, isSuperadmin]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadData();
  }, [loadData]);

  const handleCreateScope = async () => {
    if (!newScopeName.trim()) return;
    try {
      setBusy(true);
      setError(null);
      await api.request('admin/scopes', {
        method: 'POST',
        body: { name: newScopeName.trim() },
      });
      setNewScopeName('');
      setMessage('Ámbito creado correctamente.');
      await loadData();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRegistration = async () => {
    if (!parameter) return;
    try {
      setBusy(true);
      setError(null);
      const updated = await api.request<Parameter>('admin/parameters/public-registration', {
        method: 'PATCH',
        body: { enabled: !parameter.enabled, version: parameter.version },
      });
      setParameter(updated);
      setMessage(`Registro público ${updated.enabled ? 'abierto' : 'cerrado'}.`);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleUserEnabled = async (targetUser: Access) => {
    Alert.alert(
      'Actualizar usuario',
      `¿Deseas ${targetUser.enabled ? 'deshabilitar' : 'habilitar'} la cuenta de ${targetUser.userId}?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Confirmar',
          onPress: async () => {
            try {
              setBusy(true);
              setError(null);
              await api.request(`admin/users/${targetUser.userId}/access`, {
                method: 'PATCH',
                body: {
                  role: targetUser.role,
                  scopeId: targetUser.scopeId,
                  enabled: !targetUser.enabled,
                  version: targetUser.version,
                },
              });
              setMessage(`Cuenta ${targetUser.enabled ? 'deshabilitada' : 'habilitada'}.`);
              await loadData();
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

  if (!isAdmin) {
    return (
      <Screen>
        <AppHeader title="Administración" subtitle="Gestión institucional" />
        <Panel>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Acceso restringido</Text>
          <Body>
            El panel de administración requiere un rol de ADMIN o SUPERADMIN asignado en el servidor.
          </Body>
          <Text style={[styles.hint, { color: theme.muted }]}>
            Tu rol actual: {role}
          </Text>
        </Panel>
      </Screen>
    );
  }

  return (
    <Screen>
      <AppHeader
        title="Administración"
        subtitle={isSuperadmin ? 'Superadministración de la plataforma' : 'Administración del ámbito'}
      />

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

      {/* Superadmin Config */}
      {isSuperadmin && (
        <>
          <Panel>
            <View style={styles.topRow}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>Registro público</Text>
              {parameter && (
                <Badge>{parameter.enabled ? 'Abierto' : 'Cerrado'}</Badge>
              )}
            </View>
            <Body>
              Controla la creación pública de nuevas cuentas. Las identidades existentes conservan su acceso.
            </Body>
            <View style={{ marginTop: space[2] }}>
              <Button
                title={parameter?.enabled ? 'Cerrar registro público' : 'Abrir registro público'}
                variant="secondary"
                disabled={busy || !parameter}
                onPress={handleToggleRegistration}
              />
            </View>
          </Panel>

          <Panel>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Ámbitos institucionales</Text>
            {scopes.length === 0 ? (
              <Body>No hay ámbitos registrados.</Body>
            ) : (
              <View style={styles.scopeList}>
                {scopes.map((s) => (
                  <View key={s.id} style={styles.scopeRow}>
                    <Text style={[styles.scopeName, { color: theme.text }]}>{s.name}</Text>
                    <Badge>{s.id.slice(0, 8)}</Badge>
                  </View>
                ))}
              </View>
            )}

            <Divider />

            <Text style={[styles.inputLabel, { color: theme.text }]}>Nombre del nuevo ámbito:</Text>
            <TextInput
              style={[
                styles.input,
                {
                  color: theme.text,
                  backgroundColor: theme.surfaceRaised,
                  borderColor: theme.border,
                },
              ]}
              placeholder="Ej: Facultad de Ingeniería"
              placeholderTextColor={theme.muted}
              value={newScopeName}
              onChangeText={setNewScopeName}
            />
            <View style={{ marginTop: space[2] }}>
              <Button
                title="Crear ámbito"
                variant="secondary"
                busy={busy}
                disabled={!newScopeName.trim()}
                onPress={handleCreateScope}
              />
            </View>
          </Panel>
        </>
      )}

      {/* Users list */}
      <Panel>
        <View style={styles.topRow}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Usuarios asignados</Text>
          <Badge>{`${users.length} usuarios`}</Badge>
        </View>

        {loading ? (
          <Body>Cargando asignaciones…</Body>
        ) : users.length === 0 ? (
          <Body>No hay usuarios en el resultado autorizado.</Body>
        ) : (
          <View style={styles.userList}>
            {users.map((u, idx) => {
              const editable = u.userId !== user?.id && u.role !== 'SUPERADMIN';
              return (
                <View key={`${u.userId}-${u.version}`} style={styles.userCard}>
                  {idx > 0 && <Divider />}
                  <View style={styles.userHeader}>
                    <Text style={[styles.userId, { color: theme.text }]}>ID: {u.userId.slice(0, 13)}…</Text>
                    <Badge>{u.role}</Badge>
                  </View>

                  <View style={styles.userStatusRow}>
                    <Text style={[styles.metaLabel, { color: theme.muted }]}>
                      Estado: {u.enabled ? 'Habilitada' : 'Deshabilitada'}
                    </Text>
                    {editable && (
                      <Switch
                        value={u.enabled}
                        onValueChange={() => handleToggleUserEnabled(u)}
                        disabled={busy}
                      />
                    )}
                  </View>

                  {!editable && (
                    <Text style={[styles.hint, { color: theme.muted }]}>
                      {u.userId === user?.id ? 'Tu propia asignación está protegida.' : 'Asignación protegida.'}
                    </Text>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </Panel>

      {/* Superadmin Audit Events */}
      {isSuperadmin && events.length > 0 && (
        <Panel>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Auditoría reciente</Text>
          <View style={styles.auditList}>
            {events.slice(0, 10).map((ev) => (
              <View key={ev.id} style={styles.auditRow}>
                <View style={styles.auditHeader}>
                  <Text style={[styles.auditOp, { color: theme.link }]}>{ev.operation}</Text>
                  <Badge>{ev.outcome}</Badge>
                </View>
                <Text style={[styles.auditResource, { color: theme.text }]}>{ev.resource}</Text>
                <Text style={[styles.hint, { color: theme.muted }]}>{formatDateTime(ev.occurredAt)}</Text>
              </View>
            ))}
          </View>
        </Panel>
      )}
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
  sectionTitle: {
    fontFamily: Fonts.serif,
    fontSize: 18,
    fontWeight: '600',
    marginBottom: space[1],
  },
  hint: {
    fontFamily: Fonts.sans,
    fontSize: 12,
  },
  inputLabel: {
    fontFamily: Fonts.sans,
    fontSize: 13,
    fontWeight: '500',
    marginTop: space[1],
  },
  input: {
    height: 44,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: space[3],
    fontFamily: Fonts.sans,
    fontSize: 14,
  },
  scopeList: {
    gap: space[2],
    marginVertical: space[2],
  },
  scopeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  scopeName: {
    fontFamily: Fonts.sans,
    fontSize: 14,
    fontWeight: '600',
  },
  userList: {
    gap: space[3],
    marginTop: space[2],
  },
  userCard: {
    gap: space[1],
    paddingVertical: space[2],
  },
  userHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  userId: {
    fontFamily: Fonts.mono,
    fontSize: 13,
    fontWeight: '600',
  },
  userStatusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  metaLabel: {
    fontFamily: Fonts.sans,
    fontSize: 13,
  },
  auditList: {
    gap: space[2],
    marginTop: space[2],
  },
  auditRow: {
    paddingVertical: space[2],
    gap: 2,
  },
  auditHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  auditOp: {
    fontFamily: Fonts.mono,
    fontSize: 13,
    fontWeight: '600',
  },
  auditResource: {
    fontFamily: Fonts.sans,
    fontSize: 13,
  },
});
