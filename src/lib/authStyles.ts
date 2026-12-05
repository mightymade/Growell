/**
 * Shared look for the Login and Sign up forms, so both stay identical.
 * Inputs keep 16px text on purpose: iPhones zoom the whole page into any
 * input with smaller text.
 *
 * Phones (under 640px) show the forms on the plain app background, in
 * light or dark mode, with 52px inputs and round buttons. Bigger screens
 * keep the white card over the leaf photo, which is always light.
 */
const phoneDark =
  "max-sm:dark:border-white/10 max-sm:dark:bg-night-900 max-sm:dark:text-parchment max-sm:dark:placeholder:text-parchment/50 max-sm:dark:hover:border-white/20";
const field = `h-[52px] w-full rounded-2xl border border-line bg-white text-base text-ink transition-colors placeholder:text-ink/50 hover:border-canopy-900/25 focus:border-growth-500 focus:outline-none focus:ring-[3px] focus:ring-growth-500/15 sm:h-10 sm:rounded-lg sm:border-canopy-900/12 sm:shadow-[0_1px_2px_rgba(22,36,28,0.04)] sm:placeholder:text-ink/65 ${phoneDark}`;

export const auth = {
  heading:
    "font-display text-[32px] font-extrabold leading-[38px] tracking-tight text-ink max-sm:dark:text-parchment sm:text-center sm:text-2xl sm:font-semibold sm:leading-8",
  subtitle: "mt-2 text-base text-ink/65 max-sm:dark:text-parchment/65 sm:text-center sm:text-sm",
  label: "mb-2 block text-sm font-semibold text-ink/80 max-sm:dark:text-parchment/80 sm:font-medium",
  input: `${field} pl-11 pr-4 sm:pl-10`,
  inputPlain: `${field} px-4`,
  iconLeft: "pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink/55 max-sm:dark:text-parchment/55 sm:left-3.5 sm:text-ink/65",
  // Phones get 44px icon buttons and 52px main buttons (thumb size).
  iconRight:
    "absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-ink/65 hover:bg-parchment hover:text-ink active:bg-parchment max-sm:dark:text-parchment/65 max-sm:dark:active:bg-white/5 sm:right-2 sm:h-8 sm:w-8 sm:rounded-lg",
  primary:
    "h-[52px] w-full rounded-full bg-growth-600 text-base font-semibold text-white transition-colors hover:bg-growth-700 active:bg-growth-700 disabled:opacity-50 sm:h-10 sm:rounded-lg sm:text-sm sm:shadow-[0_1px_2px_rgba(22,36,28,0.12)]",
  secondary:
    "h-[52px] rounded-full border border-line px-5 text-base font-semibold text-ink transition-colors hover:bg-parchment max-sm:dark:border-white/15 max-sm:dark:text-parchment sm:h-10 sm:rounded-lg sm:border-canopy-900/12 sm:px-4 sm:text-sm sm:font-medium",
  footer: "mt-6 text-center text-sm text-ink/65 max-sm:dark:text-parchment/65",
  // Padded on phones so a short link is still a 44px target.
  link: "-my-3 inline-flex min-h-11 items-center px-1 font-semibold text-growth-700 hover:underline max-sm:dark:text-growth-500 md:my-0 md:min-h-0 md:px-0 md:font-medium",
  error: "mt-4 rounded-2xl bg-laterite-50 px-4 py-3 text-sm text-laterite-700 sm:rounded-lg",
};
