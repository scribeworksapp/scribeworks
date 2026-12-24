import { describe, expect, it } from 'vitest';
import appJson from '../app.json';
import { addOkHttpBom } from './withOkHttp';

const gradle =
  'android {\n}\n\ndependencies {\n    implementation("com.facebook.react:react-android")\n}\n';

describe('addOkHttpBom', () => {
  // 4.10 to 4.12 kill the app when a connection drops while large request headers are being sent (SCR-1428).
  it('puts an OkHttp 5 BOM in the app dependencies', () => {
    expect(addOkHttpBom(gradle)).toMatch(
      /^dependencies \{\n {4}implementation\(platform\("com\.squareup\.okhttp3:okhttp-bom:5\.\d+\.\d+"\)\)$/m,
    );
  });

  it('keeps the rest of the file and changes nothing on a second run', () => {
    const once = addOkHttpBom(gradle);
    expect(once).toContain('implementation("com.facebook.react:react-android")');
    expect(addOkHttpBom(once)).toBe(once);
  });

  it('fails the prebuild when there is no dependencies block to add it to', () => {
    expect(() => addOkHttpBom('android {\n}\n')).toThrow('no dependencies block');
  });
});

it('is listed in app.json, so every build gets it', () => {
  expect(appJson.expo.plugins).toContain('./plugins/withOkHttp');
});
