// Suppress harmless Vite HMR WebSocket disconnects in hosted sandbox/iFrame proxy environments
window.addEventListener('error', function (event) {
  if (event && (
    (event.message && (event.message.includes('WebSocket') || event.message.includes('@vite/client'))) ||
    (event.error && String(event.error).includes('WebSocket'))
  )) {
    event.stopImmediatePropagation();
  }
}, true);

window.addEventListener('unhandledrejection', function (event) {
  if (event && (
    (event.reason && String(event.reason.message || event.reason).includes('WebSocket'))
  )) {
    event.stopImmediatePropagation();
  }
}, true);
