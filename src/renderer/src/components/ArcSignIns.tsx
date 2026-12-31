import { LogIn } from "lucide-react";
import { useState } from "react";
import { act, useApp, useT } from "../use-cairn";
import { Button } from "./Controls";

/**
 * Arc's sign-ins, brought over only when the person asks: each Arc profile's cookies go into the
 * Cairn account its spaces use, so pinned tabs open signed in. Nothing is written outside Cairn's
 * own encrypted cookie store.
 */
export function ArcSignIns() {
  const t = useT();
  const mac = useApp().platform === "darwin";
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState("");

  const bring = async () => {
    setBusy(true);
    const r = await act({ type: "arcSignIns" });
    setBusy(false);
    if (r.message) setMessage(r.message);
    if (r.ok) setDone(true);
  };

  return (
    <section aria-labelledby="arcsign-title" className="mt-4 max-w-lg rounded-[16px] bg-surface p-5 ring-1 ring-line">
      <div className="flex items-start gap-3">
        <LogIn size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden />
        <div className="min-w-0">
          <h3 id="arcsign-title" className="text-[14px] font-semibold">{t("arcsign.title")}</h3>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{t("arcsign.body")}</p>
          {mac && <p className="mt-2 text-[13px] leading-relaxed text-ink-2">{t("arcsign.mac")}</p>}
          <p className="mt-2 text-[13px] leading-relaxed text-ink-2">{t("arcsign.caveat")}</p>
          <div className="mt-4">
            <Button primary={!done} disabled={busy || done} onClick={() => void bring()}>{t("arcsign.button")}</Button>
          </div>
          <p className="mt-2 min-h-5 text-[12.5px] text-ink-2" role="status">{message}</p>
        </div>
      </div>
    </section>
  );
}
