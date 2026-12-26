import { Puzzle } from "lucide-react";
import { useState } from "react";
import { act, useApp, useT } from "../use-cairn";
import { Button } from "./Controls";

/**
 * The Chrome Web Store extensions Arc had. Each comes back from the Web Store on its own
 * click, with Cairn's usual question about what it can access. Nothing is copied from Arc.
 */
export function ArcExtensions({ list }: { list: { id: string; name: string }[] }) {
  const t = useT();
  const { extensions } = useApp();
  const [message, setMessage] = useState("");
  if (!list.length) return null;
  const installed = new Set(extensions.list.map((e) => e.id));

  const add = async (id: string) => {
    const r = await act({ type: "addExtension", id });
    setMessage(r.message ?? "");
  };

  return (
    <section aria-labelledby="arcext-title" className="mt-4 max-w-lg rounded-[16px] bg-surface p-5 ring-1 ring-line">
      <div className="flex items-start gap-3">
        <Puzzle size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          <h3 id="arcext-title" className="text-[14px] font-semibold">{t(list.length === 1 ? "arcext.title.one" : "arcext.title", { n: list.length })}</h3>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{t("arcext.body")}</p>
          {!extensions.on && (
            <div className="mt-3">
              <Button primary onClick={() => void act({ type: "extensions", on: true })}>{t("arcext.turnOn")}</Button>
              <p className="mt-2 text-[12.5px] leading-relaxed text-ink-2">{t("ext.labelHint")}</p>
            </div>
          )}
          <ul className="mt-3 divide-y divide-line">
            {list.map((x) => {
              const has = installed.has(x.id);
              const busy = extensions.busy === x.id;
              return (
                <li key={x.id} className="flex min-h-11 items-center justify-between gap-3 py-1.5">
                  <span className="min-w-0 truncate text-[13px]">{x.name}</span>
                  {has ? (
                    <span className="shrink-0 text-[12.5px] text-ink-2">{t("arcext.added")}</span>
                  ) : (
                    <Button disabled={!extensions.on || Boolean(extensions.busy)} onClick={() => void add(x.id)} aria-label={t("arcext.addOne", { name: x.name })}>
                      {busy ? t("arcext.busy") : t("arcext.add")}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="mt-2 min-h-5 text-[12.5px] text-ink-2" role="status">{message}</p>
        </div>
      </div>
    </section>
  );
}
