const petVideo = document.querySelector("#pet-video");
const petFocus = document.querySelector('#pet-focus');
const params = new URLSearchParams(window.location.search);

let operators = [];
let currentOperatorId = params.get("operator") || "lappland-decadenza";
let currentActionId = params.get("action") || "relax";
let isDragging = false;
let dragStartPoint = null;
let dragPetBodyBounds = null;
let dragMoved = false;
let mouseIgnored = false;
const hitCanvas = document.createElement("canvas");
const hitContext = hitCanvas.getContext("2d");
const dragThreshold = 4;

function findOperator(operatorId) {
  return operators.find((operator) => operator.id === operatorId) || operators[0];
}

function findAction(actionId) {
  const operator = findOperator(currentOperatorId);
  if (!operator) {
    return null;
  }

  return operator.actions.find((action) => action.id === actionId);
}

function playSelection(operatorId, actionId) {
  currentOperatorId = operatorId || currentOperatorId;
  const action = findAction(actionId) || findAction("relax");
  if (!action) {
    return;
  }

  currentActionId = action.id;
  petVideo.src = action.src;
  petVideo.loop = action.playback === "Loop";
  petVideo.play().catch(() => {});
}

function setMouseIgnored(ignored) {
  if (mouseIgnored === ignored) {
    return;
  }

  mouseIgnored = ignored;
  window.desktopPet.setPetMouseIgnored(ignored);
}

function isOpaquePetPixel(event) {
  const rect = petVideo.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;

  if (x < 0 || y < 0 || x > rect.width || y > rect.height) {
    return false;
  }
  if (!hitContext || !petVideo.videoWidth || !petVideo.videoHeight) {
    return true;
  }

  const videoRatio = petVideo.videoWidth / petVideo.videoHeight;
  const rectRatio = rect.width / rect.height;
  let drawnWidth = rect.width;
  let drawnHeight = rect.height;
  let drawnX = 0;
  let drawnY = 0;

  if (videoRatio > rectRatio) {
    drawnHeight = rect.width / videoRatio;
    drawnY = (rect.height - drawnHeight) / 2;
  } else {
    drawnWidth = rect.height * videoRatio;
    drawnX = (rect.width - drawnWidth) / 2;
  }

  const videoX = x - drawnX;
  const videoY = y - drawnY;
  if (videoX < 0 || videoY < 0 || videoX > drawnWidth || videoY > drawnHeight) {
    return false;
  }

  if (hitCanvas.width !== petVideo.videoWidth || hitCanvas.height !== petVideo.videoHeight) {
    hitCanvas.width = petVideo.videoWidth;
    hitCanvas.height = petVideo.videoHeight;
  }
  hitContext.clearRect(0, 0, hitCanvas.width, hitCanvas.height);

  try {
    hitContext.drawImage(petVideo, 0, 0, hitCanvas.width, hitCanvas.height);
    const pixelX = Math.min(hitCanvas.width - 1, Math.max(0, Math.floor((videoX / drawnWidth) * hitCanvas.width)));
    const pixelY = Math.min(hitCanvas.height - 1, Math.max(0, Math.floor((videoY / drawnHeight) * hitCanvas.height)));
    return hitContext.getImageData(pixelX, pixelY, 1, 1).data[3] > 24;
  } catch {
    return true;
  }
}

function getPetBodyBounds() {
  const rect = petVideo.getBoundingClientRect();
  if (!hitContext || !petVideo.videoWidth || !petVideo.videoHeight) {
    return {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height
    };
  }

  const videoRatio = petVideo.videoWidth / petVideo.videoHeight;
  const rectRatio = rect.width / rect.height;
  let drawnWidth = rect.width;
  let drawnHeight = rect.height;
  let drawnX = 0;
  let drawnY = 0;

  if (videoRatio > rectRatio) {
    drawnHeight = rect.width / videoRatio;
    drawnY = (rect.height - drawnHeight) / 2;
  } else {
    drawnWidth = rect.height * videoRatio;
    drawnX = (rect.width - drawnWidth) / 2;
  }

  if (hitCanvas.width !== petVideo.videoWidth || hitCanvas.height !== petVideo.videoHeight) {
    hitCanvas.width = petVideo.videoWidth;
    hitCanvas.height = petVideo.videoHeight;
  }
  hitContext.clearRect(0, 0, hitCanvas.width, hitCanvas.height);

  try {
    hitContext.drawImage(petVideo, 0, 0, hitCanvas.width, hitCanvas.height);
    const frame = hitContext.getImageData(0, 0, hitCanvas.width, hitCanvas.height).data;
    let minX = hitCanvas.width;
    let minY = hitCanvas.height;
    let maxX = 0;
    let maxY = 0;

    for (let y = 0; y < hitCanvas.height; y += 2) {
      for (let x = 0; x < hitCanvas.width; x += 2) {
        if (frame[((y * hitCanvas.width + x) * 4) + 3] > 24) {
          minX = Math.min(minX, x);
          minY = Math.min(minY, y);
          maxX = Math.max(maxX, x);
          maxY = Math.max(maxY, y);
        }
      }
    }

    if (minX > maxX || minY > maxY) {
      throw new Error("No opaque pixels in current pet frame.");
    }

    const scaleX = drawnWidth / hitCanvas.width;
    const scaleY = drawnHeight / hitCanvas.height;
    return {
      left: rect.left + drawnX + (minX * scaleX),
      top: rect.top + drawnY + (minY * scaleY),
      width: (maxX - minX + 1) * scaleX,
      height: (maxY - minY + 1) * scaleY
    };
  } catch {
    return {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height
    };
  }
}

