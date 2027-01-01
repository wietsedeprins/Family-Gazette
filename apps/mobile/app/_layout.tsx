import { Caprasimo_400Regular } from '@expo-google-fonts/caprasimo';
import { NunitoSans_500Medium } from '@expo-google-fonts/nunito-sans/500Medium';
import { NunitoSans_800ExtraBold } from '@expo-google-fonts/nunito-sans/800ExtraBold';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SessionProvider, useSession } from '../lib/session';

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Caprasimo_400Regular,
    NunitoSans_500Medium,
    NunitoSans_800ExtraBold,
  });
  // When a font fails to load the app still opens, in the system typeface.
  if (!loaded && !error) return null;

  return (
    <SessionProvider>
      <Screens />
    </SessionProvider>
  );
}

/** Signing in or out swaps the available screens, so no screen has to guard itself. */
function Screens() {
  const { signedIn } = useSession();
  return (
    <>
      <StatusBar style={signedIn ? 'dark' : 'auto'} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="index" />
          <Stack.Screen name="inloggen" />
          <Stack.Screen name="account-maken" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="families/index" />
          <Stack.Screen name="families/nieuw" />
          <Stack.Screen name="families/[familyId]/index" />
          <Stack.Screen name="families/[familyId]/adres" />
          <Stack.Screen name="families/[familyId]/uitnodigen" />
        </Stack.Protected>
        {/* Open to everyone, and it stays open while someone makes an account or signs in. */}
        <Stack.Screen name="uitnodiging/index" />
        <Stack.Screen name="uitnodiging/[token]" />
      </Stack>
    </>
  );
}
