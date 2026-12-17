/*
 * Runs synchronously in <head>, before the first paint.
 * The app stores the last resolved theme in localStorage, so a light-theme
 * (or auto-on-light-OS) user never sees the dark default flash on open.
 */
;(function () {
  try {
    var theme = localStorage.getItem('lancer:theme')
    if (theme === 'dark' || theme === 'light') {
      document.documentElement.dataset.theme = theme
    }
  } catch (e) {
    /* localStorage can be unavailable; the app applies the theme after boot. */
  }
})()