function playInteractAction() {
  if (!findAction("interact")) {
    return;
  }

  window.desktopPet.setPetSelection({
    operatorId: currentOperatorId,
    actionId: "interact"
  });
}

petVideo.addEventListener("ended", () => {
  if (currentActionId !== "relax") {
    window.desktopPet.reportPetActionEnded({ operatorId: currentOperatorId, actionId: currentActionId });
  }
});

window.desktopPet.getOperators().then((data) => {
  operators = data.operators;
  playSelection(currentOperatorId, currentActionId);
  setMouseIgnored(true);
});

window.desktopPet.onPetSelection((selection) => {
  if (operators.length) {
    playSelection(selection.operatorId, selection.actionId);
  } else {
    currentOperatorId = selection.operatorId;
    currentActionId = selection.actionId;
  }
});

petVideo.addEventListener('loadeddata', () => layoutPetFocus());
window.addEventListener('resize', () => layoutPetFocus());

window.addEventListener("contextmenu", async (event) => {
  event.preventDefault();
  if (petFocus.contains(event.target)) return;
  const bounds = getPetBodyBounds();
  if (isDragging) window.desktopPet.endPetDrag(dragPetBodyBounds || bounds);
  isDragging = false;
  dragStartPoint = null;
  dragPetBodyBounds = null;
  dragMoved = false;
  setMouseIgnored(false);
  await window.desktopPet.showPetMenu(bounds);
});

window.addEventListener("mousedown", (event) => {
  if (event.button !== 0 || petFocus.contains(event.target)) {
    return;
  }
  isDragging = true;
  dragStartPoint = {
    x: event.screenX,
    y: event.screenY
  };
  dragPetBodyBounds = getPetVisibleBounds();
  dragMoved = false;
  window.desktopPet.hidePetMenu();
  window.desktopPet.startPetDrag({
    x: event.screenX,
    y: event.screenY
  });
});

window.addEventListener("mousemove", (event) => {
  if (!isDragging || event.buttons !== 1) {
    if (isDragging) {
      isDragging = false;
      window.desktopPet.endPetDrag(dragPetBodyBounds || getPetBodyBounds());
      dragStartPoint = null;
      dragPetBodyBounds = null;
      dragMoved = false;
    }
    setMouseIgnored(!petFocus.contains(event.target) && !isOpaquePetPixel(event));
    return;
  }

  if (dragStartPoint) {
    const distance = Math.hypot(event.screenX - dragStartPoint.x, event.screenY - dragStartPoint.y);
    dragMoved = dragMoved || distance > dragThreshold;
  }
  if (!dragMoved) {
    return;
  }

  window.desktopPet.dragPetTo({
    x: event.screenX,
    y: event.screenY
  }, dragPetBodyBounds || getPetBodyBounds());
});

window.addEventListener("mouseup", (event) => {
  if (event.button !== 0 || !isDragging) return;
  const shouldInteract = !dragMoved && isOpaquePetPixel(event);
  isDragging = false;
  window.desktopPet.endPetDrag(dragPetBodyBounds || getPetBodyBounds());
  dragStartPoint = null;
  dragPetBodyBounds = null;
  dragMoved = false;
  if (shouldInteract) {
    playInteractAction();
  }
});

window.addEventListener("mouseleave", () => {
  setMouseIgnored(true);
});
