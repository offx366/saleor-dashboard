import { Button, Text } from "@saleor/macaw-ui-next";
import { useState } from "react";

import { deleteShipment, ROUTE_NAMES, type Shipment, updateShipment } from "./api";
import { type Run } from "./types";
import styles from "./UsShipmentsPage.module.css";
import { kg, usd } from "./utils";

interface ShipmentRowProps {
  shipment: Shipment;
  busy: boolean;
  run: Run;
}

const ShipmentRow = ({ shipment, busy, run }: ShipmentRowProps): JSX.Element => {
  const [actual, setActual] = useState(shipment.actualCostUsd !== null ? String(shipment.actualCostUsd) : "");
  const [tracking, setTracking] = useState(shipment.tracking ?? "");
  const [confirmUndo, setConfirmUndo] = useState(false);

  return (
    <tr>
      <td>
        <Text size={2}>#{shipment.id}</Text>
      </td>
      <td>
        <Text size={2}>{new Date(shipment.shippedAt).toLocaleDateString("en-GB")}</Text>
      </td>
      <td>
        <Text size={2}>{ROUTE_NAMES[shipment.route] ?? shipment.label}</Text>
      </td>
      <td>
        <Text size={2}>{shipment.orders.map(number => `#${number}`).join(", ")}</Text>
      </td>
      <td>
        <Text size={2}>{shipment.boxGrams ? kg(shipment.boxGrams) : "—"}</Text>
      </td>
      <td>
        <Text size={2}>{usd(shipment.estCostUsd)}</Text>
      </td>
      <td>
        <div className={styles.inline}>
          <input
            className={styles.select}
            aria-label="Real cost, USD"
            placeholder="real $"
            inputMode="decimal"
            value={actual}
            disabled={busy}
            onChange={event => setActual(event.target.value)}
          />
          <input
            className={styles.select}
            aria-label="Tracking"
            placeholder="tracking"
            value={tracking}
            disabled={busy}
            onChange={event => setTracking(event.target.value)}
          />
          <Button
            variant="secondary"
            size="small"
            disabled={busy}
            onClick={() =>
              void run(
                () =>
                  updateShipment({
                    id: shipment.id,
                    tracking,
                    actualCostUsd: actual.trim() ? Number(actual.replace(",", ".")) : null,
                  }),
                `Box #${shipment.id} saved`,
              )
            }
          >
            Save
          </Button>
        </div>
      </td>
      <td>
        {confirmUndo ? (
          <div className={styles.inline}>
            <Button
              variant="error"
              size="small"
              disabled={busy}
              onClick={() => void run(() => deleteShipment(shipment.id), `Box #${shipment.id} undone`)}
            >
              Undo box
            </Button>
            <Button variant="secondary" size="small" onClick={() => setConfirmUndo(false)}>
              Keep
            </Button>
          </div>
        ) : (
          <Button variant="secondary" size="small" disabled={busy} onClick={() => setConfirmUndo(true)}>
            Undo…
          </Button>
        )}
      </td>
    </tr>
  );
};

interface SentBoxesProps {
  shipments: Shipment[];
  busy: boolean;
  run: Run;
}

export const SentBoxes = ({ shipments, busy, run }: SentBoxesProps): JSX.Element =>
  shipments.length === 0 ? (
    <Text size={2} color="default2">
      No boxes sent yet. Put orders in a box above and press “Send box…”.
    </Text>
  ) : (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Box</th>
            <th>Sent</th>
            <th>Route</th>
            <th>Orders</th>
            <th>Weight</th>
            <th>Estimate</th>
            <th>Real cost · tracking</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {shipments.map(shipment => (
            <ShipmentRow key={shipment.id} shipment={shipment} busy={busy} run={run} />
          ))}
        </tbody>
      </table>
    </div>
  );
