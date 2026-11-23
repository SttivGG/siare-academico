import { isVolatileStorage, secureEndpointStorage } from '../api/storage';

jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 2,
  isAvailableAsync: jest.fn(async () => false),
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));

describe('storage when the Expo Go runtime lacks SecureStore', () => {
  it('reports that values cannot be persisted', async () => {
    expect(await isVolatileStorage()).toBe(true);
  });

  it('still accepts the API URL for the current process', async () => {
    await secureEndpointStorage.saveApiUrl('https://api.ejemplo.edu');
    expect(await secureEndpointStorage.readApiUrl()).toBe('https://api.ejemplo.edu');

    await secureEndpointStorage.clearApiUrl();
    expect(await secureEndpointStorage.readApiUrl()).toBeNull();
  });
});
