import {
  createGoogleAuthorization,
  googleAuthorizationErrorCode,
} from '@/auth/googleAuthorization';

const mockGoogleSignin = {
  configure: jest.fn(),
  getTokens: jest.fn(),
  hasPlayServices: jest.fn(),
  revokeAccess: jest.fn(),
  signIn: jest.fn(),
  signOut: jest.fn(),
};
const loadModule = async () => ({ GoogleSignin: mockGoogleSignin });

beforeEach(() => {
  jest.clearAllMocks();
  mockGoogleSignin.hasPlayServices.mockResolvedValue(true);
  mockGoogleSignin.signIn.mockResolvedValue({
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
  mockGoogleSignin.getTokens.mockResolvedValue({
    accessToken: 'access-token',
    idToken: 'identity-token',
  });
});

it('requests only hidden Drive app-data access and returns account identity', async () => {
  const authorization = createGoogleAuthorization('web-client-id', loadModule);

  await expect(authorization.signIn()).resolves.toEqual({
    id: 'google-user-1',
    email: 'organisateur@gmail.com',
  });
  await expect(authorization.getAccessToken()).resolves.toBe('access-token');

  expect(mockGoogleSignin.configure).toHaveBeenCalledWith({
    scopes: ['https://www.googleapis.com/auth/drive.appdata'],
    webClientId: 'web-client-id',
  });
  expect(mockGoogleSignin.hasPlayServices).toHaveBeenCalledWith({
    showPlayServicesUpdateDialog: true,
  });
});

it('shares one native token request across concurrent Drive operations', async () => {
  let resolveTokens!: (tokens: { accessToken: string; idToken: string }) => void;
  mockGoogleSignin.getTokens.mockImplementation(() => new Promise((resolve) => {
    resolveTokens = resolve;
  }));
  const authorization = createGoogleAuthorization('web-client-id', loadModule);

  const first = authorization.getAccessToken();
  const second = authorization.getAccessToken();
  await Promise.resolve();
  await Promise.resolve();

  expect(mockGoogleSignin.getTokens).toHaveBeenCalledTimes(1);
  resolveTokens({ accessToken: 'shared-token', idToken: 'identity-token' });
  await expect(Promise.all([first, second])).resolves.toEqual(['shared-token', 'shared-token']);
});

it('maps cancellation and missing configuration without exposing native details', async () => {
  mockGoogleSignin.signIn.mockResolvedValue({ type: 'cancelled', data: null });
  const authorization = createGoogleAuthorization('web-client-id', loadModule);

  await expect(authorization.signIn()).rejects.toMatchObject({ code: 'CANCELLED' });
  expect(googleAuthorizationErrorCode({ code: 'SIGN_IN_CANCELLED' })).toBe('CANCELLED');
  expect(() => createGoogleAuthorization('')).toThrow(expect.objectContaining({
    code: 'CONFIGURATION',
  }));
});

it('maps unavailable Play Services to a recoverable configuration error', async () => {
  mockGoogleSignin.hasPlayServices.mockRejectedValue({
    code: 'PLAY_SERVICES_NOT_AVAILABLE',
    message: 'native diagnostic that must not escape',
  });
  const authorization = createGoogleAuthorization('web-client-id', loadModule);

  await expect(authorization.signIn()).rejects.toEqual({
    code: 'CONFIGURATION',
    message: 'Google authorization unavailable',
  });
});
