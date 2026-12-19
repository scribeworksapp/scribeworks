import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Icon, type IconName } from './TabIcon';
import { LiveText } from './LiveText';
import { Tappable } from './Tappable';
import { size, space, type } from './tokens';
import { useTheme } from './useTheme';

export type ListRowProps = {
  title: string;
  detail?: string;
  icon?: IconName;
  value?: string;
  chevron?: boolean;
  onPress?: () => void;
  right?: ReactNode;
  lines?: 1 | 2;
  // 'danger' draws the title in the danger colour, for a row that deletes something.
  tone?: 'danger';
  busy?: boolean;
  disabled?: boolean;
  testID?: string;
  testOnly_pressed?: boolean;
  // What a screen reader says for the row, when it is more than the title and the description.
  accessibilityLabel?: string;
};

export type SettingsRowProps = Omit<ListRowProps, 'detail' | 'lines'> & {
  description?: string;
  // Shows the whole description over as many lines as it needs, for text a person must read before acting.
  wrapDescription?: boolean;
  // The longest text a live description can show. With it the description is one line as wide as this text, so
  // the row never changes height or shifts its neighbours while the description changes.
  descriptionWidest?: string;
};

type RowFrameProps = Omit<ListRowProps, 'lines'> & {
  height: number;
  wrapDetail?: boolean;
  detailWidest?: string;
};

// The title and the detail, at normal text size.
const twoLineText = type.body.lineHeight + type.small.lineHeight;

function RowFrame({
  title,
  detail,
  icon,
  value,
  chevron,
  onPress,
  right,
  tone,
  busy,
  disabled,
  testID,
  testOnly_pressed,
  accessibilityLabel,
  height,
  wrapDetail,
  detailWidest,
}: RowFrameProps) {
  const { colors } = useTheme();
  const content = (
    <>
      {icon ? <Icon name={icon} color={colors.inkMuted} size={24} /> : null}
      <View style={styles.text}>
        <Text
          numberOfLines={1}
          ellipsizeMode="tail"
          style={[type.body, { color: tone === 'danger' ? colors.danger : colors.ink }]}
        >
          {title}
        </Text>
        {detail && detailWidest ? (
          <LiveText
            text={detail}
            widest={detailWidest}
            style={[type.small, { color: colors.inkMuted }]}
          />
        ) : detail ? (
          <Text
            numberOfLines={wrapDetail ? undefined : 1}
            ellipsizeMode="tail"
            style={[type.small, { color: colors.inkMuted }]}
          >
            {detail}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text numberOfLines={1} style={[type.small, styles.value, { color: colors.inkMuted }]}>
          {value}
        </Text>
      ) : null}
      {right}
      {busy ? (
        <ActivityIndicator
          size="small"
          color={colors.inkMuted}
          testID={testID ? `${testID}-spinner` : undefined}
        />
      ) : null}
      {chevron ? <Icon name="forward" color={colors.inkMuted} size={20} /> : null}
    </>
  );
  // Two lines keep their room above and below at every text size: the row is `height` at normal size and grows with the
  // text, so a bar drawn over its bottom edge never touches the words.
  const twoLines = { minHeight: height, paddingVertical: (height - twoLineText) / 2 };
  const frame = [
    styles.row,
    wrapDetail ? [styles.wrapped, { minHeight: height }] : detail ? twoLines : { height },
  ];
  if (!onPress && !busy && !disabled) {
    return (
      <View testID={testID} style={frame}>
        {content}
      </View>
    );
  }
  return (
    <Tappable
      shape="row"
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (detail ? `${title}, ${detail}` : title)}
      onPress={onPress}
      busy={busy}
      disabled={disabled}
      testOnly_pressed={testOnly_pressed}
      style={frame}
      pressedStyle={{ backgroundColor: colors.edge }}
    >
      {content}
    </Tappable>
  );
}

// 48 high for one line, 58 for two (a title and a detail), each line ending in an ellipsis.
export function ListRow({ lines, ...row }: ListRowProps) {
  const two = (lines ?? (row.detail ? 2 : 1)) === 2;
  return <RowFrame {...row} height={two ? size.listRow2 : size.listRow1} />;
}

// A settings row: the same, with a description under the title. 56 high with a description, 48 without. With
// `wrapDescription` the row grows with its text instead of cutting it.
export function SettingsRow({
  description,
  wrapDescription,
  descriptionWidest,
  ...row
}: SettingsRowProps) {
  return (
    <RowFrame
      {...row}
      detail={description}
      wrapDetail={wrapDescription}
      detailWidest={descriptionWidest}
      height={description ? size.settingsRow : size.listRow1}
    />
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingHorizontal: space.l,
  },
  wrapped: { paddingVertical: space.s },
  text: { flex: 1, justifyContent: 'center' },
  value: { flexShrink: 1, maxWidth: '45%' },
});
