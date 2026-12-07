// Adds the Wear OS module (targets/wear, C4 of SCR-562) to the prebuilt Android project, and writes its versionCode.
// Both transforms are pure and exported, so Vitest can test them without running `expo prebuild`.
const { withSettingsGradle, withGradleProperties } = require('expo/config-plugins');

const WEAR_VERSION_CODE_OFFSET = 1000000000;
const VERSION_CODE_PROPERTY = 'wearVersionCode';
const INCLUDE_LINE = "include ':wear'";
// android/ is the Gradle root, so targets/ is one level up from it.
const PROJECT_DIR_LINE =
  "project(':wear').projectDir = new File(rootProject.projectDir, '../targets/wear')";

/** Appends the `:wear` include and its projectDir to settings.gradle, once. */
function addWearToSettings(contents) {
  if (contents.includes(INCLUDE_LINE)) return contents;
  const separator = contents.endsWith('\n') ? '' : '\n';
  return `${contents}${separator}\n${INCLUDE_LINE}\n${PROJECT_DIR_LINE}\n`;
}

/** The Wear versionCode for a phone versionCode: always above any phone build, so Play accepts both in one release. */
function wearVersionCodeFor(phoneVersionCode) {
  return WEAR_VERSION_CODE_OFFSET + phoneVersionCode;
}

/** Returns the Gradle properties with exactly one wearVersionCode entry. A `-PwearVersionCode` still wins at build time. */
function setWearVersionCode(properties, phoneVersionCode) {
  const others = properties.filter(
    (item) => !(item.type === 'property' && item.key === VERSION_CODE_PROPERTY),
  );
  return [
    ...others,
    {
      type: 'property',
      key: VERSION_CODE_PROPERTY,
      value: String(wearVersionCodeFor(phoneVersionCode)),
    },
  ];
}

function withWearModule(config) {
  const phoneVersionCode = config.android?.versionCode ?? 1;
  config = withSettingsGradle(config, (mod) => {
    mod.modResults.contents = addWearToSettings(mod.modResults.contents);
    return mod;
  });
  return withGradleProperties(config, (mod) => {
    mod.modResults = setWearVersionCode(mod.modResults, phoneVersionCode);
    return mod;
  });
}

module.exports = {
  default: withWearModule,
  addWearToSettings,
  wearVersionCodeFor,
  setWearVersionCode,
};
