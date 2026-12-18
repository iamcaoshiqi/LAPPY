const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const snapshot = require('./data/operator-catalog.json');
const previewLayouts = require('./data/action-preview-layout.json');
const artworkLayouts = require('./data/artwork-layout.json');
const signatures = require('./data/signatures.json');

const actionPresets = [
  { id: 'relax', name: '待机', label: 'Relax', playback: 'Loop' },
  { id: 'sit', name: '坐下', label: 'Sit', playback: 'Loop' },
  { id: 'sleep', name: '睡觉', label: 'Sleep', playback: 'Loop' },
  { id: 'interact', name: '互动', label: 'Interact', playback: '1.00S' }
];

function buildOperatorCatalog(resourceRoot) {
  // Preserve existing capitalized directories on case-sensitive filesystems.
  const directories = fs.existsSync(resourceRoot) ? fs.readdirSync(resourceRoot, { withFileTypes: true })
    .filter(item => item.isDirectory()).map(item => item.name) : [];
  return snapshot.entries.map(({ id, name, englishName, skin, introduction, category }) => ({
    id, name, skin, introduction: introduction || '',
    subtitle: englishName || '',
    avatarTitle: name,
    avatarSubtitle: skin === 'default' ? '' : skin,
    category: category || '未分类',
    resourceId: id,
    artworkComposition: artworkLayouts[id],
    source: 'Resources from PRTS.WIKI',
    theme: '#444444',
    themeSoft: 'rgba(68, 68, 68, 0.14)',
    assetDir: path.join(resourceRoot, directories.find(dir => dir === id)
      || directories.find(dir => dir.toLowerCase() === id) || id),
    portraitFile: path.join('UI', '头像', `${id}.png`),
    largeFile: path.join('UI', '立绘', `${id}.png`),
    bannerFile: path.join('UI', '立绘', `${id}.png`),
    actions: actionPresets.map(action => ({
      ...action, file: `${name}-${skin === 'default' ? '默认' : skin}-基建-${action.label}-x1.webm`
    }))
  }));
}
function createOperatorCatalog(appRoot, resourceRoot = path.join(appRoot, '资源')) {
  const url = (...parts) => pathToFileURL(path.join(...parts)).toString();
  const available = file => fs.existsSync(file) && fs.statSync(file).isFile() && fs.statSync(file).size > 0;
  const placeholder = url(appRoot, 'src', 'renderer', 'assets', 'operator-placeholder.svg');
  const image = file => available(file) ? url(file) : placeholder;
  return buildOperatorCatalog(resourceRoot).map(entry => {
    const actions = entry.actions.map(action => ({
      ...action,
      src: url(entry.assetDir, action.file),
      previewLayout: previewLayouts[entry.id]?.[action.id],
      previewSrc: image(path.join(resourceRoot, 'UI', '动作', entry.id, `${action.id}.png`))
    }));
    const mappedCount = entry.actions.filter(action => available(path.join(entry.assetDir, action.file))).length;
    const portrait = image(path.join(resourceRoot, entry.portraitFile));
    const illustration = image(path.join(resourceRoot, entry.largeFile));
    const signatureId = entry.id.split('_skin_')[0];
    const signature = signatures[signatureId];
    const signatureFile = path.join(appRoot, 'src', 'renderer', 'assets', 'signatures', `${signatureId}.png`);
    return {
      ...entry,
      signature: signature && available(signatureFile) ? { ...signature, src: url(signatureFile) } : null,
      resourceOperatorId: entry.id,
      artworkMissing: illustration === placeholder,
      resourceNotice: mappedCount === actions.length ? '' : mappedCount ? '部分动作资源缺失' : '动作资源缺失',
      portraitSrc: portrait,
      largeSrc: illustration,
      bannerSrc: illustration,
      artworkSrc: illustration,
      actions
    };
  });
}
module.exports = { buildOperatorCatalog, createOperatorCatalog };
