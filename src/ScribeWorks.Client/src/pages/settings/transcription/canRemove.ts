import type { LocalModelRowView } from '../../../api/transcriptionTypes';

// The server refuses to remove a model while it downloads, and there is nothing to remove before that.
export function canRemove(model: LocalModelRowView): boolean {
  return model.place === 'on_instance' || model.place === 'in_bucket';
}
