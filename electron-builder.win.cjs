const {build} = require('./package.json');

// Windows release metadata is separate from the existing Mac release process.
module.exports = {
  ...build,
  extraMetadata: {version: '0.1.33', description: 'Lappy'},
  directories: {output: 'dist/windows-0.1.33'},
  win: {
    ...build.win,
    artifactName: 'Lappy-${version}-Setup-${arch}.${ext}',
    executableName: 'Lappy'
  },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: 'Lappy',
    uninstallDisplayName: 'Lappy',
    installerIcon: '资源/App icon.ico',
    uninstallerIcon: '资源/App icon.ico',
    deleteAppDataOnUninstall: false
  }
};
