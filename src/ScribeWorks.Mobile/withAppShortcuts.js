const fs = require('node:fs');
const path = require('node:path');
const { IOSConfig, withXcodeProject } = require('expo/config-plugins');

const FILE = 'ScribeWorksShortcuts.swift';

// Lives at the root, not in plugins/, because eslint.config.js lints only root *.js as CommonJS.
// Copies ScribeWorksShortcuts.swift into the app's own folder and adds it to the main app target only. It can't live
// in the LockCard pod (the pod can't see StartRecordingIntent) or in targets/lock-card/_shared (that compiles into the
// widget extension too).
//
// It also sets the SCRIBEWORKS_APP compile condition on the main app target's build configurations, never on the
// widget extension. LockStartIntents.swift uses it to keep ForegroundContinuableIntent (unavailable in app
// extensions) out of the extension's copy of the intents.
const CONDITION = 'SCRIBEWORKS_APP';

function addAppCompilationCondition(project, projectName) {
  const [, target] = IOSConfig.Target.findNativeTargetByName(project, projectName);
  const configurations = project.pbxXCBuildConfigurationSection();
  const list = project.pbxXCConfigurationList()[target.buildConfigurationList];
  for (const { value } of list.buildConfigurations) {
    const settings = configurations[value].buildSettings;
    const current = String(settings.SWIFT_ACTIVE_COMPILATION_CONDITIONS ?? '$(inherited)').replace(
      /^"(.*)"$/,
      '$1',
    );
    if (current.split(/\s+/).includes(CONDITION)) continue;
    settings.SWIFT_ACTIVE_COMPILATION_CONDITIONS = `"${current} ${CONDITION}"`;
  }
}

module.exports = function withAppShortcuts(config) {
  return withXcodeProject(config, (cfg) => {
    const { projectName, platformProjectRoot } = cfg.modRequest;
    const destination = path.join(platformProjectRoot, projectName, FILE);
    fs.copyFileSync(path.join(__dirname, 'plugins', FILE), destination);
    IOSConfig.XcodeUtils.addBuildSourceFileToGroup({
      filepath: `${projectName}/${FILE}`,
      groupName: projectName,
      project: cfg.modResults,
    });
    addAppCompilationCondition(cfg.modResults, projectName);
    return cfg;
  });
};
module.exports.addAppCompilationCondition = addAppCompilationCondition;
