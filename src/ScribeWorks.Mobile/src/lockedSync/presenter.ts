import type { CardPayload, WidgetWaiting } from '../../modules/lock-card';
import type {
  LockCardPresenter,
  PresenterContext,
  PresenterResult,
} from '../core/lockedSync/LockCardPresenter';
import { runProgress } from '../core/pipeline/runProgress';
import type { LocalRecording } from '../core/recordings/types';

const LOW_BATTERY = 0.2;
const LATER_MS = 60 * 60 * 1000;

const transcribeStages: readonly string[] = [
  'copying',
  'queued',
  'diarizing',
  'transcribing',
  'paused_battery',
  'paused_hot',
];

// The same keys as the pipeline's own order (createdAt, recordedAt, id). The pipeline's function is private, so the order
// is pinned by a test here.
function oldestFirst(a: LocalRecording, b: LocalRecording): number {
  return (
    a.createdAt.localeCompare(b.createdAt) ||
    a.recordedAt.localeCompare(b.recordedAt) ||
    a.id.localeCompare(b.id)
  );
}

function isPending(row: LocalRecording): boolean {
  if (row.deletedAt) return false;
  if (row.stage === 'uploaded') return false;
  if (row.stage === 'failed') return row.error?.stage === 'upload';
  return true;
}

function percent(row: LocalRecording): number {
  return Math.round(Math.min(1, Math.max(0, row.progress)) * 100);
}

function card(title: string, text: string, extra: Partial<CardPayload> = {}): CardPayload {
  return { title, text, progress: null, ongoing: false, action: null, ...extra };
}

function waiting(
  cardPayload: CardPayload,
  schedule: PresenterResult['schedule'],
  ctx: PresenterContext,
  widget: PresenterResult['widget'],
  reason: WidgetWaiting,
): PresenterResult {
  // Only Android has windows to schedule.
  return {
    phase: 'waiting',
    card: cardPayload,
    schedule: ctx.platform === 'android' ? schedule : null,
    widget: { ...widget, waiting: reason },
  };
}

export function createLockCardPresenter(): LockCardPresenter {
  return {
    present(rows, ctx) {
      const pending = rows.filter(isPending).sort(oldestFirst);
      const uploaded = rows
        .filter((r) => !r.deletedAt && r.uploadedAt)
        .map((r) => r.uploadedAt as string);
      const widget = {
        toSync: pending.length,
        lastSyncAt: uploaded.length ? uploaded.reduce((a, b) => (a >= b ? a : b)) : null,
        waiting: null,
      };

      if (pending.length === 0) {
        return {
          phase: 'done',
          card: card('Synced', 'Goes away in a minute.'),
          schedule: null,
          widget,
        };
      }

      const total = pending.length;
      const place = (row: LocalRecording) => `${pending.indexOf(row) + 1} of ${total}`;
      const host = ctx.serverHost;

      if (ctx.budgetUsed) {
        return waiting(
          card('Paused', 'Carries on later'),
          { reason: 'later', delayMs: LATER_MS },
          ctx,
          widget,
          'later',
        );
      }

      const toTranscribe = pending.filter((r) => transcribeStages.includes(r.stage));
      if (toTranscribe.length > 0) {
        const current =
          toTranscribe.find((r) => r.stage === 'diarizing' || r.stage === 'transcribing') ??
          toTranscribe[0];
        const hot = ctx.hot || toTranscribe.some((r) => r.stage === 'paused_hot');
        if (hot) {
          const row = toTranscribe.find((r) => r.stage === 'paused_hot') ?? current;
          return {
            phase: 'working',
            card: card(
              'Paused · phone hot',
              `${place(row)} at ${percent(row)}%. Carries on when it cools down.`,
              {
                progress: row.progress,
                ongoing: true,
              },
            ),
            schedule: null,
            widget,
          };
        }
        if (!ctx.charging && ctx.battery < LOW_BATTERY) {
          return waiting(
            card(
              `Paused · battery ${Math.round(ctx.battery * 100)}%`,
              'Carries on above 20% or when charging.',
            ),
            { reason: 'charging', delayMs: 0 },
            ctx,
            widget,
            'charging',
          );
        }
        const then = ctx.platform === 'ios' ? 'ScribeWorks · ' : '';
        const after =
          ctx.platform === 'ios'
            ? ' · then uploads'
            : host
              ? ` · then uploads to ${host}`
              : ' · then uploads';
        if (current.stage === 'diarizing') {
          const speakers = runProgress(current);
          return {
            phase: 'working',
            // The design's title: "Finding speakers 40%" on Android; the bar is the whole run's.
            card: card(
              ctx.platform === 'ios'
                ? 'Finding speakers'
                : `Finding speakers ${speakers.stagePct}%`,
              `${then}${place(current)}${after}`,
              { progress: speakers.overall, ongoing: true },
            ),
            schedule: null,
            widget,
          };
        }
        return {
          phase: 'working',
          // The design's title: "Transcribing 42%" on Android. Native shows it as given and draws progress as the bar.
          card: card(
            ctx.platform === 'ios' ? 'Transcribing' : `Transcribing ${percent(current)}%`,
            `${then}${place(current)}${after}`,
            {
              progress: runProgress(current).overall,
              ongoing: true,
            },
          ),
          schedule: null,
          widget,
        };
      }

      // Everything left is an upload.
      if (!ctx.signedIn) {
        return waiting(
          card('Sign in to upload', 'Opens ScribeWorks to sign in.'),
          null,
          ctx,
          widget,
          'signIn',
        );
      }
      const wifiOnly = (r: LocalRecording) => !ctx.useMobileData && !ctx.mobileDataOnce.has(r.id);
      // With mobile data allowed, waiting_network means the upload stage found no network at all, so it is not sendable.
      const sendable = pending.filter(
        (r) => r.stage === 'uploading' || (r.stage === 'transcribed' && !wifiOnly(r)),
      );
      if (sendable.length > 0) {
        const current = sendable.find((r) => r.stage === 'uploading') ?? sendable[0];
        const text =
          ctx.platform === 'ios'
            ? `ScribeWorks · ${place(current)}`
            : host
              ? `${place(current)} · to ${host}`
              : place(current);
        return {
          phase: 'working',
          card: card('Uploading', text, { ongoing: true }),
          schedule: null,
          widget,
        };
      }
      const onWifi = pending.filter(
        (r) => (r.stage === 'transcribed' || r.stage === 'waiting_network') && wifiOnly(r),
      );
      if (onWifi.length > 0) {
        return waiting(
          card(`${onWifi.length} waiting for Wi-Fi`, "Transcribed. Uploads when you're on Wi-Fi.", {
            action: { id: 'use_mobile_data', label: 'Use mobile data' },
          }),
          { reason: 'wifi', delayMs: 0 },
          ctx,
          widget,
          'wifi',
        );
      }
      if (pending.some((r) => r.stage === 'failed' || r.stage === 'waiting_network')) {
        return waiting(
          card(host ? `Couldn't reach ${host}` : "Couldn't reach your server", 'Will try again.', {
            action: { id: 'try_again', label: 'Try again' },
          }),
          { reason: 'network', delayMs: 0 },
          ctx,
          widget,
          'network',
        );
      }
      return waiting(
        card('Waiting for approval', 'Carries on once the server approves it.'),
        { reason: 'later', delayMs: LATER_MS },
        ctx,
        widget,
        'approval',
      );
    },
  };
}
