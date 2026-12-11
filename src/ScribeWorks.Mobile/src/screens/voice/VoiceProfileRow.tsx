/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { VoiceProfileState } from '../../core/voice/types';
import { fonts, Icon, useTheme } from '../../theme';
import { useVoiceProfile } from './useVoiceProfile';

const values: Record<VoiceProfileState, string> = {
  ready: 'On',
  none: 'Not set up',
  off: 'Off on this server',
  needs_consent: 'Sign again',
  needs_remake: 'Make it again',
};

// The Settings › Transcription row that opens the voice profile page. The value is empty until the page has loaded, and
// stays empty if loading failed; the row still opens the screen.
export function VoiceProfileRow() {
  const { colors } = useTheme();
  const router = useRouter();
  const { page, state } = useVoiceProfile();
  const value = state === 'loaded' && page ? values[page.state] : '';
  return (
    <Pressable
      testID="voice-profile-row"
      accessibilityRole="button"
      style={[styles.row, { borderColor: colors.edge }]}
      onPress={() => router.push('/voice-profile')}
    >
      <View style={styles.grow}>
        <Text style={[styles.title, { color: colors.ink }]}>Voice profile</Text>
        <Text style={[styles.desc, { color: colors.inkMuted }]}>
          Labels you as You in your recordings
        </Text>
      </View>
      {value ? <Text style={[styles.value, { color: colors.inkMuted }]}>{value}</Text> : null}
      <Icon name="forward" color={colors.inkMuted} size={22} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 20,
    gap: 12,
    borderBottomWidth: 1,
  },
  grow: { flex: 1 },
  title: { fontFamily: fonts.bold, fontSize: 18 },
  desc: { fontFamily: fonts.regular, fontSize: 16 },
  value: { fontFamily: fonts.regular, fontSize: 16 },
});
