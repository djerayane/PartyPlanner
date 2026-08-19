const DRIVE_APP_DATA_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';

export interface GoogleAccount {
  email: string;
  id: string;
}

export interface GoogleAuthorization {
  signIn(): Promise<GoogleAccount>;
  getAccessToken(): Promise<string>;
  signOut(): Promise<void>;
  revokeAccess(): Promise<void>;
}

export type GoogleAuthorizationErrorCode =
  | 'CANCELLED'
  | 'OFFLINE'
  | 'REAUTH_REQUIRED'
  | 'CONFIGURATION';

export interface GoogleAuthorizationError {
  code: GoogleAuthorizationErrorCode;
  message: string;
}

interface GoogleSigninApi {
  configure(input: { scopes: string[]; webClientId: string }): void;
  hasPlayServices(input: { showPlayServicesUpdateDialog: boolean }): Promise<boolean>;
  signIn(): Promise<{
    type: 'cancelled'; data: null;
  } | {
    type: 'success'; data: { user: { id: string; email: string } };
  }>;
  getTokens(): Promise<{ accessToken: string }>;
  signOut(): Promise<unknown>;
  revokeAccess(): Promise<unknown>;
}

type GoogleModuleLoader = () => Promise<{ GoogleSignin: GoogleSigninApi }>;

function authorizationError(code: GoogleAuthorizationErrorCode): GoogleAuthorizationError {
  return { code, message: 'Google authorization unavailable' };
}

export function googleAuthorizationErrorCode(error: unknown): GoogleAuthorizationErrorCode {
  if (error && typeof error === 'object' && 'code' in error) {
    if (error.code === 'SIGN_IN_CANCELLED' || error.code === '12501') return 'CANCELLED';
    if (error.code === 'PLAY_SERVICES_NOT_AVAILABLE' || error.code === '12500') return 'CONFIGURATION';
  }
  if (error instanceof TypeError) return 'OFFLINE';
  return 'REAUTH_REQUIRED';
}

export function createGoogleAuthorization(
  webClientId: string,
  loadModule: GoogleModuleLoader = async () => {
    const loaded = await import('@react-native-google-signin/google-signin');
    return { GoogleSignin: loaded.GoogleSignin as GoogleSigninApi };
  },
): GoogleAuthorization {
  if (!webClientId.trim()) throw authorizationError('CONFIGURATION');
  const configured = loadModule().then(({ GoogleSignin }) => {
    GoogleSignin.configure({ scopes: [DRIVE_APP_DATA_SCOPE], webClientId });
    return GoogleSignin;
  });
  let tokenRequest: Promise<string> | null = null;

  return {
    async signIn() {
      try {
        const GoogleSignin = await configured;
        await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
        const response = await GoogleSignin.signIn();
        if (response.type === 'cancelled') throw authorizationError('CANCELLED');
        return {
          id: response.data.user.id,
          email: response.data.user.email,
        };
      } catch (error) {
        if (error && typeof error === 'object' && 'code' in error
          && ['CANCELLED', 'OFFLINE', 'REAUTH_REQUIRED', 'CONFIGURATION'].includes(String(error.code))) {
          throw error;
        }
        throw authorizationError(googleAuthorizationErrorCode(error));
      }
    },

    async getAccessToken() {
      if (tokenRequest) return tokenRequest;
      tokenRequest = (async () => {
        try {
          const GoogleSignin = await configured;
          const tokens = await GoogleSignin.getTokens();
          if (!tokens.accessToken) throw authorizationError('REAUTH_REQUIRED');
          return tokens.accessToken;
        } catch (error) {
          if (error && typeof error === 'object' && 'code' in error
            && ['CANCELLED', 'OFFLINE', 'REAUTH_REQUIRED', 'CONFIGURATION'].includes(String(error.code))) {
            throw error;
          }
          throw authorizationError(googleAuthorizationErrorCode(error));
        } finally {
          tokenRequest = null;
        }
      })();
      return tokenRequest;
    },

    async signOut() {
      const GoogleSignin = await configured;
      await GoogleSignin.signOut();
    },

    async revokeAccess() {
      const GoogleSignin = await configured;
      await GoogleSignin.revokeAccess();
    },
  };
}
