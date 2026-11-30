export interface AuthState {
  status: 'signed-in' | 'signed-out' | 'misconfigured';
  email: string | null;
}

export interface GetAuthStateRequest {
  type: 'GET_AUTH_STATE';
}

export interface StoreSessionRequest {
  type: 'STORE_SESSION';
  accessToken: string;
  refreshToken: string;
}

export interface ClearSessionRequest {
  type: 'CLEAR_SESSION';
}

export interface OpenLoginRequest {
  type: 'OPEN_LOGIN';
}

export type ExtensionRequest = GetAuthStateRequest | StoreSessionRequest | ClearSessionRequest | OpenLoginRequest;

export interface AuthStateChangedMessage {
  type: 'AUTH_STATE_CHANGED';
  state: AuthState;
}

export interface ExtensionSuccess {
  ok: true;
  state: AuthState;
}

export interface ExtensionFailure {
  ok: false;
  message: string;
}

export type ExtensionResponse = ExtensionSuccess | ExtensionFailure;

export interface ExtensionConfig {
  url: string;
  anonKey: string;
  appOrigin: string;
}
