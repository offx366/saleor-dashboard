import { Lightbulb } from "lucide-react";

import styles from "./UsShipmentsPage.module.css";
import { usd } from "./utils";

interface HintsToggleProps {
  count: number;
  best: number;
  open: boolean;
  onToggle: () => void;
}

/** With hints switched off: open the packing options and show any reduction in total delivery cost. */
export const HintsChip = ({ count, best, open, onToggle }: HintsToggleProps): JSX.Element | null =>
  count > 0 ? (
    <button
      type="button"
      className={styles.hintsChip}
      aria-expanded={open}
      onClick={event => {
        event.stopPropagation();
        onToggle();
      }}
      title={open ? "Hide the hints of this box" : "Show the hints of this box"}
    >
      <Lightbulb size={13} /> Packing options ({count}){best > 0 ? ` · up to ${usd(best)} less total` : ""}
    </button>
  ) : null;
