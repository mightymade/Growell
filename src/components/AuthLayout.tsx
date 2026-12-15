import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronLeftIcon } from "./icons";
import { roundButton } from "../lib/uiClasses";
import LanguageSwitch from "./LanguageSwitch";
import { t } from "../i18n";

/**
 * Shared shell for Login and Signup. It always uses the dark look (the
 * "dark" class here), in light and dark mode alike, so there is one design.
 * Phones: the form sits on the leaf photo under a dark wash. Bigger
 * screens: one white card centred on the dimmed photo, which reads as
 * texture behind the card rather than a picture competing with the form.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  return (
    <div className="dark relative flex min-h-svh flex-col overflow-hidden bg-parchment px-5 pb-16 pt-[calc(env(safe-area-inset-top,0px)+12px)] dark:bg-night-950 sm:items-center sm:justify-center sm:bg-canopy-950 sm:p-6 sm:pb-16 sm:dark:bg-canopy-950">
      {/* Phones: a back button to the welcome page, on the plain background. */}
      <header className="relative z-10 mb-6 flex shrink-0 items-center justify-between sm:hidden">
        <button onClick={() => navigate("/")} aria-label={t("auth.backToWelcome")} className={roundButton}>
          <ChevronLeftIcon size={22} />
        </button>
        <LanguageSwitch />
      </header>
      {/* Bigger screens: the language choice above the card. */}
      <header className="relative z-10 mb-4 hidden sm:block">
        <LanguageSwitch onDark />
      </header>
      {/* Phones: the leaves photo, blurred a little under a dark wash. */}
      <img
        src="/auth-bg.jpg"
        alt=""
        aria-hidden
        className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover blur-[3px] sm:hidden"
      />
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-parchment/55 dark:bg-night-950/65 sm:hidden" />
      <img
        src="/auth-bg.jpg"
        alt=""
        aria-hidden
        className="pointer-events-none absolute inset-0 hidden h-full w-full object-cover opacity-35 sm:block"
      />
      {/* Darker towards the edges, so the eye lands on the card. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 hidden sm:block"
        style={{ background: "radial-gradient(ellipse at center, rgba(12,27,16,0.15) 0%, rgba(12,27,16,0.75) 100%)" }}
      />

      <main className="auth-card relative z-10 w-full sm:max-w-[400px] sm:rounded-xl sm:bg-white sm:px-9 sm:py-9 sm:shadow-e3">
        <div className="flex sm:justify-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white ring-1 ring-line dark:bg-parchment sm:h-auto sm:w-auto sm:rounded-none sm:bg-transparent sm:ring-0 sm:dark:bg-transparent">
            <img src="/logo.svg" alt="Growell" className="h-9 w-9" />
          </span>
        </div>
        <div className="mt-5">{children}</div>
      </main>
      <nav aria-label="Legal" className="absolute inset-x-0 bottom-0 z-10 flex justify-center gap-1 pb-[max(8px,env(safe-area-inset-bottom))] text-sm">
        <Link to="/privacy" className="inline-flex min-h-11 items-center rounded px-3 text-ink/60 hover:underline dark:text-parchment/60 sm:text-white/75 sm:hover:text-white sm:dark:text-white/75">
          {t("legal.privacy")}
        </Link>
        <Link to="/terms" className="inline-flex min-h-11 items-center rounded px-3 text-ink/60 hover:underline dark:text-parchment/60 sm:text-white/75 sm:hover:text-white sm:dark:text-white/75">
          {t("legal.terms")}
        </Link>
      </nav>
    </div>
  );
}
