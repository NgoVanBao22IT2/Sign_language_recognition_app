import Constants from 'expo-constants';

const API_PORT = 8000;

function getDevHost() {
  const hostUri =
    Constants.expoConfig?.hostUri ??
    Constants.expoGoConfig?.debuggerHost ??
    Constants.manifest2?.extra?.expoGo?.debuggerHost;

  if (hostUri) {
    const host = String(hostUri).split(':')[0];
    if (host) return host;
  }
  return 'localhost';
}

function resolveApiBase() {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv && String(fromEnv).trim()) {
    return String(fromEnv).trim().replace(/\/$/, '');
  }

  if (__DEV__) {
    const base = `http://${getDevHost()}:${API_PORT}`;
    console.log(`[Config] EXPO_PUBLIC_API_URL chưa đặt — dùng ${base}`);
    return base;
  }

  return `http://localhost:${API_PORT}`;
}

export const API_BASE = resolveApiBase();

export function toWsUrl(httpBase = API_BASE) {
  const wsBase = httpBase.startsWith('https')
    ? httpBase.replace('https', 'wss')
    : httpBase.replace('http', 'ws');
  return `${wsBase}/api/v1/recognition/ws`;
}

export const WS_URL = toWsUrl(API_BASE);
