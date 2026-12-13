/**
 * Offline support and updates for the standalone app.
 *
 * A new build downloads in the background, is verified, and takes over the worker at once (see
 * pwa-worker.js). A page already open keeps running its own build, whose files the worker keeps, until
 * it reloads. This page reloads into the new build only when doing so loses nothing:
 * 1. before the editor starts, when a downloaded build is still waiting (nothing is open yet);
 * 2. by itself, while the app is untouched since launch (no input, no document opened) and the tab is
 *    hidden or was opened moments ago;
 * 3. when the person chooses Update now in the notice ("Version 0.0.84 ready").
 * Cases 2 and 3 first lock the editor, back the drawing up to local recovery and read it back, then
 * back it up again just before reloading. Any failure unlocks the editor and the notice says why.
 */
import { Toast } from "../src/ui/toast.js";
import { i18n, t } from "./i18n.js";
export { pixifulVersion as appVersion } from "../src/version.js";

/** A backup either succeeded and was read back intact, or names why the update must wait. */
export type Backup = { ok: true } | { ok: false; reason: string };

/** What the update needs from the app so a reload can never lose the drawing. */
export interface UpdateHooks {
  /**
   * Stops editing, writes the drawing to local recovery and reads it back to confirm it.
   * Editing stays stopped after success, so nothing can change before the reload.
   */
  backup(): Promise<Backup>;
  /** Final synchronous handoff, after confirming the backup and before starting navigation. */
  readyToReload?(): Backup;
  /** Lets the user edit again when the update stops before reloading. */
  unlock(): void;
  /** Lets the coming reload skip the unsaved-work prompt. */
  release(): void;
  /** True while nothing would be lost by reloading: no input and no document change since launch. */
  untouched(): boolean;
}

/** How long after launch an untouched, visible app may still reload into an update by itself. */
export const QUIET_UPDATE_MS = 10_000;
const LEGACY_RELOAD_MARK = "pixiful:update-reload";
const RELOAD_MARK = "pixiful:update-reload-v2";

/** A legacy updater leaves this marker, but it cannot identify the drawing that was backed up. */
export function recentUpdateReload(): boolean {
  try {
    const started = Number(sessionStorage.getItem(LEGACY_RELOAD_MARK));
    const current = Number(sessionStorage.getItem(RELOAD_MARK));
    const age = Date.now() - started;
    return started > current && age >= 0 && age < 60_000;
  } catch {
    return false;
  }
}

// A same-origin iframe can be controlled by the host's worker. Only a top-level Pixiful page owns this updater.
const enabled = () => window.top === window && import.meta.env.PROD && window.isSecureContext && !!navigator.serviceWorker;
const base = () => new URL(import.meta.env.BASE_URL, document.baseURI);

function within<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  return Promise.race([promise, new Promise<undefined>((resolve) => setTimeout(resolve, ms))]);
}

/**
 * True when a `controllerchange` means a newer build took over this page. A page opened while the
 * first install was activating is claimed by that same worker, and WebKit (Linux, CI) can set
 * `controller` a task before it dispatches `controllerchange`, so a page that read the controller in
 * between saw itself as controlled at launch and took the late event for an update.
 */
export function newerBuildTookOver(atLaunch: ServiceWorker | null, now: ServiceWorker | null): boolean {
  return !!atLaunch && !!now && now !== atLaunch;
}

/**
 * The worker waiting to replace the active one: an update. A first install also passes through
 * "waiting" (no active worker yet). Activation sets `active` to the waiting worker a task before it
 * clears `waiting`, so in between the same worker is both: that is the first install too, not an
 * update (the same split as the late controllerchange, see newerBuildTookOver).
 */
export function waitingUpdate(registration: Pick<ServiceWorkerRegistration, "active" | "waiting"> | undefined): ServiceWorker | null {
  const waiting = registration?.waiting ?? null;
  return registration?.active && waiting !== registration.active ? waiting : null;
}

/** A second update reload within a minute means the last one did not take: never loop. */
function markReload(): boolean {
  try {
    const last = Math.max(Number(sessionStorage.getItem(RELOAD_MARK)), Number(sessionStorage.getItem(LEGACY_RELOAD_MARK)));
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem(RELOAD_MARK, String(Date.now()));
    return true;
  } catch {
    return false;
  }
}

