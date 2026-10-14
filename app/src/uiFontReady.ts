// Waits for Geist Sans before the first render, so no text is ever drawn in the
// fallback stack while the preloaded font is still arriving (see
// scripts/uiFont.ts). A font that fails, or a slow connection, holds the app
// up for three seconds at most: font-display: block's own wait, after which
// the browser would show the fallback anyway.
export const uiFontReady = (timeout = 3000): Promise<void> =>
  Promise.race([
    document.fonts.load('1em "Geist Sans"').then(
      () => undefined,
      () => undefined,
    ),
    new Promise<void>((resolve) => setTimeout(resolve, timeout)),
  ])
