import Constants from 'expo-constants';

/** Paying and its papers are on the website. During development that runs on the same computer. */
export function website(path: string): string {
  const configured = process.env.EXPO_PUBLIC_WEB_URL;
  const computer = Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost';
  return `${configured ?? `http://${computer}:3000`}${path}`;
}
