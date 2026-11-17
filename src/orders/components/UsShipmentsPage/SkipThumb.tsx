import { RotateCcw, X } from "lucide-react";

import { type BoardLine, type BoardOrder, skipLine } from "./api";
import { PreviewImage } from "./preview";
import { type Run } from "./types";
import styles from "./UsShipmentsPage.module.css";
import { shortName } from "./utils";

interface Props {
  order: BoardOrder;
  line: BoardLine;
  className: string;
  busy: boolean;
  run: Run;
  /** The only item still to send: it cannot be switched off (hold the order instead). */
  last?: boolean;
}

export const toggleSkip = (run: Run, order: BoardOrder, line: BoardLine): Promise<boolean> =>
  run(
    () => skipLine(order.number, line.sku, !line.skipped),
    line.skipped
      ? `#${order.number}: ${shortName(line)} goes again`
      : `#${order.number}: ${shortName(line)} not sent — weight and postage without it, the order total stays`,
  );

/** An item's picture with a × to leave it out of the parcel (↺ brings it back). */
export const SkipThumb = ({
  order,
  line,
  className,
  busy,
  run,
  last = false,
}: Props): JSX.Element => {
  const skipped = Boolean(line.skipped);
  const canToggle = line.shipment === null && (skipped || !last);

  return (
    <span
      className={`${className} ${skipped ? styles.thumbSkipped : ""}`}
      title={
        skipped
          ? `Not sent: ${line.name} × ${line.qty}. ↺ sends it again`
          : `${line.name} × ${line.qty}`
      }
    >
      <PreviewImage src={line.image} alt={line.name} />
      {line.qty > 1 && <span className={styles.qty}>×{line.qty}</span>}
      {skipped && <span className={styles.thumbCross} aria-hidden />}
      {canToggle && (
        <button
          type="button"
          className={`${styles.thumbSkip} ${skipped ? styles.thumbSkipOn : ""}`}
          disabled={busy}
          aria-label={skipped ? `Send ${line.name} again` : `Do not send ${line.name}`}
          title={
            skipped
              ? "Send it again"
              : "Do not send this item: weight and postage without it, no purchase cost; the order total stays"
          }
          onClick={event => {
            event.stopPropagation();
            void toggleSkip(run, order, line);
          }}
        >
          {skipped ? <RotateCcw size={12} strokeWidth={2.5} /> : <X size={12} strokeWidth={3} />}
        </button>
      )}
    </span>
  );
};

/** A left-out item in the item list: crossed out, with a way back. */
export const SkippedRow = ({
  order,
  line,
  busy,
  run,
}: Omit<Props, "className" | "last">): JSX.Element => (
  <div className={`${styles.item} ${styles.itemSkipped}`}>
    <PreviewImage className={styles.itemImage} src={line.image} alt={line.name} />
    <div className={styles.itemText}>
      <span className={styles.itemName}>
        <s>{line.name}</s> <b>× {line.qty}</b>
      </span>
      <span className={styles.meta}>
        Not sent · {line.grams} g out of the parcel · no purchase cost · the order total stays
      </span>
      <div className={styles.itemControls}>
        <button
          type="button"
          className={styles.linkButton}
          disabled={busy}
          onClick={() => void toggleSkip(run, order, line)}
        >
          <RotateCcw size={14} /> Send it again
        </button>
      </div>
    </div>
  </div>
);
