declare const __PIXIFUL_VERSION__: string;

export const appVersion = __PIXIFUL_VERSION__;

/** A backup either succeeded and was read back intact, or names why the update must wait. */
export type Backup = { ok: true } | { ok: false; reason: string };

/** What the update needs from the app so a reload can never lose the drawing. */
export interface UpdateHooks {
  /**
   * Stops editing, writes the drawing to local recovery and reads it back to confirm it.
   * Editing stays stopped after success, so nothing can change before the reload.
   */
  backup(): Promise<Backup>;
  /** Lets the user edit again when the update stops before reloading. */
  unlock(): void;
  /** Lets the coming reload skip the unsaved-work prompt. */
  release(): void;
}

const READY = "Reloading keeps your drawing but clears undo history.";

export async function startOfflineApp(hooks: UpdateHooks): Promise<void> {
  if (!import.meta.env.PROD || !window.isSecureContext || !navigator.serviceWorker) return;
  const base = new URL(import.meta.env.BASE_URL, document.baseURI);
  const serviceWorker = navigator.serviceWorker;
  const notice = document.querySelector<HTMLElement>("#update-notice");
  const detail = notice?.querySelector<HTMLElement>("[data-detail]");
  const updateButton = notice?.querySelector<HTMLButtonElement>("[data-action=update]");
  let dismissed: ServiceWorker | null = null;
  let updating = false;

  const say = (text: string) => {
    if (detail) detail.textContent = text;
  };

  try {
    const register = () => serviceWorker.register(new URL("sw.js", base), { updateViaCache: "none" });
    let registration = await register().catch(() => undefined);
    /** The new version is active: this tab must reload, after a confirmed backup. */
    let activated = false;
    const showUpdate = () => {
      const waiting = registration?.waiting;
      const hidden = !updating && !activated && (!waiting || waiting === dismissed);
      if (notice && notice.hidden !== hidden) {
        notice.hidden = hidden;
        if (!hidden) say(READY);
      }
    };
    const watch = () => registration?.installing?.addEventListener("statechange", showUpdate);
    const observe = () => {
      registration?.addEventListener("updatefound", watch);
      watch();
      showUpdate();
    };
    let stalled = 0;
    const settle = (text: string) => {
      clearTimeout(stalled);
      updating = false;
      hooks.unlock();
      if (updateButton) updateButton.disabled = false;
      say(text);
    };
    /** Reloads only after a second backup, taken now, was confirmed. Otherwise the tab stays as it is. */
    const reload = async () => {
      clearTimeout(stalled);
      updating = true;
      if (updateButton) updateButton.disabled = true;
      say("Backing up your drawing…");
      const backup = await hooks.backup();
      if (!backup.ok) return settle(`Pixiful updated, but this tab did not reload. ${backup.reason}`);
      hooks.release();
      location.reload();
    };

    // The new worker answers only when this is the last Pixiful tab: activating it under another
    // tab would remove the files that tab still loads, and its unsaved work has no recovery slot.
    serviceWorker.addEventListener("message", (event) => {
      const data = event.data as { type?: string; tabs?: number } | null;
      if (data?.type === "update-blocked" && updating && !activated) {
        const others = (data.tabs ?? 2) - 1;
        settle(`Close your other Pixiful ${others === 1 ? "tab or window" : "tabs and windows"}, then update.`);
      }
    });
    updateButton?.addEventListener("click", async () => {
      if (updating) return;
      if (activated) return void reload();
      const waiting = registration?.waiting;
      if (!waiting) return;
      updating = true;
      updateButton.disabled = true;
      say("Backing up your drawing…");
      const backup = await hooks.backup();
      if (!backup.ok) return settle(backup.reason);
      say("Updating…");
      waiting.addEventListener("statechange", () => {
        if (waiting.state === "activated") {
          activated = true;
          void reload();
        } else if (waiting.state === "redundant" && !activated) {
          settle("The update failed. Try again later.");
        }
      });
      // A worker that never answers must not leave the editor locked.
      stalled = window.setTimeout(() => {
        if (!activated) settle("The update did not start. Try again.");
      }, 15_000);
      waiting.postMessage({ type: "update-now" });
    });
    notice?.querySelector("[data-action=later]")?.addEventListener("click", () => {
      if (updating || activated) return;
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
