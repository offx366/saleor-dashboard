import { Lightbulb } from "lucide-react";

import styles from "./UsShipmentsPage.module.css";
import { usd } from "./utils";

interface HintsToggleProps {
  count: number;
  best: number;
  open: boolean;
  onToggle: () => void;
}

/** With hints switched off: one small chip per box saying how much there is to save, opening them for that box. */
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
      <Lightbulb size={13} /> {count} way{count > 1 ? "s" : ""} to save{best > 0 ? ` · up to −${usd(best)}` : ""}
    </button>
  ) : null;
