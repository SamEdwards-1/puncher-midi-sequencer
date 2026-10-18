import { RefObject, useEffect, useState } from "react"

/**
 * Whether the element is in the viewport, so a per-frame playback loop can
 * stop drawing while nobody can see it (#334). Loops take this as an effect
 * dependency: going offscreen cancels the frame, coming back runs the effect
 * again, whose first draw reads the playback clock afresh, so the drawing
 * resumes where playback is now, not where it stopped.
 *
 * Where IntersectionObserver is missing (jsdom, old browsers) it stays true,
 * so the loop runs as it always did rather than never drawing.
 */
export const useOnscreen = (ref: RefObject<Element | null>): boolean => {
  const [onscreen, setOnscreen] = useState(true)
  useEffect(() => {
    const element = ref.current
    if (element === null || typeof IntersectionObserver === "undefined") {
      return
    }
    const observer = new IntersectionObserver((entries) => {
      const entry = entries[entries.length - 1]
      if (entry !== undefined) {
        setOnscreen(entry.isIntersecting)
      }
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return onscreen
}
