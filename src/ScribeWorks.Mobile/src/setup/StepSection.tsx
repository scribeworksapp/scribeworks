import { SectionHeader } from '../theme';
import { settingsSections } from '../settings/registry';
import type { SettingsSectionId, StepContext } from '../settings/types';

// A wizard step shows one section of a Settings group by drawing the section's own component (K4), never a copy of
// its rows. The section gets the step, so the few that draw differently in a step can.
export function StepSection({
  id,
  step,
  header,
}: {
  id: SettingsSectionId;
  step: StepContext;
  // The label above the section in this step, when it has one ("Speech model for these").
  header?: string;
}) {
  const Section = settingsSections[id].Component;
  return (
    <>
      {header ? <SectionHeader label={header} /> : null}
      <Section step={step} />
    </>
  );
}
