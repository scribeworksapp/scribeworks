import { Text } from 'react-native';
import { LanguageTag } from '../../languages/LanguageTag';

// A line's tag after its text, drawn from the tag the line carries ("TH"); nothing when it has none.
export function LineTag({ tag }: { tag: string | null | undefined }) {
  if (!tag) return null;
  return (
    <Text>
      {' '}
      <LanguageTag code={tag.toLowerCase()} />
    </Text>
  );
}
