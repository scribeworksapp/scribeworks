// Raises OkHttp to 5.x in the Android app (SCR-1428). React Native and Expo ask for 4.9.2, and Media3 (expo-audio) lifts
// that to 4.12.0, which crashes the app when a connection drops while more than 8 KB of request headers are being sent
// (https://github.com/square/okhttp/issues/8283). 5.0 fixed it; no 4.x release has the fix.
// The BOM moves every OkHttp artifact together: okhttp-urlconnection 4.x does not link against okhttp 5. It only ever
// raises a version, so a dependency that asks for a newer one still gets it. Remove this plugin when they all ask for 5.x.
const { withAppBuildGradle } = require('expo/config-plugins');

const OKHTTP_VERSION = '5.3.2';
const BOM_LINE = `implementation(platform("com.squareup.okhttp3:okhttp-bom:${OKHTTP_VERSION}"))`;

/** Adds the OkHttp BOM to the app's dependencies, once. */
function addOkHttpBom(contents) {
  if (contents.includes(BOM_LINE)) return contents;
  const out = contents.replace(/^dependencies \{$/m, (line) => `${line}\n    ${BOM_LINE}\n`);
  if (out === contents) throw new Error('withOkHttp: no dependencies block in app/build.gradle');
  return out;
}

function withOkHttp(config) {
  return withAppBuildGradle(config, (mod) => {
    mod.modResults.contents = addOkHttpBom(mod.modResults.contents);
    return mod;
  });
}

module.exports = { default: withOkHttp, addOkHttpBom };
