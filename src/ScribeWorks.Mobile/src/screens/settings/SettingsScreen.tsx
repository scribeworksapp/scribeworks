import { useState } from 'react';
import { Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Icon, IconButton, ScreenHeading, radius, size, space, type, useTheme } from '../../theme';
import { screenTestIds } from '../screenTestIds';
import { AccountCard } from './AccountCard';
import { SettingsGroupList } from './SettingsGroupList';
import { SettingsSearchResults } from './SettingsSearchResults';

// The first Settings screen: the heading, a search field, then the account card and the group list, or the search
// results while the field has text. Each group opens on its own screen.
export function SettingsScreen() {
  const { colors } = useTheme();
  const [query, setQuery] = useState('');
  const searching = query.trim().length > 0;
  const heading = <ScreenHeading title="Settings" />;
  return (
    <ScrollView
      style={{ backgroundColor: colors.ground }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      testID={screenTestIds.settings}
    >
      {Platform.OS === 'ios' ? <View style={styles.iosHeading}>{heading}</View> : heading}
      <View style={[styles.search, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
        <Icon name="search" color={colors.inkMuted} size={20} />
        <TextInput
          testID="settings-search"
          accessibilityLabel="Search settings"
          placeholder="Search settings"
          placeholderTextColor={colors.inkMuted}
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          style={[styles.input, type.body, { color: colors.ink }]}
        />
        {query.length > 0 ? (
          <IconButton
            testID="settings-search-clear"
            icon="close"
            size={20}
            accessibilityLabel="Clear search"
            onPress={() => setQuery('')}
          />
        ) : null}
      </View>
      {searching ? (
        <SettingsSearchResults query={query} />
      ) : (
        <>
          <AccountCard />
          <SettingsGroupList />
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.edge, paddingBottom: space.xl },
  iosHeading: { marginHorizontal: -space.edge },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    borderWidth: 1,
    borderRadius: radius.card,
    paddingHorizontal: space.m,
    height: size.listRow1,
  },
  input: { flex: 1, paddingVertical: 0 },
});
