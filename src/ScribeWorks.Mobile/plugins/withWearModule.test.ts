import { describe, expect, it } from 'vitest';
import { addWearToSettings, setWearVersionCode, wearVersionCodeFor } from './withWearModule';

const settings = "rootProject.name = 'ScribeWorks'\ninclude ':app'\n";

describe('addWearToSettings', () => {
  it('adds the include and the projectDir once', () => {
    const out = addWearToSettings(settings);
    expect(out).toContain("include ':wear'");
    expect(out).toContain(
      "project(':wear').projectDir = new File(rootProject.projectDir, '../targets/wear')",
    );
    expect(out.startsWith(settings)).toBe(true);
    expect(out.split("include ':wear'")).toHaveLength(2);
  });

  it('changes nothing on a second run', () => {
    const once = addWearToSettings(settings);
    expect(addWearToSettings(once)).toBe(once);
  });

  it('adds a line break when the file has no trailing newline', () => {
    expect(addWearToSettings("include ':app'")).toContain("include ':app'\n\ninclude ':wear'");
  });
});

describe('setWearVersionCode', () => {
  const entries = (props: ReturnType<typeof setWearVersionCode>) =>
    props.filter((p) => p.type === 'property' && p.key === 'wearVersionCode');

  it('is 1 000 000 000 plus the phone versionCode', () => {
    expect(wearVersionCodeFor(42)).toBe(1000000042);
    const out = setWearVersionCode(
      [{ type: 'property', key: 'org.gradle.jvmargs', value: '-Xmx2g' }],
      42,
    );
    expect(entries(out)).toEqual([
      { type: 'property', key: 'wearVersionCode', value: '1000000042' },
    ]);
    expect(out[0]).toEqual({ type: 'property', key: 'org.gradle.jvmargs', value: '-Xmx2g' });
  });

  it('replaces the entry on a second run instead of duplicating it', () => {
    const first = setWearVersionCode([], 42);
    const second = setWearVersionCode(first, 43);
    expect(entries(second)).toEqual([
      { type: 'property', key: 'wearVersionCode', value: '1000000043' },
    ]);
  });
});
