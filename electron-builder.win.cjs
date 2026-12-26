const {build} = require('./package.json');

// Windows release metadata is separate from the existing Mac release process.
module.exports = {
  ...build,
  files: [
    ...build.files, '!src/macos/**/*', '!src/renderer/assets/LappyTemplate*.png',
    '!资源/UI/大图/**/*', '!资源/UI/详情/**/*', '!资源/UI/头像/头像-*.png'
  ],
  extraMetadata: {version: '0.1.37', description: 'Lappy'},
  directories: {output: 'dist/windows-0.1.37'},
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
