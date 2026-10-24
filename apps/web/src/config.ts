const env = import.meta.env;

export const config = {
  apiUrl: (env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '',
  wsUrl: (env.VITE_WS_URL as string | undefined) || '',
  devAuth: env.VITE_AUTH_MODE === 'dev',
  cognito: {
    region: (env.VITE_COGNITO_REGION as string | undefined) ?? 'ap-south-1',
    clientId: (env.VITE_COGNITO_CLIENT_ID as string | undefined) ?? '',
  },
  firebase: {
    apiKey: (env.VITE_FIREBASE_API_KEY as string | undefined) ?? '',
    authDomain: (env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined) ?? '',
    projectId: (env.VITE_FIREBASE_PROJECT_ID as string | undefined) ?? '',
    appId: (env.VITE_FIREBASE_APP_ID as string | undefined) ?? '',
  },
};

export const DEV_OTP = '123456';
