/* global document, localStorage */
/* Seasonal release schedule (keep in sync with src/platform/season.ts), run before first paint (CSP allows same-origin scripts only).
   Midnight Frost: 1 Dec - 20 Jan. Sakura Bloom: 20 Mar - 30 Apr. Summer Neon: 1 Jul - 31 Aug. Halloween: 20 Oct - 3 Nov. A device can still hide decorations in Interface Studio. */
(function () {
  var root = document.documentElement, now = new Date(), m = now.getMonth() + 1, d = now.getDate(), event = null;
  try { event = localStorage.getItem('backspace.eventPreview'); } catch { /* storage blocked */ }
  if (['winter-lights', 'sakura-spring', 'summer-neon', 'halloween'].indexOf(event) < 0) {
    event = m === 12 || (m === 1 && d <= 20) ? 'winter-lights' : (m === 3 && d >= 20) || m === 4 ? 'sakura-spring'
      : m === 7 || m === 8 ? 'summer-neon' : (m === 10 && d >= 20) || (m === 11 && d <= 3) ? 'halloween' : null;
  }
  if (event) root.setAttribute('data-event', event); else root.removeAttribute('data-event');
})();
