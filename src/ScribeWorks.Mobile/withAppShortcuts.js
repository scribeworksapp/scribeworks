const fs = require('node:fs');
const path = require('node:path');
const { IOSConfig, withXcodeProject } = require('expo/config-plugins');

const FILE = 'ScribeWorksShortcuts.swift';

// Lives at the root, not in plugins/, because eslint.config.js lints only root *.js as CommonJS.
// Copies ScribeWorksShortcuts.swift into the app's own folder and adds it to the main app target only. It can't live
// in the LockCard pod (the pod can't see StartRecordingIntent) or in targets/lock-card/_shared (that compiles into the
// widget extension too).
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
    return cfg;
  });
};
