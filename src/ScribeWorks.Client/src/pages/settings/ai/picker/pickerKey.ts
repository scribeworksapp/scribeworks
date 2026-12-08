import type { ModelRefView } from '../../../../api/aiTypes';

export const refKey = (ref: ModelRefView) => `${ref.providerId}:${ref.modelId}`;
