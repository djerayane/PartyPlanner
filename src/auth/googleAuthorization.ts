import {
  GoogleSignin,
  isErrorWithCode,
  statusCodes,
} from '@react-native-google-signin/google-signin';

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

function authorizationError(code: GoogleAuthorizationErrorCode): GoogleAuthorizationError {
  return { code, message: 'Google authorization unavailable' };
}

export function googleAuthorizationErrorCode(error: unknown): GoogleAuthorizationErrorCode {
  if (isErrorWithCode(error)) {
    if (error.code === statusCodes.SIGN_IN_CANCELLED) return 'CANCELLED';
    if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) return 'CONFIGURATION';
  }
  if (error instanceof TypeError) return 'OFFLINE';
  return 'REAUTH_REQUIRED';
}

export function createGoogleAuthorization(webClientId: string): GoogleAuthorization {
  if (!webClientId.trim()) throw authorizationError('CONFIGURATION');
  GoogleSignin.configure({
    scopes: [DRIVE_APP_DATA_SCOPE],
    webClientId,
  });

  return {
    async signIn() {
      try {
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
      try {
        const tokens = await GoogleSignin.getTokens();
        if (!tokens.accessToken) throw authorizationError('REAUTH_REQUIRED');
        return tokens.accessToken;
      } catch (error) {
        if (error && typeof error === 'object' && 'code' in error
          && ['CANCELLED', 'OFFLINE', 'REAUTH_REQUIRED', 'CONFIGURATION'].includes(String(error.code))) {
          throw error;
        }
        throw authorizationError(googleAuthorizationErrorCode(error));
      }
    },

    async signOut() {
      await GoogleSignin.signOut();
    },

    async revokeAccess() {
      await GoogleSignin.revokeAccess();
    },
  };
}
