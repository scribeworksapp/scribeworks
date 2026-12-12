const noop = async () => undefined;

export const impactAsync = noop;
export const notificationAsync = noop;
export const selectionAsync = noop;
export const ImpactFeedbackStyle = { Light: 'light', Medium: 'medium', Heavy: 'heavy' } as const;
export const NotificationFeedbackType = {
  Success: 'success',
  Warning: 'warning',
  Error: 'error',
} as const;