/** Asks a downloaded build to take over and resolves true once it is the active one. */
function activate(worker: ServiceWorker, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const done = (ok: boolean) => {
      clearTimeout(timer);
      worker.removeEventListener("statechange", changed);
      resolve(ok);
    };
    const changed = () => {
      if (worker.state === "activated") done(true);
      else if (worker.state === "redundant") done(false);
    };
    const timer = setTimeout(() => done(false), ms);
    worker.addEventListener("statechange", changed);
    try {
      worker.postMessage({ type: "update-now" });
    } catch {
      done(false);
    }
    changed();
  });
}

/** The version a worker serves, or undefined for a worker from before workers reported it. */
async function versionOf(worker: ServiceWorker | null | undefined): Promise<string | undefined> {
  if (!worker) return undefined;
  const channel = new MessageChannel();
  const reply = new Promise<string | undefined>((resolve) => {
    channel.port1.onmessage = (event) => resolve(typeof event.data?.version === "string" ? event.data.version : undefined);
  });
  try {
    worker.postMessage({ type: "version" }, [channel.port2]);
  } catch {
    return undefined;
  }
  return within(reply, 1000);
}

/**
 * Applies a build that finished downloading during an earlier visit, before the editor starts.
 * Nothing is open yet, so nothing can be lost. Resolves true when the page is reloading (the caller
 * stops starting). Never delays startup by more than a moment.
 */
export async function applyUpdateBeforeStart(canReload = () => true): Promise<boolean> {
  if (!enabled() || !canReload()) return false;
  try {
    const registration = await within(navigator.serviceWorker.getRegistration(base().href), 1000);
    const waiting = waitingUpdate(registration);
    if (!waiting || !canReload() || !markReload()) return false;
    if (!(await activate(waiting, 3000))) return false;
    if (!canReload()) return false;
    location.reload();
    return true;
  } catch {
    return false;
  }
}

