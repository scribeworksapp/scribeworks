import { Stack } from 'expo-router';
import { RecordScreen } from '../src/screens/record/RecordScreen';

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: 'New recording' }} />
      <RecordScreen />
    </>
  );
}
