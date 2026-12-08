const bubble = document.querySelector('#reminder-bubble');
let requestId;
let lastSize = '';
function reportSize() {
  if (!requestId) return;
  const height = Math.ceil(bubble.scrollHeight + 2);
  const sizeKey = `${requestId}:${innerWidth}:${height}`;
  if (lastSize === sizeKey) return;
  lastSize = sizeKey;
  window.desktopPet.resizeReminderBubble({requestId,height}).catch(() => {});
}
window.desktopPet.onReminder(reminder => {
  requestId = reminder.requestId;
  document.querySelector('#bubble-content').textContent = reminder.content || '';
  const note = document.querySelector('#bubble-note');
  note.textContent = reminder.note || '';
  note.hidden = !reminder.note;
  document.querySelector('#bubble-date').textContent = reminder.date?.replaceAll('-','/') || '';
  document.querySelector('#bubble-clock').textContent = reminder.time || '';
  // The first size unlocks showInactive(), including while the renderer is hidden.
  reportSize();
});
new ResizeObserver(reportSize).observe(bubble);
document.querySelector('#bubble-open').onclick = () => {
  window.desktopPet.openReminders();
  window.desktopPet.closeReminderBubble();
};
document.querySelector('#bubble-close').onclick = () => window.desktopPet.closeReminderBubble();
