import { useEffect, useState, type ComponentType } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { listPeople } from '../api/people';
import { useMe } from '../SignInGate';
import { PeopleSection } from './settings/PeopleSection';
import { PhonesSection } from './settings/PhonesSection';
import { StorageSection } from './settings/StorageSection';
import { SummariesSection } from './settings/summaries/SummariesSection';
import { TemplatesSection } from './settings/summaries/TemplatesSection';

type SectionProps = { onPendingChange?: (pending: number) => void };
const sections: { id: string; label: string; Section: ComponentType<SectionProps> }[] = [
  { id: 'phones', label: 'Phones', Section: PhonesSection },
  { id: 'summaries', label: 'Summaries', Section: SummariesSection },
  { id: 'summary-templates', label: 'Summary templates', Section: TemplatesSection },
  { id: 'people', label: 'People', Section: PeopleSection },
  { id: 'storage', label: 'Storage', Section: StorageSection },
];

export function SettingsPage() {
  const me = useMe();
  const { section } = useParams();
  const navigate = useNavigate();
  const [picked, setPicked] = useState('phones');
  const active = section ?? picked;
  const [pending, setPending] = useState(0);
  const isAdmin = me?.isAdmin === true;
  // The badge needs the count before the People tab is opened, so load the list once here.
  useEffect(() => {
    if (isAdmin) {
      listPeople()
        .then((people) => setPending(people.rows.filter((r) => r.state === 'pending').length))
        .catch(() => setPending(0));
    }
  }, [isAdmin]);
  // The People and Storage tabs are for admins; they hide once /api/me says the person is not one.
  const visible = sections.filter(
    (s) => (s.id !== 'people' && s.id !== 'storage') || me?.isAdmin !== false,
  );
  const { Section } = visible.find((s) => s.id === active) ?? visible[0];
  return (
    <>
      <div className="grid grid-cols-[180px_1fr] gap-6">
        <div role="tablist" aria-orientation="vertical" className="grid content-start gap-0.5">
          {visible.map(({ id, label }) => (
            <button
              key={id}
              role="tab"
              type="button"
              aria-selected={id === active}
              onClick={() => {
                setPicked(id);
                navigate(`/settings/${id}`);
              }}
              className={`rounded-lg px-2.5 py-[7px] text-left text-[13.5px] font-bold ${
                id === active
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
          ))}
        </div>
        <div role="tabpanel">
          <Section onPendingChange={setPending} />
        </div>
      </div>
    </>
  );
}
