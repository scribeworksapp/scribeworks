import type { CleanupView, CleanupViewName } from '../../../api/cleanupTypes';
import { cleanupTestIds } from './testIds';

export type ViewSwitchProps = {
  view: CleanupViewName;
  onChange: (view: CleanupViewName) => void;
  cleanup: CleanupView;
};

// TODO: the Clean, Changes and Raw tabs; Clean and Changes are disabled unless the state is ready or partial.
export function ViewSwitch(props: ViewSwitchProps) {
  void props;
  return <div data-testid={cleanupTestIds.viewSwitch} hidden />;
}
