import { StyleSheet, Text, View } from 'react-native';
import { tagShades } from '@scribeworks/core';
import type { TagView } from '../../../core/summary/types';
import { space, type, useTheme } from '../../../theme';

// A recording's tags, read-only (SCR-1605 P1, P3). Changing them is on the web.
export function TagRow({ tags }: { tags: TagView[] | null | undefined }) {
  const { scheme } = useTheme();
  if (!tags || tags.length === 0) return null;
  return (
    <View
      testID="summary-tags"
      accessible
      accessibilityLabel={`Tags: ${tags.map((t) => t.name).join(', ')}`}
      style={styles.row}
    >
      {tags.map((tag) => {
        const shade = tagShades(tag.colour)[scheme];
        return (
          <View
            key={tag.id}
            style={[styles.tag, { backgroundColor: shade.background, borderColor: shade.border }]}
          >
            <Text
              numberOfLines={1}
              ellipsizeMode="tail"
              style={[styles.name, { color: shade.text }]}
            >
              {tag.name}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s, marginBottom: space.m },
  tag: {
    borderWidth: 1,
    borderRadius: 0,
    paddingVertical: space.xs,
    paddingHorizontal: space.s,
    maxWidth: '100%',
  },
  name: { ...type.small, flexShrink: 1 },
});
