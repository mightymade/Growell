import { useTheme, type ThemePreference } from "../hooks/useTheme";

const OPTIONS: Array<{ value: ThemePreference; label: string; note: string; short?: string }> = [
  { value: "light", label: "Light", note: "Easiest to read outdoors" },
  { value: "dark", label: "Dark", note: "Easier on the eyes at night" },
  { value: "system", label: "Match my phone", note: "Follows your phone's setting", short: "System" },
];

/** `bare` drops the card and heading, for use inside another panel. */
export default function ThemeToggle({ bare = false }: { bare?: boolean }) {
  const { preference, setTheme } = useTheme();
  const control = (
      <div className="inline-flex rounded-lg bg-parchment p-1 dark:bg-night-950" role="radiogroup" aria-label="Appearance">
        {OPTIONS.map((opt) => {
          const active = preference === opt.value;
          return (
            <button
              key={opt.value}
              role="radio"
              aria-checked={active}
              onClick={() => setTheme(opt.value)}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
                active
                  ? "bg-white text-ink shadow-e1 dark:bg-night-900 dark:text-parchment"
                  : "text-ink/70 hover:text-ink dark:text-parchment/70 dark:hover:text-parchment"
              }`}
            >
              {opt.short ?? opt.label}
            </button>
          );
        })}
      </div>
  );
  // Phones: three cards side by side, each with a small preview of the app.
  const preview = (v: ThemePreference) => {
    const light = (
      <span className="flex h-full w-full flex-col gap-1 bg-[#F3F4EF] p-1.5">
        <span className="h-2 w-8 rounded-full bg-[#111A14]" />
        <span className="h-5 rounded-md bg-[#C6F24E]" />
        <span className="grid flex-1 grid-cols-2 gap-1">
          <span className="rounded-md bg-[#DDF3E4]" />
          <span className="rounded-md bg-[#FBE2D5]" />
        </span>
      </span>
    );
    const dark = (
      <span className="flex h-full w-full flex-col gap-1 bg-[#0B120D] p-1.5">
        <span className="h-2 w-8 rounded-full bg-[#F1F5EF]" />
        <span className="h-5 rounded-md bg-[#C6F24E]" />
        <span className="grid flex-1 grid-cols-2 gap-1">
          <span className="rounded-md bg-[#1E2922]" />
          <span className="rounded-md bg-[#1E2922]" />
        </span>
      </span>
    );
    if (v === "light") return light;
    if (v === "dark") return dark;
    return (
      <span className="relative block h-full w-full">
        {light}
        <span className="absolute inset-y-0 right-0 w-1/2 overflow-hidden">
          <span className="absolute inset-y-0 right-0 flex w-[200%]">{dark}</span>
        </span>
      </span>
    );
  };
  const phoneControl = (
    <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Appearance">
      {OPTIONS.map((opt) => {
        const active = preference === opt.value;
        return (
          <button
            key={opt.value}
            role="radio"
            aria-checked={active}
            aria-label={`${opt.label}. ${opt.note}`}
            onClick={() => setTheme(opt.value)}
            className={`relative flex flex-col items-center gap-2 rounded-[20px] p-2 pb-3 text-center transition-colors ${
              active ? "bg-tint-mint ring-2 ring-growth-600 dark:ring-growth-500" : "bg-parchment ring-1 ring-line dark:bg-white/5 dark:ring-white/10"
            }`}
          >
            <span className="block h-24 w-full overflow-hidden rounded-2xl ring-1 ring-black/5" aria-hidden>
              {preview(opt.value)}
            </span>
            <span className="text-sm font-semibold leading-tight text-ink dark:text-parchment">{opt.short ?? opt.label}</span>
            {active && (
              <span className="absolute right-3 top-3 flex h-6 w-6 items-center justify-center rounded-full bg-growth-600 text-white ring-2 ring-white" aria-hidden>
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="m2.5 6.2 2.2 2.2 4.8-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </span>
            )}
          </button>
        );
      })}
    </div>
  );

  if (bare)
    return (
      <>
        <div className="md:hidden">{phoneControl}</div>
        <div className="hidden md:block">{control}</div>
      </>
    );
  return (
    <div className="rounded-card md:rounded-xl bg-white p-5 shadow-e1 dark:bg-night-900 md:p-6">
      <p className="mb-1 font-display text-sm font-semibold text-ink dark:text-parchment">Appearance</p>
      <p className="mb-4 text-xs text-ink/70 dark:text-parchment/70">Choose how Growell looks on this device.</p>
      {control}
    </div>
  );
}
