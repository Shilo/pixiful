declare const __PIXIFUL_VERSION__: string;

export const appVersion = __PIXIFUL_VERSION__;

export async function startOfflineApp(): Promise<void> {
  if (!import.meta.env.PROD || !window.isSecureContext || !navigator.serviceWorker) return;
  const base = new URL(import.meta.env.BASE_URL, document.baseURI);
  const serviceWorker = navigator.serviceWorker;
  const notice = document.querySelector<HTMLElement>("#update-notice");
  let dismissed: ServiceWorker | null = null;

  try {
    const register = () => serviceWorker.register(new URL("sw.js", base), { updateViaCache: "none" });
    let registration = await register().catch(() => undefined);
    const showUpdate = () => {
      if (notice) notice.hidden = !registration?.waiting || registration.waiting === dismissed;
    };
    const watch = () => registration?.installing?.addEventListener("statechange", showUpdate);
    const observe = () => {
      registration?.addEventListener("updatefound", watch);
      watch();
      showUpdate();
    };
    notice?.querySelector("button")?.addEventListener("click", () => {
      dismissed = registration?.waiting ?? null;
      showUpdate();
    });
    observe();

    let checking = false;
    const check = async () => {
      if (checking || document.visibilityState !== "visible" || !navigator.onLine) return;
      checking = true;
      try {
        if (registration) await registration.update();
        else {
          registration = await register();
          observe();
        }
      } catch {
        // Existing edits and the previous offline build remain available.
      } finally {
        checking = false;
        showUpdate();
      }
    };
    document.addEventListener("visibilitychange", () => void check());
    window.addEventListener("online", () => void check());
    window.setInterval(() => void check(), 60 * 60 * 1000);
    serviceWorker.addEventListener("controllerchange", showUpdate);
  } catch {
    // Optional offline support must not interrupt the editor.
  }
}
