// Every Electron surface follows the main process's saved theme and native appearance.
function applyAppAppearance(preferences) {
  document.documentElement.dataset.appearance = preferences.resolvedAppearance;
  window.dispatchEvent(new CustomEvent('app-preferences', {detail:preferences}));
}
window.desktopPet.onPreferences(applyAppAppearance);
const appAppearanceReady = window.desktopPet.getPreferences().then(applyAppAppearance).catch(() => {
  document.documentElement.dataset.appearance = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
});