export async function startOfflineApp(hooks: UpdateHooks): Promise<void> {
  if (!enabled()) return;
  const serviceWorker = navigator.serviceWorker;
  const notice = document.querySelector<HTMLDivElement>("#update-notice");
  const toast = notice && new Toast(notice);
  // Two lines: the title, then what is happening (empty until there is something to say).
  const title = notice && Object.assign(document.createElement("strong"), { textContent: t("update.ready") });
  const detail = notice && document.createElement("span");
  title?.setAttribute("data-title", "");
  detail?.setAttribute("data-detail", "");
  let updateButton: HTMLButtonElement | undefined;
  const launchedAt = performance.now();
  /** The worker this page started under (see newerBuildTookOver). */
  const launchController = serviceWorker.controller;
  /** A newer build took over the worker after this page started: this page runs an older one. */
  let stale = false;
  let registration: ServiceWorkerRegistration | undefined;
  /** What Close dismissed: a waiting worker, or the controller this page is stale against. */
  let dismissed: ServiceWorker | null = null;
  let updating = false;
  let reloading = false;
  let shown: ServiceWorker | null = null;
  /** The version the notice names, once the waiting build has said it. */
  let readyVersion = "";

  /** The second line: progress, or (`error`) why the update stopped. */
  const say = (text: string, error = false) => {
    if (!detail) return;
    detail.textContent = text;
    detail.toggleAttribute("data-error", error);
  };
  const waiting = () => waitingUpdate(registration);
  /** The worker serving the update this page has not loaded yet. */
  const pending = () => waiting() ?? (stale ? serviceWorker.controller : null);
  const quiet = () => hooks.untouched() && (document.visibilityState === "hidden" || performance.now() - launchedAt < QUIET_UPDATE_MS);

  const show = (worker: ServiceWorker) => {
    if (!notice) return;
    if (shown !== worker) {
      shown = worker;
      if (title) title.textContent = t("update.ready");
      readyVersion = "";
      say("");
      void versionOf(worker).then((version) => {
        if (!version || shown !== worker || !title) return;
        readyVersion = version;
        title.textContent = t("update.versionReady", { version });
      });
    }
    toast?.show();
  };
  const refresh = () => {
    if (updating || reloading) return;
    const worker = pending();
    if (!worker) {
      toast?.hide();
      return;
    }
    if (quiet()) return void apply(true);
    if (worker === dismissed) {
      toast?.hide();
    } else show(worker);
  };

  let stalled = 0;
  /** The update stopped before reloading: editing resumes and the notice says why. */
  const settle = (text: string) => {
    clearTimeout(stalled);
    updating = false;
    hooks.unlock();
    if (updateButton) updateButton.disabled = false;
    const worker = pending();
    if (worker) show(worker);
    say(text, true);
  };

  /** Backs up, activates a waiting build, backs up again, and reloads only if both backups were confirmed. */
  const apply = async (automatic: boolean) => {
    if (updating || reloading) return;
    if (automatic && !markReload()) return; // the last update reload did not take: ask instead
    updating = true;
    if (updateButton) updateButton.disabled = true;
    say(t("update.backingUp"));
    const first = await hooks.backup();
    if (!first.ok) return settle(first.reason);
    const worker = waiting();
    if (worker) {
      say(t("update.updating"));
      // A worker that never answers must not leave the editor locked.
      const started = await new Promise<boolean>((resolve) => {
        stalled = window.setTimeout(() => resolve(false), 15_000);
        void activate(worker, 15_000).then(resolve);
      });
      clearTimeout(stalled);
      if (!started) return settle(t("update.notStarted"));
    }
    say(t("update.backingUp"));
    const second = await hooks.backup();
    if (!second.ok) return settle(t("update.notReloaded", { reason: second.reason }));
    const handoff = hooks.readyToReload?.();
    if (handoff && !handoff.ok) return settle(t("update.notReloaded", { reason: handoff.reason }));
    if (!automatic) markReload();
    reloading = true;
    hooks.release();
    location.reload();
  };

  // The shared toast layout: the message, Update now (the primary action) on the left, Close at the top right.
  const parts = toast?.render({
    message: [title!, detail!],
    actions: [{ label: t("update.now"), name: "update", primary: true, run: () => void apply(false) }],
    // Close dismisses this update until a newer one arrives.
    close: { label: t("update.dismiss"), run: () => {
      if (updating || reloading) return;
      dismissed = pending();
      refresh();
    } },
  });
  // Announced as it changes; focusable so a short window can scroll a long detail.
  parts?.message.setAttribute("role", "status");
  parts?.message.setAttribute("tabindex", "0");
  updateButton = parts?.actions[0] as HTMLButtonElement | undefined;

  // The notice's own words, in the app's language now and after a change of it.
  const relabel = () => {
    if (updateButton) updateButton.textContent = t("update.now");
    parts?.close?.setAttribute("aria-label", t("update.dismiss"));
    if (title) title.textContent = readyVersion ? t("update.versionReady", { version: readyVersion }) : t("update.ready");
  };
  relabel();
  i18n.subscribe(relabel);

  /** Tells the worker which build this window runs, so that build's files stay while it is open. */
  const report = (worker: ServiceWorker | null | undefined) => {
    try {
      worker?.postMessage({ type: "client-build", entry: import.meta.url });
    } catch {
      // Without a lease the worker keeps every older build; nothing is lost.
    }
  };
  serviceWorker.addEventListener("controllerchange", () => {
    report(serviceWorker.controller);
    // Our own reload follows by itself. Otherwise a newer build took over this older page.
    if (reloading || !newerBuildTookOver(launchController, serviceWorker.controller)) return;
    stale = true;
    refresh();
  });

  const watch = () => {
    const worker = registration?.installing;
    worker?.addEventListener("statechange", refresh);
  };
  const observe = (r: ServiceWorkerRegistration) => {
    registration = r;
    r.addEventListener("updatefound", watch);
    watch();
    refresh();
  };
  let checking = false;
  const check = async () => {
    if (checking || !navigator.onLine) return;
    checking = true;
    try {
      if (registration) await registration.update();
      else observe(await serviceWorker.register(new URL("sw.js", base()), { updateViaCache: "none" }));
    } catch {
      // Existing edits and the previous offline build remain available.
    } finally {
      checking = false;
      refresh();
    }
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void check();
    refresh(); // hiding an untouched app is a moment to update quietly
  });
  window.addEventListener("online", () => void check());
  window.setInterval(() => {
    if (document.visibilityState === "visible") void check();
  }, 60 * 60 * 1000);
  // The quiet window after launch closes by itself; an update found later asks.
  window.setTimeout(refresh, QUIET_UPDATE_MS + 50);
  await check();
  void serviceWorker.ready.then((r) => report(r.active)).catch(() => {});

  // Installed apps keep their offline files and drawings when the device runs low on space.
  if (matchMedia("(display-mode: standalone)").matches) void navigator.storage?.persist?.().catch(() => {});
}
