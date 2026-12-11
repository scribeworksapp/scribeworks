import { AlertIcon } from './AlertIcon';
import { BookIcon } from './BookIcon';
import { ExternalLinkIcon } from './ExternalLinkIcon';
import { StopIcon } from './StopIcon';
import { TrashIcon } from './TrashIcon';
import { UsersIcon } from './UsersIcon';

const icons = [
  ['Trash', TrashIcon],
  ['External link', ExternalLinkIcon],
  ['Stop', StopIcon],
  ['Users', UsersIcon],
  ['Book', BookIcon],
  ['Alert', AlertIcon],
] as const;

export function VoiceIconsStory() {
  return (
    <div data-testid="voice-icons" className="panel inline-grid grid-cols-3 gap-4 p-4 text-ink">
      {icons.map(([label, IconCmp]) => (
        <div key={label} className="flex flex-col items-center gap-1 text-meta">
          <IconCmp size={24} />
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}
