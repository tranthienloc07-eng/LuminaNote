import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  setPersistence,
  signInWithCredential,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const configWithDb = firebaseConfig as typeof firebaseConfig & { firestoreDatabaseId?: string };
const DATABASE_ID = configWithDb.firestoreDatabaseId || 'ai-studio-ebd4be8f-973d-469a-bf23-2aa60d3de6a4';
export const FIREBASE_PROJECT_ID = firebaseConfig.projectId || '';
export const FIRESTORE_SAFE_MODE_KEY = 'luminanote_firestore_safe_mode';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

let authInstance: Auth;
try {
  authInstance = initializeAuth(app, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence],
    popupRedirectResolver: browserPopupRedirectResolver,
  });
} catch {
  authInstance = getAuth(app);
  void setPersistence(authInstance, browserLocalPersistence).catch(() => {
    // Fallback to default SDK persistence if browser storage is restricted
  });
}
export const auth = authInstance;

export async function applyAuthPersistence(keepSignedIn: boolean): Promise<void> {
  try {
    if (keepSignedIn) {
      await setPersistence(auth, indexedDBLocalPersistence).catch(() =>
        setPersistence(auth, browserLocalPersistence)
      );
    } else {
      await setPersistence(auth, browserSessionPersistence);
    }
  } catch {
    // Ignore storage persistence errors in restricted private contexts
  }
}

function shouldUseMemoryCacheFallback(): boolean {
  try {
    return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(FIRESTORE_SAFE_MODE_KEY) === '1';
  } catch {
    return false;
  }
}

let firestoreInstance: Firestore;
try {
  firestoreInstance = initializeFirestore(
    app,
    {
      localCache: shouldUseMemoryCacheFallback()
        ? memoryLocalCache()
        : persistentLocalCache({
            tabManager: persistentMultipleTabManager(),
          }),
    },
    DATABASE_ID
  );
} catch {
  try {
    firestoreInstance = initializeFirestore(
      app,
      { localCache: memoryLocalCache() },
      DATABASE_ID
    );
  } catch {
    firestoreInstance = getFirestore(app, DATABASE_ID);
  }
}
export const db = firestoreInstance;

// Workspace OAuth provider with strictly minimized scopes configured via set_up_oauth
const googleProvider = new GoogleAuthProvider();
export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/tasks',
] as const;

for (const scope of WORKSPACE_SCOPES) {
  googleProvider.addScope(scope);
}

// In-memory access token cache (never stored in localStorage/sessionStorage)
let isSigningIn = false;
let cachedWorkspaceToken: string | null = null;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;
export async function testFirestoreConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function initAuthObserver(
  onUserChange: (user: User | null, workspaceToken: string | null) => void
) {
  return onAuthStateChanged(auth, (user) => {
    if (!user && !isSigningIn) {
      cachedWorkspaceToken = null;
    }
    onUserChange(user, user ? cachedWorkspaceToken : null);
  });
}

export async function signInWithGoogleWorkspace(keepSignedIn = true): Promise<{
  user: User;
  accessToken: string | null;
  idToken: string | null;
}> {
  isSigningIn = true;
  try {
    await applyAuthPersistence(keepSignedIn);
    const result = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    cachedWorkspaceToken = credential?.accessToken ?? null;
    return {
      user: result.user,
      accessToken: cachedWorkspaceToken,
      idToken: credential?.idToken ?? null,
    };
  } finally {
    isSigningIn = false;
  }
}

export async function signInWithDesktopTokens(params: {
  idToken?: string | null;
  accessToken?: string | null;
  keepSignedIn?: boolean;
}): Promise<{
  user: User;
  accessToken: string | null;
}> {
  const { idToken = null, accessToken = null, keepSignedIn = true } = params;
  if (!idToken && !accessToken) {
    throw new Error('Thiếu mã xác thực Google từ trình duyệt.');
  }
  isSigningIn = true;
  try {
    await applyAuthPersistence(keepSignedIn);
    const credential = GoogleAuthProvider.credential(idToken, accessToken);
    const result = await signInWithCredential(auth, credential);
    cachedWorkspaceToken = accessToken;
    return {
      user: result.user,
      accessToken: cachedWorkspaceToken,
    };
  } finally {
    isSigningIn = false;
  }
}

export async function getWorkspaceAccessToken(): Promise<string | null> {
  return cachedWorkspaceToken;
}

export async function logoutWorkspace(): Promise<void> {
  cachedWorkspaceToken = null;
  await signOut(auth);
}
