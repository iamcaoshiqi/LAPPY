function managerWindowBounds(workArea) {
  const width = Math.min(1020, workArea.width);
  const height = Math.min(740, workArea.height);
  return {
    width, height, minWidth: width, minHeight: height,
    x: workArea.x + Math.floor((workArea.width - width) / 2),
    y: workArea.y + Math.floor((workArea.height - height) / 2)
  };
}

function managerContentZoom(width, height) {
  // Native Windows borders consume part of the outer window dimensions.
  // Keep the existing layout usable on small screens and at high OS scaling.
  return Math.min(1, width / 1020, height / 700);
}

function fitManagerBounds(bounds, workArea) {
  const minWidth = Math.min(1020, workArea.width);
  const minHeight = Math.min(740, workArea.height);
  const width = Math.min(Math.max(bounds.width, minWidth), workArea.width);
  const height = Math.min(Math.max(bounds.height, minHeight), workArea.height);
  return {
    x: Math.max(workArea.x, Math.min(bounds.x, workArea.x + workArea.width - width)),
    y: Math.max(workArea.y, Math.min(bounds.y, workArea.y + workArea.height - height)),
    width, height, minWidth, minHeight
  };
}

// Match the 16 DIP radius in pet-menu/menu.css. The system clips only the
// corners, so the card can use an opaque window instead of a layered surface.
function roundedPetMenuShape(width, height) {
  const radius = 16;
  const rects = [{x: 0, y: radius, width, height: height - 2 * radius}];
  for (let y = 0; y < radius; y++) {
    const dy = radius - y - 0.5;
    const inset = Math.round(radius - Math.sqrt(radius * radius - dy * dy));
    const row = {x: inset, y, width: width - 2 * inset, height: 1};
    rects.push(row, {...row, y: height - 1 - y});
  }
  return rects;
}

module.exports = { managerWindowBounds, managerContentZoom, fitManagerBounds, roundedPetMenuShape };
