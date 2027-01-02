import { useEffect, useState, type ComponentType } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { improveTranscriptionApi } from '../api/improveTranscription';
import { listPeople } from '../api/people';
import { track } from '../findings/track';
import { useMe } from '../SignInGate';
import { AiSettingsSection } from './settings/ai/AiSettingsSection';
import { AgentsSection } from './settings/agents/AgentsSection';
import { BackupsSection } from './settings/backups/BackupsSection';
import { CorrectionsSection } from './settings/corrections/CorrectionsSection';
import { ImproveTranscriptionSection } from './settings/improve/ImproveTranscriptionSection';
import { FindingsSection } from './settings/findings/FindingsSection';
import { PeopleSection } from './settings/PeopleSection';
import { CleanupSection } from './settings/cleanup/CleanupSection';
import { PhonesSection } from './settings/PhonesSection';
import { SignInSection } from './settings/SignInSection';
import { ServerWebhooksSection } from './settings/ServerWebhooksSection';
import { StorageSection } from './settings/StorageSection';
import { SummariesSection } from './settings/summaries/SummariesSection';
import { TemplatesSection } from './settings/summaries/TemplatesSection';
import { TagsSection } from './settings/tags/TagsSection';
import { TranscriptionSection } from './settings/transcription/TranscriptionSection';
import { UsageSection } from './settings/usage/UsageSection';
import { VocabularySection } from './settings/vocabulary/VocabularySection';
import { AdminVoiceSection } from './settings/voice/AdminVoiceSection';
import { VoiceProfileSection } from './settings/voice/VoiceProfileSection';
import { WebhooksSection } from './settings/WebhooksSection';

export type SectionProps = {
  onPendingChange?: (pending: number) => void;
  onImproveShownChange?: (shown: boolean) => void;
};
type SectionEntry = { id: string; label: string; Section: ComponentType<SectionProps> };

const you: SectionEntry[] = [
  { id: 'phones', label: 'Phones', Section: PhonesSection },
  { id: 'vocabulary', label: 'Vocabulary', Section: VocabularySection },
  { id: 'clean-up', label: 'Clean-up', Section: CleanupSection },
  { id: 'summaries', label: 'Summaries', Section: SummariesSection },
  { id: 'summary-templates', label: 'Summary templates', Section: TemplatesSection },
  { id: 'tags', label: 'Tags', Section: TagsSection },
  { id: 'agents', label: 'Agents', Section: AgentsSection },
  { id: 'webhooks', label: 'Webhooks', Section: WebhooksSection },
  { id: 'ai', label: 'AI', Section: AiSettingsSection },
  { id: 'usage', label: 'Usage', Section: UsageSection },
  { id: 'voice-profile', label: 'Voice profile', Section: VoiceProfileSection },
];
// Improve transcription ends You and shows only while the server's switch is on (shown). Corrections ends This server and
// an admin always sees it, switch on or off, because it is the page that turns the switch back on (D40).
const improve: SectionEntry = {
  id: 'improve-transcription',
  label: 'Improve transcription',
  Section: ImproveTranscriptionSection,
};
const corrections: SectionEntry = {
  id: 'corrections',
  label: 'Corrections',
  Section: CorrectionsSection,
};
// Backups and then Transcription sit between Storage and Server webhooks, for admins only.
const backups: SectionEntry = { id: 'backups', label: 'Backups', Section: BackupsSection };
const transcription: SectionEntry = {
  id: 'transcription',
  label: 'Transcription',
  Section: TranscriptionSection,
};
// Ends This server, for admins only.
const findings: SectionEntry = {
  id: 'feature-counts',
  label: 'Feature counts',
  Section: FindingsSection,
};
const server: SectionEntry[] = [
  { id: 'people', label: 'People', Section: PeopleSection },
  { id: 'sign-in', label: 'Sign-in', Section: SignInSection },
  { id: 'storage', label: 'Storage', Section: StorageSection },
  { id: 'server-webhooks', label: 'Server webhooks', Section: ServerWebhooksSection },
  { id: 'voice-profiles', label: 'Voice profiles', Section: AdminVoiceSection },
];

