import { useSyncExternalStore } from 'react';
import { useColorScheme as useRNColorScheme } from 'react-native';

/**
 * Static rendering on web emits markup before the client knows the user scheme.
 * `useSyncExternalStore` gives us a hydration flag without `setState` inside an
 * effect: the server snapshot is `false` (light), the client snapshot is `true`.
 */
const noopSubscribe = () => () => {};

export function useColorScheme() {
  const colorScheme = useRNColorScheme();
  const hydrated = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );

  return hydrated ? colorScheme : 'light';
}
