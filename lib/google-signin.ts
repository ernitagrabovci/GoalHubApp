import { Platform, TurboModuleRegistry } from 'react-native';

import { GOOGLE_IOS_CLIENT_ID, GOOGLE_WEB_CLIENT_ID } from '@/lib/api/config';

/**
 * Google sign-in is *unavailable* rather than failed — Expo Go (no native
 * module), a build without a client ID, or a device missing Play Services.
 * `userKey` is the translation key the login screen shows.
 */
export class GoogleUnavailableError extends Error {
  readonly userKey: string;

  constructor(userKey: string) {
    super(userKey);
    this.name = 'GoogleUnavailableError';
    this.userKey = userKey;
  }
}

/**
 * Runs the native Google account picker and returns the ID token (JWT) the API
 * takes as `credential`, or null if the user cancelled.
 *
 * The native module is imported lazily so Expo Go — where it isn't linked and
 * importing it would crash — never loads it.
 */
export async function getGoogleIdToken(): Promise<string | null> {
  if (!GOOGLE_WEB_CLIENT_ID) {
    throw new GoogleUnavailableError('login.googleNotConfigured');
  }

  // The module is only linked in a build that includes it. Under Expo's async
  // require a missing module is reported as a fatal error via ErrorUtils rather
  // than thrown, so probe the registry before importing it.
  if (TurboModuleRegistry.get('RNGoogleSignin') == null) {
    throw new GoogleUnavailableError('login.googleUnavailable');
  }

  const { GoogleSignin, statusCodes, isErrorWithCode } = await import(
    '@react-native-google-signin/google-signin'
  );

  GoogleSignin.configure({
    webClientId: GOOGLE_WEB_CLIENT_ID,
    iosClientId: GOOGLE_IOS_CLIENT_ID || undefined,
    offlineAccess: false,
  });

  try {
    if (Platform.OS === 'android') {
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    }

    const response = await GoogleSignin.signIn();
    if (response.type !== 'success') return null;
    if (!response.data.idToken) {
      throw new GoogleUnavailableError('login.googleNoToken');
    }
    return response.data.idToken;
  } catch (error) {
    if (isErrorWithCode(error) && error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
      throw new GoogleUnavailableError('login.googlePlayServices');
    }
    throw error;
  }
}
