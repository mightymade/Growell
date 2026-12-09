import { roundButton } from "../lib/uiClasses";
import { useState } from "react";
import { useIsPhone } from "../hooks/useIsPhone";
import { CheckIcon, ChevronLeftIcon, InfoIcon, MapIcon, SearchIcon, WarningIcon } from "../components/icons";
import { BusyLabel } from "../components/Busy";
import { startBackfill } from "../lib/backfill";
import { refreshFarmData } from "../lib/queryClient";
import { useLocation, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { insertField } from "../lib/api/fields";
import { MAX_FIELD_HECTARES, MIN_RELIABLE_HECTARES } from "../lib/fieldSize";
import FieldBoundaryMap, { type BoundaryResult } from "../components/FieldBoundaryMap";
import DatePicker from "../components/DatePicker";
import CropPicker, { type CropChoice } from "../components/CropPicker";

/** Today's date where the farmer is (not in UTC), as YYYY-MM-DD. */
function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function AddField() {
  const navigate = useNavigate();
  const location = useLocation();
  const [fieldName, setFieldName] = useState("");
  const [crop, setCrop] = useState<CropChoice>(null);
  const [customDays, setCustomDays] = useState("");
  const [cropMissing, setCropMissing] = useState(false);
  // Most fields are added on the day they're planted; it can be changed.
  const [plantedDate, setPlantedDate] = useState(localToday);
  const [boundary, setBoundary] = useState<BoundaryResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [savingLabel, setSavingLabel] = useState("Saving…");
  const [error, setError] = useState<string | null>(null);
  const isPhone = useIsPhone();
  // Phones: the details panel can be lowered to adjust the corners.
  const [sheetOpen, setSheetOpen] = useState(true);
  const [clearSignal, setClearSignal] = useState(0);

  async function handleSave() {
    if (!fieldName.trim()) {
      setError("Give the field a name, for example \"North plot\" or \"Field A\".");
      return;
    }
    if (!crop) {
      setCropMissing(true);
      setError("Choose the crop. Start typing its name, for example maize, then pick it from the list.");
      return;
    }
    const days = customDays.trim() ? Number(customDays) : null;
    if (crop.custom && days !== null && (!Number.isInteger(days) || days < 7 || days > 3650)) {
      setError("Days to harvest should be a whole number between 7 and 3650, or left empty.");
      return;
    }
    if (!boundary) {
      setError("Trace the field's boundary on the map before saving.");
      return;
    }
    if (boundary.areaHectares > MAX_FIELD_HECTARES) {
      setError(`That shape is ${boundary.areaHectares.toLocaleString("en-GB")} ha, far bigger than a field. Zoom in on your field and draw it again.`);
      return;
    }
    setSaving(true);
    setSavingLabel("Saving…");
    setError(null);

    // Local session read: getUser() was a full network round trip before saving.
    const { data: sessionData } = await supabase.auth.getSession();
    const user = sessionData.session?.user;
    if (!user) {
      setError("You've been signed out. Please log in again.");
      setSaving(false);
      return;
    }

    try {
      const newField = await insertField({
        farmerId: user.id,
        fieldName: fieldName.trim(),
        boundary: boundary.geojson,
        cropType: crop.name,
        areaHectares: boundary.areaHectares,
        plantedDate: plantedDate || null,
        maturityDays: crop.custom ? days : null,
      });
      // Load the 90-day history in the background and go straight to the
      // new field. Waiting here for Sentinel Hub could take a long time;
      // now the farmer sees the field at once, with a note while the
      // history arrives.
      startBackfill(newField.id);
      refreshFarmData();
      navigate(`/fields/${newField.id}`, { state: { justAdded: newField.id } });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save this field. Please try again.");
      setSaving(false);
    }
  }

  const inputClass =
    "h-12 w-full rounded-2xl border border-line bg-white px-4 text-base text-ink placeholder:text-ink/45 focus:border-growth-500 focus:outline-none focus:ring-2 focus:ring-growth-100 dark:border-white/15 dark:bg-white/5 dark:text-parchment dark:placeholder:text-parchment/45 dark:focus:bg-night-950 dark:focus:ring-growth-700/40 md:h-11 md:rounded-xl";
  const labelClass = "mb-2 block text-sm font-semibold text-ink dark:text-parchment";
  const today = localToday();
  const nameMissing = !fieldName.trim();

  // The same fields on phones and computers.
  const details = (
    <div className="space-y-5">
      <div>
        <label htmlFor="add-field-name" className={labelClass}>
          Field name
        </label>
        <input
          id="add-field-name"
          type="text"
          autoComplete="off"
          enterKeyHint="done"
          value={fieldName}
          onChange={(e) => setFieldName(e.target.value)}
          placeholder="e.g. North plot"
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="add-field-crop" className={labelClass}>
          Crop
        </label>
        <CropPicker
          value={crop}
          onChange={(v) => {
            setCrop(v);
            if (v) setCropMissing(false);
          }}
          inputClassName={inputClass}
          invalid={cropMissing}
        />
      </div>
      {crop?.custom && (
        <div>
          <label htmlFor="add-field-days" className={labelClass}>
            Days from planting to harvest <span className="font-normal text-ink/65 dark:text-parchment/65">(optional)</span>
          </label>
          <input
            id="add-field-days"
            type="number"
            inputMode="numeric"
            min={7}
            max={3650}
            value={customDays}
            onChange={(e) => setCustomDays(e.target.value)}
            placeholder="e.g. 90"
            className={inputClass}
          />
          <p className="mt-2 text-xs leading-4 text-ink/65 dark:text-parchment/65">{crop.name} isn't on Growell's list. A rough number lets Growell track its progress.</p>
        </div>
      )}
      <div>
        <label htmlFor="add-field-planted" className={labelClass}>
          Planted on
        </label>
        {isPhone ? (
          <input id="add-field-planted" type="date" max={today} value={plantedDate} onChange={(e) => setPlantedDate(e.target.value)} className={inputClass} />
        ) : (
          <DatePicker value={plantedDate} onChange={setPlantedDate} max={today} placeholder="Not set" />
        )}
        <p className="mt-2 text-xs leading-4 text-ink/65 dark:text-parchment/65">Today by default. Change it if you planted earlier.</p>
      </div>
    </div>
  );

  const smallNote = boundary && boundary.areaHectares < MIN_RELIABLE_HECTARES && (
    <p className="flex gap-3 rounded-2xl bg-tint-sky px-4 py-3 text-sm text-sky-700 dark:bg-sky-700/20 dark:text-[#A9CBE0] md:rounded-xl">
      <InfoIcon size={18} />
      <span>Small field ({boundary.areaHectares} ha). Readings will be marked rough, so watch the trend more than any one number.</span>
    </p>
  );
  const errorNote = error && (
    <p className="flex gap-3 rounded-2xl bg-laterite-50 px-4 py-3 text-sm text-laterite-700 dark:bg-laterite-600/15 dark:text-[#F2A982] md:rounded-xl" role="alert">
      <WarningIcon size={18} />
      <span>{error}</span>
    </p>
  );

  if (isPhone) {
    return (
      <div className="fixed inset-0 flex flex-col bg-night-950">
        <header className="phone-topbar z-[1100] flex shrink-0 items-center gap-3 bg-parchment px-5 text-ink dark:bg-night-950 dark:text-parchment">
          {/* Back within Growell; opened directly (a refresh, a shortcut), go Home instead of leaving the app. */}
          <button onClick={() => (location.key !== "default" ? navigate(-1) : navigate("/home"))} aria-label="Back" className={roundButton}>
            <ChevronLeftIcon size={22} />
          </button>
          <h1 className="font-display text-lg font-bold tracking-tight">Add a field</h1>
        </header>

        <main className="relative min-h-0 flex-1">
          <FieldBoundaryMap
            variant="fullscreen"
            onBoundaryChange={(b) => {
              setBoundary(b);
              if (b) setSheetOpen(true);
            }}
            clearSignal={clearSignal}
            className="h-full"
          />

          {/* Details, once a shape is drawn. Lower it to adjust the corners. */}
          {boundary && (
            <section
              aria-label="Field details"
              className="m-dialog absolute inset-x-0 bottom-0 z-[1050] flex max-h-[80%] flex-col rounded-t-hero bg-white shadow-e3 dark:bg-night-900"
            >
              <button onClick={() => setSheetOpen((v) => !v)} aria-expanded={sheetOpen} className="flex w-full shrink-0 flex-col items-center px-5 pb-4 pt-2 text-left">
                <span className="mb-3 h-1 w-9 rounded-full bg-line dark:bg-white/20" aria-hidden />
                <span className="flex w-full items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block font-display text-xl font-bold tracking-tight text-ink dark:text-parchment">Field details</span>
                    <span className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-tint-mint px-2.5 py-0.5 text-sm font-semibold tabular-nums text-growth-700 dark:bg-growth-500/15 dark:text-[#7EE0A6]">
                      <CheckIcon size={14} />
                      {boundary.areaHectares.toLocaleString("en-GB")} ha drawn
                    </span>
                  </span>
                  <span className="inline-flex h-10 shrink-0 items-center whitespace-nowrap rounded-full bg-parchment px-4 text-sm font-semibold text-ink dark:bg-white/5 dark:text-parchment">
                    {sheetOpen ? "Adjust shape" : "Show details"}
                  </span>
                </span>
              </button>

              {sheetOpen && (
                <>
                  <div className="min-h-0 space-y-5 overflow-y-auto overscroll-contain border-t border-line px-5 pb-5 pt-5 dark:border-white/5">
                    {details}
                    {smallNote}
                    {errorNote}
                  </div>

                  <div className="shrink-0 border-t border-line px-5 pb-[calc(12px+env(safe-area-inset-bottom,0px))] pt-3 dark:border-white/5">
                    <div className="flex gap-2">
                      <button
                        onClick={() => setClearSignal((n) => n + 1)}
                        disabled={saving}
                        className="h-[52px] rounded-full border border-line px-5 text-base font-semibold text-ink active:bg-parchment disabled:opacity-50 dark:border-white/15 dark:text-parchment"
                      >
                        Redraw
                      </button>
                      <button
                        onClick={handleSave}
                        disabled={saving || nameMissing}
                        className="h-[52px] flex-1 rounded-full bg-growth-600 text-base font-semibold text-white active:bg-growth-700 disabled:opacity-50"
                      >
                        <BusyLabel busy={saving} label="Save field" busyLabel={savingLabel} />
                      </button>
                    </div>
                    {nameMissing && !saving && <p className="mt-2 text-center text-sm text-ink/65 dark:text-parchment/65">Give the field a name to save it.</p>}
                  </div>
                </>
              )}
            </section>
          )}
        </main>
      </div>
    );
  }

  // Computers: a side panel with the two steps, and the map filling the rest.
  const missing = !boundary ? "Draw the boundary on the map to save." : nameMissing ? "Give the field a name to save it." : null;
  return (
    <div className="flex h-dvh bg-parchment dark:bg-night-950">
      <aside className="flex w-[400px] shrink-0 flex-col border-r border-line bg-white dark:border-white/5 dark:bg-night-900 xl:w-[440px]">
        <header className="flex shrink-0 items-center gap-3 px-6 pb-2 pt-6">
          <button
            onClick={() => (location.key !== "default" ? navigate(-1) : navigate("/home"))}
            aria-label="Back"
            className="grid h-10 w-10 place-items-center rounded-full text-ink/70 ring-1 ring-line hover:bg-parchment hover:text-ink dark:text-parchment/70 dark:ring-white/10 dark:hover:bg-white/5 dark:hover:text-parchment"
          >
            <ChevronLeftIcon size={20} />
          </button>
          <div>
            <h1 className="font-display text-xl font-semibold tracking-tight text-ink dark:text-parchment">Add a field</h1>
            <p className="text-sm text-ink/65 dark:text-parchment/65">Draw it on the map, then name it.</p>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
          <ol className="space-y-6">
            <li>
              <StepHeading n={1} title="Draw the boundary" done={!!boundary} />
              <div className="ml-10 mt-3">
                {boundary ? (
                  <div className="flex items-center justify-between gap-3 rounded-xl bg-tint-mint px-4 py-3 dark:bg-growth-500/10">
                    <span>
                      <span className="block font-display text-2xl font-extrabold tabular-nums text-growth-700 dark:text-[#7EE0A6]">{boundary.areaHectares.toLocaleString("en-GB")} ha</span>
                      <span className="text-xs text-ink/65 dark:text-parchment/65">Drag the corners on the map to adjust.</span>
                    </span>
                    <button
                      onClick={() => setClearSignal((n) => n + 1)}
                      disabled={saving}
                      className="h-9 shrink-0 rounded-full bg-white px-4 text-sm font-semibold text-ink ring-1 ring-line hover:bg-parchment disabled:opacity-50 dark:bg-night-900 dark:text-parchment dark:ring-white/10"
                    >
                      Redraw
                    </button>
                  </div>
                ) : (
                  <ul className="space-y-2 text-sm text-ink/70 dark:text-parchment/70">
                    <li className="flex gap-2">
                      <SearchIcon size={16} />
                      <span>Search for your area, or use your location.</span>
                    </li>
                    <li className="flex gap-2">
                      <MapIcon size={16} />
                      <span>Press Draw boundary and click each corner of the field.</span>
                    </li>
                  </ul>
                )}
                {smallNote && <div className="mt-3">{smallNote}</div>}
              </div>
            </li>
            <li>
              <StepHeading n={2} title="Field details" done={!nameMissing && !!crop} />
              <div className="ml-10 mt-4">{details}</div>
            </li>
          </ol>
        </div>

        <footer className="shrink-0 space-y-3 border-t border-line px-6 py-4 dark:border-white/5">
          {errorNote}
          <button
            onClick={handleSave}
            disabled={saving || !boundary || nameMissing}
            className="h-11 w-full rounded-full bg-growth-600 text-sm font-semibold text-white hover:bg-growth-700 disabled:opacity-50"
          >
            <BusyLabel busy={saving} label="Save field" busyLabel={savingLabel} />
          </button>
          {missing && !saving && <p className="text-center text-xs text-ink/65 dark:text-parchment/65">{missing}</p>}
        </footer>
      </aside>

      <main className="relative min-w-0 flex-1">
        <FieldBoundaryMap variant="fullscreen" onBoundaryChange={setBoundary} clearSignal={clearSignal} className="h-full" />
      </main>
    </div>
  );
}

/** A numbered step, ticked when done. */
function StepHeading({ n, title, done }: { n: number; title: string; done: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span
        className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-bold ${
          done ? "bg-growth-600 text-white" : "bg-parchment text-ink/70 ring-1 ring-line dark:bg-white/5 dark:text-parchment/70 dark:ring-white/10"
        }`}
        aria-hidden
      >
        {done ? <CheckIcon size={14} /> : n}
      </span>
      <h2 className="font-display text-base font-semibold text-ink dark:text-parchment">
        {title}
        {done && <span className="sr-only"> (done)</span>}
      </h2>
    </div>
  );
}
