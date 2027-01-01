import { Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

// Deliberately unstyled: the design for this screen is being chosen first.
export default function StartScreen() {
  return (
    <SafeAreaView>
      <Text accessibilityRole="header">Family Gazette</Text>
      <Text>De familiekrant waar iedereen aan meeschrijft, op papier en digitaal.</Text>
    </SafeAreaView>
  );
}
