import type { CardProps } from './types';
import { summaryTestIds } from './testIds';

// TODO replace this placeholder with the template picker
export function TemplatePicker(props: CardProps) {
  void props;
  return <span data-testid={summaryTestIds.templatePicker} />;
}
