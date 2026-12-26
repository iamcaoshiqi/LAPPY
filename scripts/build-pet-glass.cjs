const { execFileSync } = require('node:child_process');
const { mkdirSync } = require('node:fs');
const path = require('node:path');

// Node-API keeps the bridge independent of the Electron/Node module ABI.
function buildPetGlass(directory) {
  const headers = path.resolve(path.dirname(process.execPath), '../include/node');
  mkdirSync(directory, { recursive: true });
  execFileSync('xcrun', [
    'clang', '-arch', 'arm64', '-arch', 'x86_64', '-mmacosx-version-min=26.0',
    '-framework', 'AppKit', '-fobjc-arc', '-bundle', '-undefined', 'dynamic_lookup',
    '-I', headers, path.resolve(__dirname, '../native/pet-glass.m'),
    '-o', path.join(directory, 'pet-glass.node')
  ], { stdio: 'inherit' });
}

if (require.main === module && process.platform === 'darwin' && parseInt(require('node:os').release()) >= 25) {
  try {
    buildPetGlass(path.resolve(__dirname, '../output/native'));
  } catch {
    console.warn('Native pet glass unavailable. Using the translucent CSS fallback.');
  }
}
module.exports = buildPetGlass;
