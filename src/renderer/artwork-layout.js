/* The image fills the page behind the UI; only the focal subject is constrained
   to the open space between controls. Coordinates refer to the source artwork. */
(function (root) {
  const fallback = {
    focus: [0.3, 0.15, 0.7, 0.65],
    home: { scale: 1, x: 0.5, y: 0.5 },
    detail: { scale: 1, x: 0.5, y: 0.5 }
  };

  function composeArtwork(width, height, gap, focus, placement) {
    const [left, top, right, bottom] = placement.focus ?? focus;
    const size = Math.min(
      Math.max(width, height) * placement.scale,
      gap.width / (right - left),
      gap.height / (bottom - top)
    );
    return {
      size,
      left: gap.x + (gap.width - (right - left) * size) * placement.x - left * size,
      top: gap.y + (gap.height - (bottom - top) * size) * placement.y - top * size
    };
  }

  function getHomeArtBounds(view) {
    // The panel width and bottom row are reserved even while their contents are hidden.
    const canvas = view.querySelector('.home-art').getBoundingClientRect();
    if (view.dataset.focusLayout === 'immersive') {
      return { x:canvas.width * .29, y:canvas.height * .055, width:canvas.width * .42, height:canvas.height * .55 };
    }
    const left = view.querySelector('.home-heading').getBoundingClientRect().right + 14;
    const right = view.querySelector('.today-panel').getBoundingClientRect().left - 14;
    const top = view.getBoundingClientRect().top + 4;
    const bottom = view.querySelector('.home-bottom').getBoundingClientRect().top - 14;
    return { x:left - canvas.left, y:top - canvas.top, width:Math.max(1,right-left), height:Math.max(1,bottom-top) };
  }

  function keepPreviousScene(element) {
    element.parentElement.querySelector('.previous-art')?.remove();
    if (!element.firstElementChild || document.hidden || !element.offsetWidth ||
        matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const previous = element.cloneNode(false);
    previous.classList.replace('home-art', 'previous-art');
    previous.append(...element.childNodes);
    element.after(previous);
    previous.animate([{opacity:1}, {opacity:0}], {duration:380, easing:'ease-in-out'})
      .finished.finally(() => previous.remove());
  }

  async function renderArtwork(element, operator) {
    if (!element.layoutArtwork) {
      const home = element.classList.contains('home-art');
      const view = element.closest('.view');
      const heading = view.querySelector(home ? '.home-heading' : '.detail-heading');
      const lowerPanel = view.querySelector(home ? '.home-bottom' : '.action-panel');
      const rightPanel = home ? view.querySelector('.today-panel') : null;
      const scroll = home ? null : view.querySelector('.detail-scroll');
      element.layoutArtwork = () => {
        const image = element.firstElementChild;
        if (!image) return;
        const canvas = element.getBoundingClientRect();
        if (!canvas.width || !canvas.height) return;
        let gap;
        if (home) {
          gap = getHomeArtBounds(view);
        } else {
          const left = heading.getBoundingClientRect().right + 14;
          const top = view.getBoundingClientRect().top + 4;
          gap = { x:left - canvas.left, y:top - canvas.top,
            width:Math.max(1,view.getBoundingClientRect().right - 26 - left),
            height:Math.max(1,lowerPanel.getBoundingClientRect().top + scroll.scrollTop - 14 - top) };
        }
        const composition = element.artworkComposition;
        const placement = composition[home ? 'home' : 'detail'];
        const frame = composeArtwork(canvas.width, canvas.height, gap, composition.focus, placement);
        // Fade busy scenery at the actual UI boundaries as the window resizes.
        if (composition.softEdges && !placement.fullScene) {
          element.style.setProperty('--art-left', `${gap.x}px`);
          element.style.setProperty('--art-right', `${gap.x + gap.width}px`);
          element.style.setProperty('--art-bottom', `${gap.y + gap.height}px`);
        }
        const bounds = { width: `${frame.size}px`, height: `${frame.size}px`, left: `${frame.left}px`, top: `${frame.top}px` };
        for (const layer of element.children) Object.assign(layer.style, bounds);
      };
      const observer = new ResizeObserver(element.layoutArtwork);
      for (const target of [element, heading, lowerPanel, rightPanel, scroll].filter(Boolean)) observer.observe(target);
    }
    const source = operator.artworkSrc;
    if (element.firstElementChild?.artworkSource === source) {
      // Returning to the displayed operator cancels any slower selection.
      element.pendingArtwork = null;
      element.layoutArtwork();
      return;
    }
    if (element.pendingArtwork?.artworkSource === source) return;

    const image = new Image();
    image.alt = '';
    image.artworkSource = source; // Keep the selection's URL even if it needs the placeholder.
    image.src = source;
    element.pendingArtwork = image;
    let missing = operator.artworkMissing;
    try {
      await image.decode();
    } catch {
      if (element.pendingArtwork !== image) return;
      missing = true;
      image.src = './assets/operator-placeholder.svg';
      try {
        await image.decode();
      } catch {
        if (element.pendingArtwork === image) element.pendingArtwork = null;
        return;
      }
    }
    if (element.pendingArtwork !== image) return;
    element.pendingArtwork = null;
    // Commit the decoded pixels and their placement before the next paint.
    element.artworkComposition = missing
      ? { ...fallback, focus: [0, 0, 1, 1] }
      : operator.artworkComposition || fallback;
    if (element.classList.contains('home-art')) {
      keepPreviousScene(element);
      element.style.setProperty('--ambient', `url("${image.src}")`);
      if (missing) {
        const notice = document.querySelector('#home-resource-notice');
        notice.textContent = operator.resourceNotice || '立绘暂时无法加载';
        notice.hidden = false;
      }
    }
    element.replaceChildren(image);
    const fullScene = element.classList.contains('home-art') && !!element.artworkComposition.home.fullScene;
    const sky = fullScene && operator.id === 'aphrissa';
    if (sky) {
      // Keep the original sky behind the feathered edge, aligned with the decoded image.
      const backdrop = document.createElement('div');
      backdrop.className = 'sky-backdrop';
      backdrop.style.backgroundImage = `url("${image.src}")`;
      element.append(backdrop);
    }
    element.classList.toggle('aphrissa-sky', sky);
    element.dataset.artwork = operator.id;
    element.classList.toggle('full-scene', fullScene);
    element.classList.toggle('soft-edges', !fullScene && !!element.artworkComposition.softEdges);
    element.classList.toggle('artwork-missing', missing);
    element.layoutArtwork();
  }
  if (typeof module !== 'undefined') module.exports = { composeArtwork };
  else root.ArtworkLayout = { renderArtwork };
})(typeof window === 'undefined' ? globalThis : window);
