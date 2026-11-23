import { Redirect } from 'expo-router';
import { ActivityIndicator, View, StyleSheet } from 'react-native';

import { Screen } from '@/components/ui/kit';
import { useSession } from '@/features/auth/session';
import { useTheme } from '@/hooks/use-theme';

/**
 * Cold-start gate: while the protected refresh token is being exchanged the app
 * shows a spinner, then routes to the workspace or to the login screen.
 */
export default function Index() {
  const { status } = useSession();
  const theme = useTheme();

  if (status === 'loading') {
    return (
      <Screen scroll={false}>
        <View style={styles.center}>
          <ActivityIndicator color={theme.brand} />
        </View>
      </Screen>
    );
  }

  return <Redirect href={status === 'authenticated' ? '/inicio' : '/login'} />;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
