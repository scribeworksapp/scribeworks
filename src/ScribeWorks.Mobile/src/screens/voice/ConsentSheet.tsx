import type { FC } from 'react';
import { View } from 'react-native';
import type { VoiceConsentView } from '../../core/voice/types';

export interface ConsentSheetProps {
  consent: VoiceConsentView;
  onAgreed(consentId: string): void;
  onClose(): void;
}

// TODO: the consent text, the tick, the signed name and the sign button.
export const ConsentSheet: FC<ConsentSheetProps> = () => <View testID="consent-sheet" />;
