import { DashboardCard } from "@dashboard/components/Card";
import { orderProcurementUrl } from "@dashboard/orders/urls";
import { Button, Skeleton } from "@saleor/macaw-ui-next";
import { Plus, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { fetchOrder, type ProcOrder, type Purchase, savePurchase, type View } from "./api";
import { type Act, OrderBlock } from "./Lines";
import styles from "./Procurement.module.css";
import { emptyPurchase, PurchaseEditor } from "./PurchaseEditor";

/** The order page's procurement: each line's buying status, set automatically or by hand. */
export const OrderProcurementCard = ({ orderId }: { orderId: string }): JSX.Element | null => {
  const [order, setOrder] = useState<ProcOrder | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [editing, setEditing] = useState<Purchase | null>(null);

  const load = useCallback(async () => {
    try {
      setOrder(await fetchOrder(orderId));
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : String(error) });
    }
  }, [orderId]);

  useEffect(
    function loadOrderProcurement() {
      void load();
    },
    [load],
  );

  const act: Act = async (action, done) => {
    setBusy(true);
    setMessage(null);

    try {
      setOrder((await action()) as ProcOrder);

      if (done) {
        setMessage({ ok: true, text: done });
      }

      return true;
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : String(error) });

      return false;
    } finally {
      setBusy(false);
    }
  };

  if (order && order.lines.length === 0) {
    return null;
  }

  const where: View | null = order ? { view: "order", orderNumber: order.number } : null;
  const notInHand = order ? order.lines.filter(line => line.status !== "in_hand") : [];

  return (
    <DashboardCard data-test-id="order-procurement">
      <DashboardCard.Header>
        <DashboardCard.Title>Procurement</DashboardCard.Title>
        <DashboardCard.Toolbar>
          <Button
            variant="secondary"
            size="small"
            disabled={busy || !order}
            onClick={() =>
              setEditing(
                emptyPurchase(
                  (notInHand.length ? notInHand : order?.lines ?? []).map(line => ({
                    name: line.name,
                    sourceSku: line.sourceSku,
                    qty: Math.max(1, line.qty - line.covered),
                    price: null,
                    status: null,
                    allocTo: [{ orderNumber: line.orderNumber, sku: line.sku, qty: Math.max(1, line.qty - line.covered) }],
                  })),
                ),
              )
            }
            icon={<Plus size={14} />}
          >
            Add purchase
          </Button>
          <Button variant="secondary" size="small" disabled={busy} onClick={() => void load()} icon={<RefreshCw size={14} />} />
        </DashboardCard.Toolbar>
      </DashboardCard.Header>
      <DashboardCard.Content>
        <div className={styles.group}>
          {message && <div className={message.ok ? styles.ok : styles.error}>{message.text}</div>}
          {editing && where && (
            <PurchaseEditor
              initial={editing}
              busy={busy}
              onCancel={() => setEditing(null)}
              onSave={(purchase, origin) =>
                void act(() => savePurchase(where, purchase, origin), "Purchase saved").then(ok => {
                  if (ok) {
                    setEditing(null);
                  }
                })
              }
            />
          )}
          {!order || !where ? (
            <Skeleton />
          ) : (
            <OrderBlock order={order} where={where} busy={busy} act={act} showHead={false} />
          )}
          <Link className={styles.hint} to={orderProcurementUrl()}>
            All procurement →
          </Link>
        </div>
      </DashboardCard.Content>
    </DashboardCard>
  );
};
