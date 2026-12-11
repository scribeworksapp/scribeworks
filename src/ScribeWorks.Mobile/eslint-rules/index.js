// Local ESLint plugin `scribeworks`: the guard rails that keep screens on the shared theme kit.

const rawPressables = [
  'Pressable',
  'TouchableOpacity',
  'TouchableHighlight',
  'TouchableWithoutFeedback',
  'TouchableNativeFeedback',
];

/** A rule that reports named imports (or the whole module) from one source. */
function importRule(description, source, names, message) {
  return {
    meta: { type: 'problem', docs: { description }, schema: [], messages: { banned: message } },
    create(context) {
      return {
        ImportDeclaration(node) {
          if (node.source.value !== source) return;
          if (!names) {
            context.report({ node, messageId: 'banned' });
            return;
          }
          for (const specifier of node.specifiers) {
            if (specifier.type === 'ImportSpecifier' && names.includes(specifier.imported.name)) {
              context.report({ node: specifier, messageId: 'banned' });
            }
          }
        },
      };
    },
  };
}

const noRawFontSize = {
  meta: {
    type: 'problem',
    docs: { description: 'fontSize and lineHeight come from a type token' },
    schema: [],
    messages: { banned: 'Use a type token from src/theme, not a number for {{name}}.' },
  },
  create(context) {
    return {
      Property(node) {
        const name = node.key.type === 'Identifier' ? node.key.name : node.key.value;
        if (name !== 'fontSize' && name !== 'lineHeight') return;
        if (node.value.type === 'Literal' && typeof node.value.value === 'number') {
          context.report({ node, messageId: 'banned', data: { name } });
        }
      },
    };
  },
};

module.exports = {
  rules: {
    'no-raw-pressable': importRule(
      'Touchables come from src/theme',
      'react-native',
      rawPressables,
      'Use Tappable from src/theme, not a raw touchable from react-native.',
    ),
    'no-raw-modal': importRule(
      'Sheets use BottomSheet',
      'react-native',
      ['Modal'],
      'Use BottomSheet from src/theme, not Modal from react-native.',
    ),
    'no-raw-font-size': noRawFontSize,
    'no-raw-haptics': importRule(
      'Haptics go through useHaptics()',
      'expo-haptics',
      null,
      'Use useHaptics() from src/theme, not expo-haptics.',
    ),
  },
};
