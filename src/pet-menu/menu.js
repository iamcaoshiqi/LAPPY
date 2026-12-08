const petActions = document.querySelector("#pet-actions");
const openManager = document.querySelector("#open-manager");
const alwaysOnTopToggle = document.querySelector("#always-on-top-toggle");

let operators = [];
let currentOperatorId = "lappland-decadenza";
let currentActionId = "relax";

function findOperator(operatorId) {
  return operators.find((operator) => operator.id === operatorId) || operators[0];
}

function renderPetMenu() {
  const operator = findOperator(currentOperatorId);
  if (!operator) {
    return;
  }

  document.documentElement.style.setProperty("--theme-color", operator.theme);
  petActions.replaceChildren();
  [...operator.actions].sort((a,b)=>['relax','interact','sit','sleep'].indexOf(a.id)-['relax','interact','sit','sleep'].indexOf(b.id)).forEach((action) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "pet-action";
    button.classList.toggle("active", action.id === currentActionId);
    button.innerHTML = `
      <span class="pet-dot" aria-hidden="true"></span>
      <span class="pet-action-name">${action.id === "relax" ? "休闲" : action.name}</span>
      <span class="pet-action-label">${action.id === currentActionId ? "· 当前" : ""}</span>
    `;
    button.addEventListener("click", () => {
      currentActionId = action.id;
      renderPetMenu();
      window.desktopPet.setPetSelection({
        operatorId: currentOperatorId,
        actionId: action.id
      });
    });
    petActions.append(button);
  });
}

window.desktopPet.getOperators().then((data) => {
  operators = data.operators;
  currentOperatorId = data.selectedOperatorId;
  currentActionId = data.selectedActionId;
  alwaysOnTopToggle.checked = data.petAlwaysOnTop !== false;
  renderPetMenu();
  return appAppearanceReady;
}).then(() => window.desktopPet.petMenuReady());

window.desktopPet.onPetSelection((selection) => {
  currentOperatorId = selection.operatorId;
  currentActionId = selection.actionId;
  renderPetMenu();
});

openManager.addEventListener("click", () => {
  window.desktopPet.hidePetMenu();
  window.desktopPet.openManager();
});

alwaysOnTopToggle.addEventListener("change", () => {
  window.desktopPet.setPreferences({petAlwaysOnTop:alwaysOnTopToggle.checked}).catch(() => { alwaysOnTopToggle.checked = !alwaysOnTopToggle.checked; });
});

window.addEventListener("app-preferences", event => { alwaysOnTopToggle.checked = event.detail.petAlwaysOnTop; });
