import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { BannerTone } from './pickBanner';
import { Icon, type IconName } from './TabIcon';
import { chromeText, fonts, radius, size, space, type } from './tokens';
import { useTheme } from './useTheme';

export interface BannerProps {
  tone: BannerTone;
  // The wording is today's, shortened to one line. A bold lead may be split off with " · ".
  text: string;
  action?: { label: string; onPress(): void; busy?: boolean };
  // How many more notices wait behind this one.
  more?: number;
  onMore?(): void;
  testID?: string;
}

const icons: Record<BannerTone, IconName> = {
  failed: 'warning',
  needs: 'warning',
  suggestion: 'info',
};

// At most one of these shows, 40 dp and one line (strips-light.png, "Banner").
export function Banner({ tone, text, action, more, onMore, testID }: BannerProps) {
  const { colors } = useTheme();
  const palette = {
    failed: { fg: colors.danger, bg: colors.dangerSoft },
    needs: { fg: colors.wait, bg: colors.waitSoft },
    suggestion: { fg: colors.info, bg: colors.infoSoft },
  }[tone];
  const [lead, ...tail] = text.split(' · ');
  const detail = tail.join(' · ');
  return (
    <View testID={testID} style={[styles.banner, { backgroundColor: palette.bg }]}>
      <Icon name={icons[tone]} color={palette.fg} size={18} />
      <Text numberOfLines={1} style={[styles.text, { color: colors.ink }]} {...chromeText}>
        <Text style={styles.lead}>{lead}</Text>
        {detail ? <Text style={{ color: colors.inkDim }}>{` · ${detail}`}</Text> : null}
      </Text>
      {more ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`${more} more`} onPress={onMore}>
          <Text
            style={[styles.more, { color: colors.inkMuted }]}
            {...chromeText}
          >{`+${more}`}</Text>
        </Pressable>
      ) : null}
      {action ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy: action.busy === true }}
          onPress={() => {
            if (!action.busy) action.onPress();
          }}
          style={[
            styles.action,
            { backgroundColor: colors.panel, borderColor: colors.edgeStrong },
            action.busy ? styles.busy : null,
          ]}
        >
          <Text style={[styles.actionText, { color: colors.ink }]} {...chromeText}>
            {action.label}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    height: size.banner,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    paddingHorizontal: space.inset,
    borderRadius: radius.control,
  },
  text: { ...type.small, flex: 1 },
  lead: { fontFamily: fonts.bold },
  more: { ...type.small },
  action: {
    height: size.buttonSmall - space.xs, // 32, as drawn in strips-light.png
    justifyContent: 'center',
    paddingHorizontal: space.m,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.control,
  },
  busy: { opacity: 0.6 },
  actionText: { ...type.small, fontFamily: fonts.bold },
});
