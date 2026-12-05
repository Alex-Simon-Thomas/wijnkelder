// Registers the service worker so the app opens with no signal.
// updateViaCache "none": the update check skips the HTTP cache for sw.js and files.js.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(
    () => navigator.serviceWorker.ready.then(() => {
      document.getElementById("offline-state").textContent = "Klaar om offline te gebruiken.";
    }),
    (err) => console.error("Service worker kon niet registreren", err),
  );
}