export function SettingsPage() {
  const me = useMe();
  const navigate = useNavigate();
  const { section } = useParams();
  // The address picks the section (/settings/webhooks is a link); a click picks it and moves the address.
  const [seen, setSeen] = useState(section);
  const [chosen, setChosen] = useState(section);
  if (seen !== section) {
    setSeen(section);
    setChosen(section);
  }
  const [pending, setPending] = useState(0);
  const isAdmin = me?.isAdmin === true;
  // The badge needs the count before the People tab is opened, so load the list once here.
  useEffect(() => {
    if (isAdmin) {
      listPeople()
        .then((people) => setPending(people.people.filter((r) => r.status === 'waiting').length))
        .catch(() => setPending(0));
    }
  }, [isAdmin]);
  // Improve transcription waits for the server to say it is on; if that read fails the entry stays hidden.
  const [improveShown, setImproveShown] = useState(false);
  useEffect(() => {
    improveTranscriptionApi
      .get()
      .then((view) => setImproveShown(view.shown))
      .catch(() => setImproveShown(false));
  }, []);
  // The "This server" group is for admins; it hides once /api/me says the person is not one.
  const showServer = me?.isAdmin !== false;
  const youEntries = improveShown ? [...you, improve] : you;
  const serverEntries = isAdmin
    ? [
        ...server.slice(0, server.findIndex((s) => s.id === 'storage') + 1),
        backups,
        transcription,
        ...server.slice(server.findIndex((s) => s.id === 'storage') + 1),
        corrections,
        findings,
      ]
    : server;
  const visible = showServer ? [...youEntries, ...serverEntries] : youEntries;
  const active = visible.find((s) => s.id === chosen) ?? visible[0];
  const { Section } = active;
  // Not before /api/me, and not while the section in the address isn't in the list yet: Phones stands in until then.
  const settled = me !== null && (chosen === undefined || chosen === active.id);
  useEffect(() => {
    if (settled) track('settings.opened', { section: active.id });
  }, [settled, active.id]);

  const tab = ({ id, label }: SectionEntry) => (
    <button
      key={id}
      role="tab"
      type="button"
      aria-selected={id === active.id}
      onClick={() => {
        setChosen(id);
        navigate(`/settings/${id}`);
      }}
      className={`rounded-lg px-2.5 py-[7px] text-left text-[13.5px] font-bold ${
        id === active.id
          ? 'border border-edge bg-panel text-ink'
          : 'border border-transparent text-ink-muted'
      }`}
    >
      {label}
      {id === 'people' && pending > 0 && (
        <>
          {' '}
          <span
            data-testid="people-pending-badge"
            className="ml-1 rounded-full bg-wait-soft px-1.5 text-xs font-bold text-wait"
          >
            {pending}
            <span className="sr-only"> pending</span>
          </span>
        </>
      )}
    </button>
  );

  return (
    <div className="grid grid-cols-[180px_1fr] gap-6">
      <nav aria-label="Settings" className="grid content-start gap-4">
        <div className="grid gap-0.5">
          <h2 className="px-2.5 text-xs font-bold uppercase text-ink-muted">You</h2>
          <div role="tablist" aria-orientation="vertical" className="grid gap-0.5">
            {youEntries.map(tab)}
          </div>
        </div>
        {showServer && (
          <div className="grid gap-0.5">
            <h2 className="px-2.5 text-xs font-bold uppercase text-ink-muted">This server</h2>
            <div role="tablist" aria-orientation="vertical" className="grid gap-0.5">
              {serverEntries.map(tab)}
            </div>
          </div>
        )}
      </nav>
      <div role="tabpanel">
        <Section onPendingChange={setPending} onImproveShownChange={setImproveShown} />
      </div>
    </div>
  );
}
