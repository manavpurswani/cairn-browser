import { KeyRound } from "lucide-react";
import { useState } from "react";
import { act, useApp, useT } from "../use-cairn";
import { Button } from "./Controls";

/**
 * Arc no longer opens, so its own password export is gone. Its saved passwords are still in
 * its files: Cairn writes them to a file for a password manager, then helps bin the file.
 * `available`: Arc left saved passwords on this computer. Without them, only the advice shows.
 */
export function ArcPasswords({ available }: { available: boolean }) {
  const t = useT();
  const { platform } = useApp();
  const mac = platform === "darwin";
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [message, setMessage] = useState("");

  const save = async () => {
    setBusy(true);
    const r = await act({ type: "arcPasswords", op: "export" });
    setBusy(false);
    if (r.message) setMessage(r.message);
    if (r.ok) setSaved(true);
  };
  const trash = async () => {
    const r = await act({ type: "arcPasswords", op: "trash" });
    if (r.message) setMessage(r.message);
    if (r.ok) setSaved(false);
  };

  return (
    <section aria-labelledby="arcpw-title" className="mt-4 max-w-lg rounded-[16px] bg-surface p-5 ring-1 ring-line">
      <div className="flex items-start gap-3">
        <KeyRound size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden />
        <div className="min-w-0">
          <h3 id="arcpw-title" className="text-[14px] font-semibold">{t("arcpw.title")}</h3>
          {available && (
            <>
              <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{t(mac ? "arcpw.body" : "arcpw.bodyWin")}</p>
              <ol className="mt-3 list-decimal space-y-1 pl-4 text-[13px] leading-relaxed text-ink-2">
                <li>{t(mac ? "arcpw.step1" : "arcpw.step1Win")}</li>
                <li>{t(mac ? "arcpw.step2" : "arcpw.step2Win")}</li>
                <li>{t("arcpw.step3")}</li>
              </ol>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button primary={!saved} disabled={busy} onClick={() => void save()}>{t("arcpw.export")}</Button>
                {saved && mac && <Button primary onClick={() => void act({ type: "arcPasswords", op: "openManager" })}>{t("arcpw.openManager")}</Button>}
                {saved && <Button onClick={() => void trash()}>{t("arcpw.trash")}</Button>}
              </div>
              <p className="mt-2 text-[12.5px] leading-relaxed text-ink-2">{t("arcpw.fileNote")}</p>
              <p className="mt-1 min-h-5 text-[12.5px] text-ink-2" role="status">{message}</p>
            </>
          )}
          {available ? (
            <details className="mt-1 text-[13px]">
              <summary className="cursor-pointer rounded-[6px] font-semibold text-ink-2 hover:text-ink">{t("arcpw.elsewhereTitle")}</summary>
              <p className="mt-1 leading-relaxed text-ink-2">{t("arcpw.elsewhere")}</p>
            </details>
          ) : (
            <p className="mt-1 text-[13px] leading-relaxed text-ink-2">
              {t("arcpw.noneHere")} {t("arcpw.elsewhere")}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
