import { Button } from "@saleor/macaw-ui-next";
import { RotateCcw, X } from "lucide-react";
import { useEffect, useState } from "react";

import { fetchPrompt, type PromptInfo, restorePrompt, savePrompt, type Shop, SHOP_NAMES } from "./api";
import styles from "./SupportInbox.module.css";
import { formatAt } from "./utils";

/** The owner's reply prompt per shop: Terra and Hermes get it with the conversation and the order facts. */
export const PromptDialog = ({ onClose }: { onClose: () => void }): JSX.Element => {
  const [shop, setShop] = useState<Shop>("ghw");
  const [info, setInfo] = useState<PromptInfo | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(function loadThePromptOfTheShop() {
    let alive = true;

    setInfo(null);
    setMessage(null);
    fetchPrompt(shop)
      .then(result => {
        if (alive) {
          setInfo(result);
          setText(result.prompt);
        }
      })
      .catch(reason => alive && setMessage({ ok: false, text: String(reason.message ?? reason) }));

    return () => {
      alive = false;
    };
  }, [shop]);

  useEffect(function closeOnEscape() {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const run = async (action: () => Promise<PromptInfo>, done: string): Promise<void> => {
    setBusy(true);
    setMessage(null);

    try {
      const result = await action();

      setInfo(result);
      setText(result.prompt);
      setMessage({ ok: true, text: done });
    } catch (reason) {
      setMessage({ ok: false, text: reason instanceof Error ? reason.message : String(reason) });
    } finally {
      setBusy(false);
    }
  };

  const dirty = info !== null && text.trim() !== info.prompt.trim();

  return (
    <div
      className={styles.overlay}
      role="presentation"
      onMouseDown={event => event.target === event.currentTarget && onClose()}
    >
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="support-prompt-title">
        <div className={styles.row}>
          <h2 id="support-prompt-title" className={styles.panelTitle}>
            AI reply prompt
          </h2>
          <span className={styles.spacer} />
          <div className={styles.tabs}>
            {(Object.keys(SHOP_NAMES) as Shop[]).map(key => (
              <button
                key={key}
                type="button"
                className={`${styles.tab} ${shop === key ? styles.tabOn : ""}`}
                onClick={() => setShop(key)}
              >
                {SHOP_NAMES[key]}
              </button>
            ))}
          </div>
          <Button variant="tertiary" onClick={onClose} icon={<X size={16} />} aria-label="Close" />
        </div>
        <div className={styles.hint}>
          GPT-6.1 Terra and Hermes read this text together with the whole conversation and the real order data: items,
          payment, shipping, tracking and buying status. How a parcel travels (hub, box) is shown to them as internal
          and stays out of the reply. Every saved version is kept.
        </div>
        {message && <div className={message.ok ? styles.ok : styles.error}>{message.text}</div>}
        <textarea
          className={`${styles.textarea} ${styles.promptText}`}
          aria-label={`Reply prompt for ${SHOP_NAMES[shop]}`}
          value={text}
          disabled={!info || busy}
          onChange={event => setText(event.target.value)}
        />
        <div className={styles.row}>
          <span className={styles.hint}>
            {info?.custom ? `Your version, saved ${formatAt(info.versions[0]?.at)}` : "The default prompt"}
          </span>
          <span className={styles.spacer} />
          {info?.custom && (
            <Button
              variant="secondary"
              disabled={busy}
              icon={<RotateCcw size={16} />}
              onClick={() => void run(() => savePrompt(shop, info.default), "Default prompt restored")}
            >
              Back to default
            </Button>
          )}
          <Button
            variant="primary"
            disabled={busy || !dirty || text.trim().length < 20}
            onClick={() => void run(() => savePrompt(shop, text), "Prompt saved. New drafts use it.")}
          >
            Save prompt
          </Button>
        </div>
        {info && info.versions.length > 1 && (
          <div className={styles.row}>
            <span className={styles.hint}>Earlier versions:</span>
            {info.versions.slice(1, 6).map(version => (
              <button
                key={version.id}
                type="button"
                className={styles.linkButton}
                disabled={busy}
                onClick={() => void run(() => restorePrompt(shop, version.id), "That version is back")}
              >
                {formatAt(version.at)}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
