import { useState } from "react";
import { act, useApp, useT } from "../use-cairn";
import { BrandMark } from "./BrandMark";

/** What you see with no tab open: a calm place to start, and the one shortcut worth knowing. */
export function StartPage() {
  const { setup, platform } = useApp();
  const t = useT();
  const [text, setText] = useState("");
  const key = platform === "darwin" ? "⌘T" : "Ctrl+T";
  return (
    <div className="drag grid h-full place-items-center p-8">
      <div className="no-drag flex w-full max-w-md flex-col items-center text-center">
        <BrandMark size={44} />
        <h1 className="mt-4 font-display text-[34px] font-semibold tracking-[-0.02em]">{t("start.title")}</h1>
        {setup.behavior.newTab === "start-page" ? (
          <form
            className="mt-6 w-full"
            onSubmit={(e) => {
              e.preventDefault();
              if (text.trim()) void act({ type: "open", input: text, where: "new" });
              setText("");
            }}
          >
            <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={t("command.placeholder")} className="h-12 w-full rounded-c bg-hover px-4 text-[15px] outline-none focus:ring-2 focus:ring-accent" />
          </form>
        ) : (
          <button type="button" onClick={() => void act({ type: "command", mode: "new" })} className="press mt-3 text-ink-2 hover:text-ink">
            {t("start.hint", { key })}
          </button>
        )}
      </div>
    </div>
  );
}
