const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {fileURLToPath} = require('node:url');
const assert = require('node:assert/strict');
const asar = require('@electron/asar');
const resedit = require('resedit');
const {createOperatorCatalog} = require('../src/operator-catalog');

const config = require('../electron-builder.win.cjs');
const expectedVersion = config.extraMetadata.version;
const root = path.resolve(__dirname, '..');
const output = path.resolve(root, process.argv[2] || config.directories.output);
const resources = path.join(output, 'win-unpacked', 'resources');
const archive = path.join(resources, 'app.asar');
const unpacked = path.join(resources, 'app.asar.unpacked');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const metadata = JSON.parse(asar.extractFile(archive, 'package.json'));
assert.equal(metadata.name, 'desktop-lappland', 'preserve existing userData identity');
assert.equal(metadata.version, expectedVersion);

const macOnly = /^src\/(?:macos\/|renderer\/assets\/LappyTemplate.*\.png$)/;
for (const file of asar.listPackage(archive)) {
  const name = file.replaceAll('\\', '/').replace(/^\//, '');
  assert.ok(!macOnly.test(name), name);
  if (/^src\/.*\.(js|html)$/.test(name)) {
    assert.doesNotMatch(asar.extractFile(archive, name).toString(), /menuBarOnly|settings-menu-bar-only|隐藏 Dock 图标|setActivationPolicy/, name);
  }
}

let sourceFiles = 0;
function checkSources(directory) {
  for (const entry of fs.readdirSync(path.join(root, directory), {withFileTypes:true})) {
    const relative = path.join(directory, entry.name);
    if (entry.name === ".DS_Store") continue;
    if (macOnly.test(relative.replaceAll(path.sep, '/'))) continue;
    if (entry.isDirectory()) checkSources(relative);
    else {
      assert.equal(hash(asar.extractFile(archive, relative.replaceAll(path.sep, '/'))), hash(fs.readFileSync(path.join(root, relative))), relative);
      sourceFiles++;
    }
  }
}
checkSources('src');

const catalog = createOperatorCatalog(root);
const bundledCatalog = createOperatorCatalog(root, path.join(unpacked, '资源'));
assert.equal(catalog.length, require('../src/data/operator-catalog.json').entries.length);
assert.equal(bundledCatalog.length, catalog.length);
assert.ok(bundledCatalog.every(entry => !entry.resourceNotice && !entry.artworkMissing));
const assets = new Set();
for (const operator of catalog) {
  assert.equal(operator.actions.length, 4);
  for (const url of [operator.portraitSrc, operator.artworkSrc, ...operator.actions.flatMap(action => [action.src, action.previewSrc])]) {
    const source = fileURLToPath(url);
    const relative = path.relative(root, source);
    assert.ok(relative.startsWith('资源' + path.sep), `unexpected fallback asset: ${relative}`);
    assert.equal(hash(fs.readFileSync(path.join(unpacked, relative))), hash(fs.readFileSync(source)), relative);
    assets.add(relative);
  }
}
const iconBytes = fs.readFileSync(path.join(root, '资源', 'App icon.ico'));
assert.equal(hash(fs.readFileSync(path.join(unpacked, '资源', 'App icon.ico'))), hash(iconBytes));
const icon = resedit.Data.IconFile.from(iconBytes);
const sourceIcons = icon.icons.map(entry => hash(Buffer.from(entry.data.bin)));

function inspectExecutable(file, app) {
  const bytes = fs.readFileSync(file);
  const peOffset = bytes.readUInt32LE(0x3c);
  if (app) assert.equal(bytes.readUInt16LE(peOffset + 4), 0x8664, 'app must be Windows x64');
  const executable = resedit.NtExecutable.from(bytes, {ignoreCert:true});
  const resource = resedit.NtExecutableResource.from(executable);
  const version = resedit.Resource.VersionInfo.fromEntries(resource.entries)[0];
  const strings = version.getStringValues(version.getAllLanguagesForStringValues()[0]);
  assert.equal(strings.ProductName, 'Lappy');
  assert.equal(strings.FileDescription, 'Lappy');
  assert.equal(strings.FileVersion, expectedVersion);
  const groups = resedit.Resource.IconGroupEntry.fromEntries(resource.entries);
  assert.ok(groups.some(group => {
    const icons = group.getIconItemsFromEntries(resource.entries).map(entry => hash(Buffer.from(entry.bin)));
    return icons.length === sourceIcons.length && sourceIcons.every(item => icons.includes(item));
  }), `${file}: embedded icon differs from current Mac-derived icon`);
  const optionalHeader = peOffset + 24;
  const directories = optionalHeader + (bytes.readUInt16LE(optionalHeader) === 0x20b ? 112 : 96);
  return {
    file:path.basename(file), bytes:bytes.length, sha256:hash(bytes),
    productName:strings.ProductName, fileVersion:strings.FileVersion,
    certificateTablePresent:bytes.readUInt32LE(directories + 36) > 0,
    iconSizes:icon.icons.map(entry => entry.width || entry.data.width)
  };
}

const application = inspectExecutable(path.join(output, 'win-unpacked', 'Lappy.exe'), true);
const installer = inspectExecutable(path.join(output, `Lappy-${expectedVersion}-Setup-x64.exe`), false);
const report = {
  application, installer, sourceFiles, operators:catalog.length, videos:catalog.length * 4,
  images:assets.size - catalog.length * 4, verifiedAssets:assets.size,
  windowsRuntimeVerified:false,
  note:'Static package verification only. Certificate-table presence is not signature validation. Win10/Win11 installation and runtime acceptance remain required.'
};
fs.writeFileSync(path.join(output, 'package-check.json'), JSON.stringify(report,null,2) + '\n');
fs.writeFileSync(path.join(output, installer.file + '.sha256'), `${installer.sha256}  ${installer.file}\n`);
console.log(JSON.stringify(report,null,2));
