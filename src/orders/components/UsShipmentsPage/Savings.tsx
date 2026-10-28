import { Button } from "@saleor/macaw-ui-next";
import { ArrowRightLeft, Plus, Scissors } from "lucide-react";

import { type PackingAdvice, ROUTE_NAMES, type RouteId } from "./api";
import styles from "./UsShipmentsPage.module.css";
import { kg, usd } from "./utils";

interface PackingHintsProps {
  advice: PackingAdvice | null | undefined;
  route: RouteId;
  busy: boolean;
  onMove: (move: PackingAdvice["moves"][number]) => void;
  onAdd: (order: number) => void;
  onSplit: (groups: number[][]) => void;
}

/** Every way to pack a box cheaper, biggest saving first, each with the button that does it. */
export const PackingHints = ({ advice, route, busy, onMove, onAdd, onSplit }: PackingHintsProps): JSX.Element | null => {
  if (!advice) {
    return null;
  }

  const { moves, adds, split, tier } = advice;

  if (!moves.length && !adds.length && !split && !tier) {
    return null;
  }

  return (
    <div className={styles.packingHints}>
      {split?.parts && (
        <div className={styles.adviceSplit}>
          <span>💡 −{usd(split.saving)}: {split.text}</span>
          <Button
            size="small"
            disabled={busy}
            icon={<Scissors size={14} />}
            onClick={() => onSplit(split.parts?.map(part => part.orders) ?? [])}
          >
            Split into {split.parts.length} boxes
          </Button>
        </div>
      )}
      {moves.map(move => (
        <div key={`move-${move.order}`} className={styles.adviceSplit}>
          <span>
            💡 −{usd(move.saving)}: send #{move.order} ({kg(move.grams)}) in {move.toName} instead of this box. Both
            boxes priced again with every fee
            {move.route !== route ? `; the order moves to ${ROUTE_NAMES[move.route]}` : ""}.
          </span>
          <Button size="small" disabled={busy} icon={<ArrowRightLeft size={14} />} onClick={() => onMove(move)}>
            Move #{move.order}
          </Button>
        </div>
      ))}
      {adds.map(add => (
        <div key={`add-${add.order}`} className={styles.adviceSplit}>
          <span>
            💡 #{add.order} ({add.customer ? `${add.customer}, ` : ""}
            {kg(add.grams)}) is ready and not packed: in this box it adds only {usd(add.extraUsd)}, and postage per order
            drops from {usd(add.perOrderNow)} to {usd(add.perOrderAfter)}.
          </span>
          <Button size="small" disabled={busy} icon={<Plus size={14} />} onClick={() => onAdd(add.order)}>
            Add #{add.order}
          </Button>
        </div>
      ))}
      {tier && (
        <div className={styles.tierHint}>
          {kg(tier.overGrams)} over the {kg(tier.stepGrams)} price step: take out ~{tier.overGrams} g
          {tier.orders?.length
            ? ` (e.g. ${tier.orders.map(item => `#${item.order}, ${kg(item.grams)}`).join(" or ")})`
            : ""}{" "}
          and send it in the next box to save ≈ {usd(tier.savingUsd)}
        </div>
      )}
    </div>
  );
};
