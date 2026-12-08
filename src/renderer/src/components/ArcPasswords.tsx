import { KeyRound } from "lucide-react";
import { useState } from "react";
import { act, useT } from "../use-cairn";
import { Button } from "./Controls";

/** Arc's passwords can't be read by Cairn and Arc stops opening on Dec 22: walk people through exporting them. */
export function ArcPasswords() {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-4 max-w-lg rounded-[16px] bg-surface p-5 ring-1 ring-line">
      <div className="flex items-start gap-3">
        <KeyRound size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden />
        <div className="min-w-0">
          <p className="text-[14px] font-semibold">{t("arcpw.title")}</p>
          <p className="mt-1 text-[13px] text-ink-2">{t("arcpw.body")}</p>
          <ol className="mt-3 list-decimal space-y-1 pl-4 text-[13px] text-ink-2">
            <li>{t("arcpw.step1")}</li>
            <li>{t("arcpw.step2")}</li>
            <li>{t("arcpw.step3")}</li>
          </ol>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button primary onClick={() => void act({ type: "arcPasswords", op: "openArc" })}>{t("arcpw.openArc")}</Button>
            <Button
              onClick={() =>
                void act({ type: "arcPasswords", op: "copy" }).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                })
              }
            >
              {copied ? t("arcpw.copied") : t("arcpw.copy")}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
