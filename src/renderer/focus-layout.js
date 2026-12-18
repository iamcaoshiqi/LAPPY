// Presentation changes never mutate the running timer.
function nextFocusLayout(mode, event) {
  if (['start','restore','finish','end','collapse'].includes(event)) return 'compact';
  if (event === 'expand') return 'expanded';
  if (mode === 'expanded' && event === 'immerse') return 'immersive';
  if (mode === 'immersive' && (event === 'exit' || event === 'leave')) return 'expanded';
  return mode;
}
if (typeof module !== 'undefined') module.exports = { nextFocusLayout };
