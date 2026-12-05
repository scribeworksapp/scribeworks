import { useState, type ComponentType } from 'react';
import { PeopleSection } from './settings/PeopleSection';
import { PhonesSection } from './settings/PhonesSection';
import { StorageSection } from './settings/StorageSection';

const sections: { id: string; label: string; Section: ComponentType }[] = [
  { id: 'phones', label: 'Phones', Section: PhonesSection },
  { id: 'people', label: 'People', Section: PeopleSection },
  { id: 'storage', label: 'Storage', Section: StorageSection },
];

export function SettingsPage() {
  const [active, setActive] = useState('phones');
  const { Section } = sections.find((s) => s.id === active) ?? sections[0];
  return (
    <>
      <h1 className="page-title">Settings</h1>
      <div className="mt-6 grid grid-cols-[180px_1fr] gap-6">
        <div role="tablist" aria-orientation="vertical" className="grid content-start gap-0.5">
          {sections.map(({ id, label }) => (
            <button
              key={id}
              role="tab"
              type="button"
              aria-selected={id === active}
              onClick={() => setActive(id)}
              className={`rounded-lg px-2.5 py-[7px] text-left text-[13.5px] font-semibold ${
                id === active
                  ? 'border border-edge bg-panel text-ink'
                  : 'border border-transparent text-ink-muted'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div role="tabpanel">
          <Section />
        </div>
      </div>
    </>
  );
}
