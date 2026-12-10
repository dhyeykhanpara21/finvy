export interface PwaCapabilities {
  isIos: boolean;
  isStandalone: boolean;
  canInstallPrompt: boolean;
  supportsPush: boolean;
}

export function detectPwaCapabilities(): PwaCapabilities {
  if (typeof window === "undefined") {
    return { isIos: false, isStandalone: false, canInstallPrompt: false, supportsPush: false };
  }
  const ua = navigator.userAgent || "";
  const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    Boolean((navigator as unknown as { standalone?: boolean }).standalone);
  const supportsPush =
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;

  return {
    isIos,
    isStandalone,
    canInstallPrompt: isIos && !isStandalone,
    supportsPush,
  };
}

export function registerServiceWorker(onUpdateAvailable: (reg: ServiceWorkerRegistration) => void): void {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  if (import.meta.env.DEV) {
    // Keep dev HMR snappy; register SW in production builds
    return;
  }

  window.addEventListener("load", async () => {
    try {
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      if (reg.waiting) {
        onUpdateAvailable(reg);
      }
      reg.addEventListener("updatefound", () => {
        const newWorker = reg.installing;
        if (!newWorker) return;
        newWorker.addEventListener("statechange", () => {
          if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
            onUpdateAvailable(reg);
          }
        });
      });
    } catch (err) {
      console.warn("[pwa] SW registration failed:", err);
    }
  });
}

export function applyServiceWorkerUpdate(reg: ServiceWorkerRegistration): void {
  if (reg.waiting) {
    reg.waiting.postMessage({ type: "SKIP_WAITING" });
    navigator.serviceWorker.addEventListener(
      "controllerchange",
      () => window.location.reload(),
      { once: true }
    );
  }
}
