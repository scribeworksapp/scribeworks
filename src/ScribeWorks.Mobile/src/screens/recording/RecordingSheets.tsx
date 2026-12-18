import { engineModelName } from '../../models/engineModel';
import { LineActions } from './cleanup/LineActions';
import { ModeSheet } from './cleanup/ModeSheet';
import { WriteAsSheet } from './cleanup/WriteAsSheet';
import { TranscribeAgainSheet } from './languages/TranscribeAgainSheet';
import { NameSpeakerSheet } from './speakers/NameSpeakerSheet';
import { RecordingDetailsSheet } from './RecordingDetailsSheet';
import { RecordingMenuSheet } from './RecordingMenuSheet';
import type { RecordingPage } from './recordingPage';
import { whenLabel } from './segmentLogic';
import { useServerAgainModel } from './server/useServerAgainModel';

// Mounts every sheet of the page; `page.sheet` says which one is open.
export function RecordingSheets({ page }: { page: RecordingPage }) {
  const { rec, sheet, speakersRecording } = page;
  const closeMenu = page.closeSheet;
  // The server can do it again with the audio it has, also when this phone's copy is gone.
  const canTranscribeAgain = useServerAgainModel(rec) !== null || page.hasAudio;
  return (
    <>
      <RecordingMenuSheet
        open={sheet === 'menu'}
        onClose={closeMenu}
        hasSummary={page.summaryText !== null}
        hasTranscript={page.segments.length > 0}
        canTranscribeAgain={canTranscribeAgain}
        sendToWebhooks={rec.sendToWebhooks}
        webhookSummary={page.webhookSummary}
        webhookError={page.webhookError}
        onCopySummary={() => void page.copySummary()}
        onShareSummary={page.shareSummary}
        onShareTranscript={page.shareTranscript}
        onRename={page.startRename}
        onTranscribeAgain={() => page.openSheet('transcribeAgain')}
        onDetails={() => page.openSheet('details')}
        onSendToWebhooksChange={page.changeSendToWebhooks}
        onDelete={page.confirmDelete}
      />

      {sheet === 'details' && (
        <RecordingDetailsSheet
          serverId={rec.serverId}
          transcribed={{
            deviceLabel: 'This phone',
            modelLabel: engineModelName(rec.engine),
            whenLabel: whenLabel(rec.uploadedAt ?? rec.createdAt, page.now()),
          }}
          rec={rec}
          segments={page.segments}
          onClose={page.closeSheet}
        />
      )}
      {sheet === 'transcribeAgain' && <TranscribeAgainSheet page={page} />}

      <ModeSheet
        open={sheet === 'mode'}
        view={page.cleanup.view}
        onPick={(mode) => page.cleanup.start({ mode })}
        onClose={page.closeSheet}
      />
      <LineActions
        line={sheet === 'lineActions' ? page.actionLine : null}
        serverId={rec.serverId}
        onWriteAs={page.openWriteAs}
        onClose={page.closeSheet}
      />
      <WriteAsSheet
        line={sheet === 'writeAs' ? page.writeAsLine : null}
        serverId={rec.serverId}
        onClose={page.closeSheet}
      />
      {speakersRecording && (
        <NameSpeakerSheet
          speaker={page.naming}
          audio={{ localUri: rec.audioUri, remoteUrl: speakersRecording.audioUrl }}
          prepareRemotePlay={page.prepareRemotePlay}
          names={page.speakerNames}
          onSave={page.saveSpeakerName}
          onClose={() => page.setNamingId(null)}
        />
      )}
    </>
  );
}
