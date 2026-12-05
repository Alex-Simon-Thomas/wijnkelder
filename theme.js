// Sets the theme chosen in Instellingen before the page draws, so it never flashes in another one.
// On every page; app.js then applies it in full (see device.js).
try {
  const theme = localStorage.getItem("wijnkelder.theme");
  if (theme) document.documentElement.dataset.theme = theme;
} catch {
  // no storage: the page follows the phone
}
