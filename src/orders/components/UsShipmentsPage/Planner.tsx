import { Button } from "@saleor/macaw-ui-next";

import { type AutoProposal, ROUTE_NAMES } from "./api";
import styles from "./UsShipmentsPage.module.css";
import { kg, usd, usd0 } from "./utils";

interface ProposalPanelProps {
  proposal: AutoProposal;
  keepHandRoutes: boolean;
  busy: boolean;
  onKeepHandRoutes: (keep: boolean) => void;
  includeWaiting: boolean;
  onIncludeWaiting: (include: boolean) => void;
  onApply: () => void;
  onCancel: () => void;
}

/** What the automatic distribution would do, before anything changes. */
export const ProposalPanel = ({
  proposal,
  keepHandRoutes,
  busy,
  onKeepHandRoutes,
  includeWaiting,
  onIncludeWaiting,
  onApply,
  onCancel,
}: ProposalPanelProps): JSX.Element => (
  <div className={styles.planner}>
    <div className={styles.plannerHead}>
      <span className={styles.boxName}>Automatic distribution</span>
      <span className={styles.hint}>
        {proposal.orders} order(s) in {proposal.boxes.length} box(es) · postage {usd(proposal.postUsd)}
        {proposal.savingUsd > 0.5 ? ` · ${usd(proposal.savingUsd)} less than following the rules` : ""}
        {proposal.waitingOrders ? ` · ${proposal.waitingOrders} of them still waiting for goods` : ""}
      </span>
    </div>
    <label className={styles.checkLabel}>
      <input
        type="checkbox"
        checked={includeWaiting}
        disabled={busy}
        onChange={event => onIncludeWaiting(event.target.checked)}
      />
      Plan orders still waiting for goods too (ordered, at the pickup point, not bought yet)
    </label>
    <label className={styles.checkLabel}>
      <input
        type="checkbox"
        checked={keepHandRoutes}
        disabled={busy}
        onChange={event => onKeepHandRoutes(event.target.checked)}
      />
      Keep the routes I picked by hand
    </label>
    <div className={styles.proposalBoxes}>
      {proposal.boxes.map((box, index) => (
        <div key={`${box.route}-${index}`} className={styles.proposalBox}>
          <b>{ROUTE_NAMES[box.route]}</b>
          <span>
            {box.orders.length} order(s) · {kg(box.grams)} · goods {usd0(box.goodsUsd)}
          </span>
          <span>
            post <b>{usd(box.postUsd)}</b> · {usd(box.postUsd / Math.max(1, box.orders.length))} each
          </span>
          {box.waiting && box.waiting.length > 0 && (
            <span className={styles.warn}>
              {box.waiting.length === box.orders.length
                ? "every order still waits for goods"
                : `${box.waiting.length} still waiting for goods`}
            </span>
          )}
        </div>
      ))}
    </div>
    {proposal.routeChanges.length > 0 && (
      <div className={styles.meta}>
        Route changes:{" "}
        {proposal.routeChanges
          .map(change => `#${change.orderNumber} ${ROUTE_NAMES[change.from]} → ${ROUTE_NAMES[change.to]}`)
          .join(" · ")}
      </div>
    )}
    <div className={styles.hint}>
      Applying replaces the boxes being packed with these ones and saves the route changes. A box with orders
      still waiting for goods can leave once they are in hand, or send the ones in hand first. Orders to decide by
      hand or not shipping now are left out.
    </div>
    <div className={styles.boxActions}>
      <Button disabled={busy} onClick={onApply}>
        Apply
      </Button>
      <Button variant="secondary" disabled={busy} onClick={onCancel}>
        Cancel
      </Button>
    </div>
  </div>
);

interface ResetPanelProps {
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ResetPanel = ({ busy, onConfirm, onCancel }: ResetPanelProps): JSX.Element => (
  <div className={styles.planner}>
    <span className={styles.boxName}>Reset to the start</span>
    <div className={styles.meta}>
      Clears every box being packed and puts every order back on its automatic route: routes picked by hand and
      items split to other routes are undone. “Not shipping now”, parcel weights, “not arrived yet” marks and
      boxes already sent stay as they are.
    </div>
    <div className={styles.boxActions}>
      <Button variant="error" disabled={busy} onClick={onConfirm}>
        Reset
      </Button>
      <Button variant="secondary" disabled={busy} onClick={onCancel}>
        Cancel
      </Button>
    </div>
  </div>
);
