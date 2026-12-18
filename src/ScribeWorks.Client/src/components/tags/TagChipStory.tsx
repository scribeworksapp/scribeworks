import { TagChip } from './TagChip';

const LONG = 'Quarterly planning with the whole leadership team';

// Every chip the spec shows, in one box for the screenshots.
export function TagChipStory() {
  return (
    <div data-testid="chips" className="grid w-[420px] justify-items-start gap-3 bg-ground p-4">
      <TagChip name="Acme rollout" colour="#5562d6" />
      <TagChip name="Acme rollout" colour="#5562d6" onRemove={() => {}} />
      <TagChip name="Hiring" colour="#c23a9b" size="sm" onClick={() => {}} />
      <TagChip name="Hiring" colour="#c23a9b" size="sm" active onClick={() => {}} />
      <TagChip name={LONG} colour="#e36209" />
      <TagChip name="Yellow" colour="#ffff00" />
    </div>
  );
}
