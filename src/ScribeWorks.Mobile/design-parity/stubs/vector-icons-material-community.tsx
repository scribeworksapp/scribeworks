import { Text, type ColorValue } from 'react-native';
import glyphMap from '@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/MaterialCommunityIcons.json';

// The real MaterialCommunityIcons for the harness: the glyph's code point drawn through the icon font, which main.tsx
// loads with @font-face from node_modules. (@expo/vector-icons itself does not parse in Vite.)
type Props = { name: keyof typeof glyphMap; size?: number; color?: ColorValue } & Record<
  string,
  unknown
>;

export default function MaterialCommunityIcons({ name, size = 12, color }: Props) {
  return (
    <Text
      selectable={false}
      style={{
        fontFamily: 'material-community',
        fontSize: size,
        color,
        fontStyle: 'normal',
        fontWeight: 'normal',
      }}
    >
      {String.fromCodePoint(glyphMap[name])}
    </Text>
  );
}
