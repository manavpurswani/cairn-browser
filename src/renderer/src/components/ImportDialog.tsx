import { m } from "framer-motion";
import { SPRING_SOFT } from "../motion";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import type { BrowserSource } from "../../../shared/state";
import { act, useT } from "../use-cairn";
import { ArcExtensions } from "./ArcExtensions";
import { ArcPasswords } from "./ArcPasswords";
import { Button } from "./Controls";

/** "Import from another browser": pick a browser found on this computer and what to bring over. */
export function ImportDialog({ onClose, onImported }: { onClose: () => void; onImported?: (message: string) => void }) {
  const t = useT();
  const [browsers, setBrowsers] = useState<BrowserSource[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [library, setLibrary] = useState(true);
  const [history, setHistory] = useState(true);
  const [backup, setBackup] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [arcDone, setArcDone] = useState(false);

  const load = () =>
    void window.cairn.browsers().then((list) => {
      setBrowsers(list);
      setSelected((s) => s ?? list[0]?.id ?? null);
    });
  useEffect(load, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  const source = browsers?.find((b) => b.id === selected) ?? null;
  const canLibrary = Boolean(source && (source.spaces || source.bookmarks));
  const run = async () => {
    if (!source) return;
    setBusy(true);
    setMessage("");
    const r = await act({ type: "importBrowser", id: source.id, library: canLibrary && library, history: source.history && history, backup: source.id === "arc" && source.spaces && backup });
    setBusy(false);
    setMessage(r.message ?? "");
    if (r.ok) {
      onImported?.(r.message ?? "");
      if (source.id === "arc") setArcDone(true);
    }
  };

  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-black/30 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <m.div
        role="dialog"
        aria-modal="true"
        aria-label={t("import.title")}
        initial={{ opacity: 0, y: 12, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={SPRING_SOFT}
        className="max-h-full w-[min(480px,100%)] overflow-y-auto rounded-[16px] bg-surface p-5 shadow-2xl ring-1 ring-line"
      >
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] font-semibold">{t("import.title")}</h2>
            <p className="mt-1 text-[13px] text-ink-2">{t("import.hint")}</p>
          </div>
          <button type="button" aria-label={t("import.close")} onClick={onClose} className="press -mt-1 -mr-1 grid size-8 shrink-0 place-items-center rounded-[8px] text-ink-2 hover:bg-hover">
            <X size={16} />
          </button>
        </div>

        {browsers === null ? (
          <p className="mt-4 text-[13px] text-ink-3">…</p>
        ) : browsers.length === 0 ? (
          <p className="mt-4 text-[13px] text-ink-2">{t("import.none")}</p>
        ) : (
          <ul className="mt-4 grid gap-1" role="radiogroup" aria-label={t("import.title")}>
            {browsers.map((b) => (
              <li key={b.id}>
                <label className={`flex cursor-pointer items-center gap-3 rounded-[10px] px-3 py-2 ${selected === b.id ? "bg-active" : "hover:bg-hover"}`}>
                  <input
                    type="radio"
                    name="browser"
                    checked={selected === b.id}
                    onChange={() => {
                      setSelected(b.id);
                      setMessage("");
                      setArcDone(false);
                    }}
                    className="accent-[var(--accent)]"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-medium">{b.name}</span>
                    <span className="block text-[12px] text-ink-3">{[b.spaces && t("import.spaces"), b.bookmarks && t("import.bookmarks"), b.history && t("import.history"), b.passwords && t("import.passwords")].filter(Boolean).join(" · ")}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}

        {source && (
          <div className="mt-4 grid gap-2 rounded-[12px] bg-hover/60 p-3">
            {source.needsAccess ? (
              <>
                <p className="text-[13px] text-ink-2">{t("import.needsAccess")}</p>
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => void act({ type: "fullDiskAccess" })}>{t("import.openAccess")}</Button>
                  <Button onClick={load}>{t("import.checkAgain")}</Button>
                </div>
              </>
            ) : (
              <>
                {canLibrary && (
                  <label className="flex items-center gap-2 text-[13px]">
                    <input type="checkbox" checked={library} onChange={(e) => setLibrary(e.target.checked)} className="accent-[var(--accent)]" />
                    {source.spaces ? t("import.spaces") : t("import.bookmarks")}
                  </label>
                )}
                {source.history && (
                  <label className="flex items-center gap-2 text-[13px]">
                    <input type="checkbox" checked={history} onChange={(e) => setHistory(e.target.checked)} className="accent-[var(--accent)]" />
                    {t("import.history")}
                  </label>
                )}
                {source.id === "arc" && !source.spaces && <p className="text-[13px] text-ink-2">{t("import.arcNoSidebar")}</p>}
                {source.id === "arc" && source.spaces && (
                  <>
                    <label className="flex items-center gap-2 text-[13px]">
                      <input type="checkbox" checked={backup} onChange={(e) => setBackup(e.target.checked)} className="accent-[var(--accent)]" />
                      {t("import.arcBackup")}
                    </label>
                    <p className="text-[12px] text-ink-3">{t("import.arcNote")}</p>
                  </>
                )}
              </>
            )}
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {source && !source.needsAccess && (
            <Button primary disabled={busy || (!(canLibrary && library) && !(source.history && history))} onClick={() => void run()}>
              {busy ? t("import.working") : t("import.go")}
            </Button>
          )}
          {source?.id === "arc" && (
            <button type="button" onClick={() => void act({ type: "importArc", source: "markdown", backup: false }).then((r) => r.message && setMessage(r.message))} className="press h-9 rounded-[10px] px-3 text-[13px] text-ink-2 hover:bg-hover">
              {t("import.arcMarkdown")}
            </button>
          )}
        </div>
        <p className="mt-2 min-h-5 text-[12.5px] text-ink-2" role="status">{message}</p>
        {source?.id === "arc" && (arcDone || !source.spaces) && <ArcPasswords available={Boolean(source.passwords)} />}
        {source?.id === "arc" && (arcDone || !source.spaces) && <ArcExtensions list={source.extensions ?? []} />}
      </m.div>
    </div>
  );
}
