import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Draws its children only once they are close to the screen. Charts are
 * the heaviest thing on a field page, and on a phone most of them start
 * below the fold, so drawing them later lets the top of the page appear
 * sooner on slow phones. The placeholder keeps the same height, so the
 * page does not jump.
 */
export default function WhenVisible({ children, minHeight }: { children: ReactNode; minHeight: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(() => typeof IntersectionObserver === "undefined");

  useEffect(() => {
    if (shown || !ref.current) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShown(true);
          io.disconnect();
        }
      },
      { rootMargin: "300px 0px" },
    );
    io.observe(ref.current);
    return () => io.disconnect();
  }, [shown]);

  if (shown) return <>{children}</>;
  return <div ref={ref} style={{ minHeight }} aria-hidden className="rounded-card bg-white/60 dark:bg-night-900/60 md:rounded-xl" />;
}
