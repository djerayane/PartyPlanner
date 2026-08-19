import {
  createGoogleAuthorization,
  googleAuthorizationErrorCode,
} from '@/auth/googleAuthorization';
import {
  GoogleSignin,
  statusCodes,
} from '@react-native-google-signin/google-signin';

jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: {
    configure: jest.fn(),
    getTokens: jest.fn(),
    hasPlayServices: jest.fn(),
    revokeAccess: jest.fn(),
    signIn: jest.fn(),
    signOut: jest.fn(),
  },
  isErrorWithCode: (error: unknown) => Boolean(error && typeof error === 'object' && 'code' in error),
  statusCodes: {
    IN_PROGRESS: 'IN_PROGRESS',
    PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE',
    SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED',
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(GoogleSignin.hasPlayServices).mockResolvedValue(true);
  jest.mocked(GoogleSignin.signIn).mockResolvedValue({
    type: 'success',
    data: {
      user: {
        id: 'google-user-1',
        email: 'organisateur@gmail.com',
        name: 'Organisateur',
        photo: null,
        familyName: null,
        givenName: null,
      },
      scopes: [],
      idToken: null,
      serverAuthCode: null,
    },
  });
  jest.mocked(GoogleSignin.getTokens).mockResolvedValue({
    accessToken: 'access-token',
    idToken: 'identity-token',
  });
});

it('requests only hidden Drive app-data access and returns account identity', async () => {
  const authorization = createGoogleAuthorization('web-client-id');

  await expect(authorization.signIn()).resolves.toEqual({
    id: 'google-user-1',
    email: 'organisateur@gmail.com',
  });
  await expect(authorization.getAccessToken()).resolves.toBe('access-token');

  expect(GoogleSignin.configure).toHaveBeenCalledWith({
    scopes: ['https://www.googleapis.com/auth/drive.appdata'],
    webClientId: 'web-client-id',
  });
  expect(GoogleSignin.hasPlayServices).toHaveBeenCalledWith({
    showPlayServicesUpdateDialog: true,
  });
});

it('maps cancellation and missing configuration without exposing native details', async () => {
  jest.mocked(GoogleSignin.signIn).mockResolvedValue({ type: 'cancelled', data: null });
  const authorization = createGoogleAuthorization('web-client-id');

  await expect(authorization.signIn()).rejects.toMatchObject({ code: 'CANCELLED' });
  expect(googleAuthorizationErrorCode({ code: statusCodes.SIGN_IN_CANCELLED })).toBe('CANCELLED');
  expect(() => createGoogleAuthorization('')).toThrow(expect.objectContaining({
    code: 'CONFIGURATION',
  }));
});

it('maps unavailable Play Services to a recoverable configuration error', async () => {
  jest.mocked(GoogleSignin.hasPlayServices).mockRejectedValue({
    code: statusCodes.PLAY_SERVICES_NOT_AVAILABLE,
    message: 'native diagnostic that must not escape',
  });
  const authorization = createGoogleAuthorization('web-client-id');

  await expect(authorization.signIn()).rejects.toEqual({
    code: 'CONFIGURATION',
    message: 'Google authorization unavailable',
  });
});
