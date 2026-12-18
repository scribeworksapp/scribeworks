import { useState } from 'react';
import type {
  SpeechModelOption,
  TranscriptionOptions,
} from '../../../../core/transcription/TranscriptionApi';
import { SettingsAnchor } from '../../../../settings/SettingsAnchor';
import { SettingsRow, useToast } from '../../../../theme';
import { useServices } from '../../../../services/ServicesProvider';
import { Pill } from '../models/ModelPill';
import { ServerModelSheet } from './ServerModelSheet';
import { modelDescription, pickDescription, pickTitle, saveFailed } from './serverModelText';

export const serverModelRowTestId = 'server-model-row';

interface Props {
  options: TranscriptionOptions;
  picked: string | null;
  chosen: SpeechModelOption | null;
}

// The model a recording gets, and the way to the sheet that changes it. When no model can be used yet it asks for one.
export function ServerModelRow({ options, picked, chosen }: Props) {
  const { serverTranscriptionSettings } = useServices();
  const toast = useToast();
  const [picking, setPicking] = useState(false);
  const title = chosen?.name ?? pickTitle;
  const description = chosen ? modelDescription(options, picked, chosen) : pickDescription;
  const pill = chosen ? (chosen.where === 'cloud' ? 'Cloud' : 'On your server') : null;
  return (
    <>
      <SettingsAnchor rowId="server-transcription.model">
        <SettingsRow
          title={title}
          description={description}
          wrapDescription
          accessibilityLabel={`${title}, ${pill ? `${pill}, ` : ''}${description}`}
          testID={serverModelRowTestId}
          right={
            pill ? (
              <Pill text={pill} tone={chosen?.where === 'cloud' ? 'wait' : 'info'} />
            ) : undefined
          }
          chevron
          onPress={() => setPicking(true)}
        />
      </SettingsAnchor>
      <ServerModelSheet
        open={picking}
        onClose={() => setPicking(false)}
        options={options}
        selected={chosen?.ref ?? null}
        onPick={(model) => {
          setPicking(false);
          serverTranscriptionSettings
            .set({ model: model.ref })
            .catch(() => toast.show(saveFailed, { tone: 'error' }));
        }}
      />
    </>
  );
}
