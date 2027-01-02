import { Caprasimo_400Regular } from '@expo-google-fonts/caprasimo';
import { NunitoSans_500Medium } from '@expo-google-fonts/nunito-sans/500Medium';
import { NunitoSans_800ExtraBold } from '@expo-google-fonts/nunito-sans/800ExtraBold';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useBells } from '../lib/bells';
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
  useBells();
  return (
    <>
      <StatusBar style={signedIn ? 'dark' : 'auto'} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="index" />
          <Stack.Screen name="inloggen" />
          <Stack.Screen name="account-maken" />
          <Stack.Screen name="wachtwoord" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="families/index" />
          <Stack.Screen name="families/nieuw" />
          {/* After signing in the router opens the screen with the shortest path: the letterboxes. */}
          <Stack.Screen name="families/cadeau" />
          <Stack.Screen name="families/gegevens" />
          <Stack.Screen name="families/aankopen" />
          <Stack.Screen name="families/herroepen" />
          <Stack.Screen name="families/klokken" />
          <Stack.Screen name="families/klok-luiden" />
          <Stack.Screen name="families/[familyId]/index" />
          <Stack.Screen name="families/[familyId]/adres" />
          <Stack.Screen name="families/[familyId]/uitnodigen" />
          <Stack.Screen name="families/[familyId]/bewoner" />
          <Stack.Screen name="families/[familyId]/waslijn" />
          <Stack.Screen name="families/[familyId]/verjaardagen" />
          <Stack.Screen name="families/[familyId]/verjaardag" />
          <Stack.Screen name="families/[familyId]/bericht" />
          <Stack.Screen name="families/[familyId]/schrijven" />
          <Stack.Screen name="families/[familyId]/vertalingen" />
          <Stack.Screen name="families/[familyId]/bord" />
          <Stack.Screen name="families/[familyId]/krant" />
          <Stack.Screen name="families/[familyId]/kiosk" />
          <Stack.Screen name="families/[familyId]/nieuwe-krant" />
          <Stack.Screen name="families/[familyId]/proef" />
          <Stack.Screen name="families/[familyId]/bladzijde" />
          <Stack.Screen name="families/[familyId]/lezen" />
          <Stack.Screen name="families/[familyId]/perron" />
          <Stack.Screen name="families/[familyId]/over-de-straat" />
          <Stack.Screen name="families/[familyId]/meldingen" />
          <Stack.Screen name="families/[familyId]/abonnement" />
          <Stack.Screen name="organisaties/[organizationId]/index" />
          <Stack.Screen name="organisaties/[organizationId]/bewoner" />
          <Stack.Screen name="organisaties/[organizationId]/gegevens" />
          <Stack.Screen name="organisaties/[organizationId]/familie-uitnodigen" />
        </Stack.Protected>
        {/* Open to everyone, and it stays open while someone makes an account or signs in. */}
        <Stack.Screen name="uitnodiging/index" />
        <Stack.Screen name="uitnodiging/[token]" />
        <Stack.Screen name="uitnodiging/bewoner/[token]" />
        <Stack.Screen name="uitnodiging/team/[token]" />
      </Stack>
    </>
  );
}
