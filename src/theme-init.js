// Sets light or dark before the page is painted, so there is no flash.
// Uses the saved choice from the toolbar button; if none is saved, follows the system setting.
(function () {
  var saved = null;
  try { saved = localStorage.getItem('xiaoer-theme'); } catch (e) { /* storage unavailable */ }
  var theme = (saved === 'light' || saved === 'dark')
    ? saved
    : (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.setAttribute('data-theme', theme);
})();
