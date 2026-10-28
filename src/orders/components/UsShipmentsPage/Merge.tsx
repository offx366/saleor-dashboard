import { Button } from "@saleor/macaw-ui-next";
import { Link2 } from "lucide-react";

import { type MergeHint, mergeOrders } from "./api";
import { type Run } from "./types";
import styles from "./UsShipmentsPage.module.css";
import { orderList, usd } from "./utils";

interface MergeHintsProps {
  hints: MergeHint[] | undefined;
  busy: boolean;
  run: Run;
  className?: string;
}

/** Orders in the box going to one address: merge them into one parcel in a click. */
export const MergeHints = ({ hints, busy, run, className }: MergeHintsProps): JSX.Element | null =>
  hints && hints.length > 0 ? (
    <>
      {hints.map(hint => (
        <div key={hint.orders.join("-")} className={`${styles.mergeHint} ${className ?? ""}`}>
          <span>
            💡 {orderList(hint.orders)} go to one buyer
            {hint.customers.length ? ` (${hint.customers.join(", ")})` : ""}: {hint.reason ?? "the same address"}.
            One parcel saves {usd(hint.saving)}
            {hint.sameAddress === false ? ". Check that the address is the same before merging" : ""}
          </span>
          <Button
            size="small"
            disabled={busy}
            icon={<Link2 size={14} />}
            onClick={() =>
              void run(() => mergeOrders(hint.orders), `${orderList(hint.orders)} merged into one parcel`)
            }
          >
            Merge
          </Button>
        </div>
      ))}
    </>
  ) : null;
