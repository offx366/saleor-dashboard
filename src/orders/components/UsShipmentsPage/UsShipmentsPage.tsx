import { TopNav } from "@dashboard/components/AppLayout/TopNav";
import { DashboardCard } from "@dashboard/components/Card";
import { orderUrl } from "@dashboard/orders/urls";
import { Button, Input, Skeleton, Text } from "@saleor/macaw-ui-next";
import { ChevronDown, ChevronRight, RefreshCw } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";

import {
  type Board,
  type BoardOrder,
  createShipment,
  deleteShipment,
  fetchBoard,
  HOLD,
  type LineChange,
  ROUTE_IDS,
  ROUTE_NAMES,
  type RouteBox,
  type RouteChoice,
  type RouteId,
  type Shipment,
  updateOrder,
  updateShipment,
} from "./api";
import styles from "./UsShipmentsPage.module.css";
import {
  describeSplit,
  kg,
  lineChanges,
  lineTags,
  marginLabel,
  marginTone,
  selectionTotals,
  shortName,
  splitChanges,
  usd,
} from "./utils";

const AUTO = "AUTO";
const UK_BOX_VALUE_CAP = 700;

type Run = (action: () => Promise<Board>, done?: string) => Promise<boolean>;

interface RouteSelectProps {
  order: BoardOrder;
  disabled: boolean;
  onChange: (choice: RouteChoice | null) => void;
}

const RouteSelect = ({ order, disabled, onChange }: RouteSelectProps): JSX.Element => {
  const current = order.override ?? AUTO;
  const autoName =
    order.auto && order.route && order.route in ROUTE_NAMES
      ? ` · ${ROUTE_NAMES[order.route as RouteId]}`
      : "";

  return (
    <select
      className={styles.select}
      aria-label={`Route of order #${order.number}`}
      value={current}
      disabled={disabled}
      onChange={event =>
        onChange(event.target.value === AUTO ? null : (event.target.value as RouteChoice))
      }
    >
      <option value={AUTO}>Auto{autoName}</option>
      {ROUTE_IDS.map(route => (
        <option key={route} value={route}>
          {ROUTE_NAMES[route]}
        </option>
      ))}
      <option value={HOLD}>Not shipping now</option>
    </select>
  );
};

interface OrderRowProps {
  order: BoardOrder;
  busy: boolean;
  run: Run;
  selectable?: boolean;
  selected?: boolean;
  onSelect?: (checked: boolean) => void;
  extra?: ReactNode;
}

const OrderRow = ({
  order,
  busy,
  run,
  selectable,
  selected,
  onSelect,
  extra,
}: OrderRowProps): JSX.Element => {
  const [open, setOpen] = useState(order.status === "hand");
  const unit = order.unit;
  const waitingLines = order.lines.filter(line => line.status === "waiting" && line.shipment === null);
  const changeLine = (sku: string, change: Partial<Omit<LineChange, "sku">>): void => {
    void run(() => updateOrder({ orderNumber: order.number, lines: lineChanges(order, sku, change) }));
  };

  return (
    <div className={styles.order}>
      <div className={styles.orderHead}>
        {selectable ? (
          <input
            type="checkbox"
            aria-label={`Put order #${order.number} in this box`}
            checked={Boolean(selected)}
            disabled={busy}
            onChange={event => onSelect?.(event.target.checked)}
          />
        ) : (
          <span />
        )}
        <button
          type="button"
          className={styles.expand}
          aria-expanded={open}
          onClick={() => setOpen(value => !value)}
        >
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>
        <div className={styles.orderMain}>
          <Text size={3} fontWeight="bold">
            <Link to={orderUrl(order.orderId)}>#{order.number}</Link>
            {order.store === "books" ? " · books" : ""}
          </Text>
          <Text size={2} color="default2">
            {order.customer || "—"} · {kg(unit?.parcel_grams ?? order.parcelGrams)}
            {unit ? ` · post ${usd(unit.cost)}` : ""}
            {unit && order.units.length > 1 ? " (part of a split order)" : ""}
          </Text>
          {waitingLines.length > 0 && (
            <Text size={2} color="warning1">
              Waiting: {waitingLines.map(line => `${shortName(line)}${line.eta ? ` (${line.eta})` : ""}`).join(", ")}
            </Text>
          )}
          {order.notes.map(note => (
            <Text key={note} size={2} color="warning1">
              {note}
            </Text>
          ))}
          {!order.auto && order.warning && (
            <Text size={2} color="warning1">
              Against the rule: {order.warning}
            </Text>
          )}
        </div>
        <Text size={2} color={marginTone(order.margin)} className={styles.margin}>
          {marginLabel(order)}
        </Text>
        <RouteSelect
          order={order}
          disabled={busy}
          onChange={choice => void run(() => updateOrder({ orderNumber: order.number, route: choice }))}
        />
      </div>
      {extra}
      {open && (
        <div className={styles.lines}>
          {order.lines.map(line => (
            <div key={line.sku} className={styles.line}>
              <div className={styles.lineName}>
                <Text size={2}>
                  {line.name} × {line.qty}
                </Text>
                <Text size={1} color="default2">
                  {lineTags(line).join(" · ")} · {line.grams} g
                  {line.shipment !== null ? ` · sent in box #${line.shipment}` : ""}
                </Text>
              </div>
              {line.shipment === null && (
                <>
                  <select
                    className={styles.select}
                    aria-label="Goods"
                    value={line.status}
                    disabled={busy}
                    onChange={event =>
                      changeLine(line.sku, {
                        status: event.target.value as "ready" | "waiting",
                        eta: event.target.value === "ready" ? null : line.eta,
                      })
                    }
                  >
                    <option value="ready">In hand</option>
                    <option value="waiting">Not arrived yet</option>
                  </select>
                  <input
                    type="date"
                    className={styles.date}
                    aria-label="Expected"
                    value={line.eta ?? ""}
                    disabled={busy || line.status !== "waiting"}
                    onChange={event => changeLine(line.sku, { eta: event.target.value || null })}
                  />
                  <select
                    className={styles.select}
                    aria-label="Route of this item"
                    value={line.route ?? AUTO}
                    disabled={busy}
                    onChange={event =>
                      changeLine(line.sku, {
                        route: event.target.value === AUTO ? null : (event.target.value as RouteId),
                      })
                    }
                  >
                    <option value={AUTO}>With the order</option>
                    {ROUTE_IDS.map(route => (
                      <option key={route} value={route}>
                        {ROUTE_NAMES[route]}
                      </option>
                    ))}
                  </select>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

interface RouteColumnProps {
  box: RouteBox;
  busy: boolean;
  run: Run;
}

const RouteColumn = ({ box, busy, run }: RouteColumnProps): JSX.Element => {
  const [picked, setSelected] = useState<Set<number>>(new Set());
  const [shipping, setShipping] = useState(false);
  const [tracking, setTracking] = useState("");
  const [note, setNote] = useState("");
  // Orders that left the ready list (sent, moved, waiting again) drop out of the selection.
  const selected = new Set(box.ready.map(order => order.number).filter(number => picked.has(number)));
  const totals = selectionTotals(box.ready, selected);
  const overCap =
    box.route === "UK_box" &&
    totals.goodsUsd > UK_BOX_VALUE_CAP &&
    box.ready.some(order => selected.has(order.number) && order.store !== "books");

  const ship = async (): Promise<void> => {
    const ok = await run(
      () =>
        createShipment({
          route: box.route,
          orderNumbers: Array.from(selected),
          tracking,
          note,
        }),
      `Box sent: ${totals.orders} order(s) via ${ROUTE_NAMES[box.route]}`,
    );

    if (ok) {
      setSelected(new Set());
      setShipping(false);
      setTracking("");
      setNote("");
    }
  };

  return (
    <DashboardCard className={styles.column}>
      <DashboardCard.Header>
        <DashboardCard.Title>{ROUTE_NAMES[box.route]}</DashboardCard.Title>
      </DashboardCard.Header>
      <DashboardCard.Content>
        <Text size={2} color="default2">
          {box.ready.length} ready · {kg(box.boxGrams)} · goods {usd(box.goodsUsd)} · post ≈ {usd(box.estCostUsd)}
          {box.cdekBoxes ? ` · ${box.cdekBoxes} CDEK box(es)` : ""}
        </Text>
        {box.valueWarning && (
          <Text size={2} color="warning1">
            {box.valueWarning}
          </Text>
        )}
        {box.ready.length > 0 && (
          <div className={styles.toolbar}>
            <label className={styles.checkLabel}>
              <input
                type="checkbox"
                checked={selected.size === box.ready.length}
                disabled={busy}
                onChange={event =>
                  setSelected(
                    event.target.checked ? new Set(box.ready.map(order => order.number)) : new Set(),
                  )
                }
              />
              <Text size={2}>All ready</Text>
            </label>
            <Button
              variant="secondary"
              size="small"
              disabled={busy || selected.size === 0}
              onClick={() => setShipping(value => !value)}
            >
              Send selected ({selected.size})
            </Button>
          </div>
        )}
        {selected.size > 0 && (
          <Text size={2} color={overCap ? "warning1" : "default2"}>
            Selected: {totals.orders} order(s) · {kg(totals.grams)} · goods {usd(totals.goodsUsd)}
            {overCap ? ` · over the $${UK_BOX_VALUE_CAP} UK box limit` : ""}
          </Text>
        )}
        {shipping && selected.size > 0 && (
          <div className={styles.shipForm}>
            <Input
              name={`tracking-${box.route}`}
              label="Tracking of the box (optional)"
              value={tracking}
              maxLength={100}
              onChange={event => setTracking(event.target.value)}
            />
            <Input
              name={`note-${box.route}`}
              label="Note (optional)"
              value={note}
              maxLength={500}
              onChange={event => setNote(event.target.value)}
            />
            <Button disabled={busy} onClick={() => void ship()}>
              Mark {totals.orders} order(s) as sent in one box
            </Button>
          </div>
        )}
        <div className={styles.list}>
          {box.ready.map(order => (
            <OrderRow
              key={`${order.number}-${box.route}`}
              order={order}
              busy={busy}
              run={run}
              selectable
              selected={selected.has(order.number)}
              onSelect={checked =>
                setSelected(current => {
                  const next = new Set(current);

                  if (checked) {
                    next.add(order.number);
                  } else {
                    next.delete(order.number);
                  }

                  return next;
                })
              }
            />
          ))}
        </div>
        {box.waiting.length > 0 && (
          <>
            <Text size={2} fontWeight="bold" className={styles.subhead}>
              Waiting for goods ({box.waiting.length})
            </Text>
            <div className={styles.list}>
              {box.waiting.map(order => (
                <OrderRow key={`${order.number}-${box.route}-w`} order={order} busy={busy} run={run} />
              ))}
            </div>
          </>
        )}
        {box.ready.length === 0 && box.waiting.length === 0 && (
          <Text size={2} color="default2">
            Nothing for this route.
          </Text>
        )}
      </DashboardCard.Content>
    </DashboardCard>
  );
};

interface ShipmentRowProps {
  shipment: Shipment;
  busy: boolean;
  run: Run;
}

const ShipmentRow = ({ shipment, busy, run }: ShipmentRowProps): JSX.Element => {
  const [actual, setActual] = useState(
    shipment.actualCostUsd !== null ? String(shipment.actualCostUsd) : "",
  );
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
            className={styles.smallInput}
            aria-label="Real cost, USD"
            placeholder="real $"
            inputMode="decimal"
            value={actual}
            disabled={busy}
            onChange={event => setActual(event.target.value)}
          />
          <input
            className={styles.smallInput}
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

export const UsShipmentsPage = (): JSX.Element => {
  const [board, setBoard] = useState<Board | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);

    try {
      setBoard(await fetchBoard());
      setMessage(null);
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : String(error) });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(
    function loadBoard() {
      void load();
    },
    [load],
  );

  const run: Run = async (action, done) => {
    setBusy(true);
    setMessage(null);

    try {
      setBoard(await action());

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

  const columns = (board?.routes ?? []).filter(
    box => box.route !== "KZ_single" || box.ready.length > 0 || box.waiting.length > 0,
  );
  const openCount = (board?.routes ?? []).reduce((sum, box) => sum + box.ready.length + box.waiting.length, 0);

  return (
    <>
      <TopNav title="US shipments">
        <Button
          variant="secondary"
          disabled={loading || busy}
          onClick={() => void load()}
          icon={<RefreshCw size={16} />}
        >
          Refresh
        </Button>
      </TopNav>
      <div className={styles.page}>
        <Text size={2} color="default2">
          Unshipped US orders laid out by route. Automatic routes: medicines, drops and dry supplements via
          Kazakhstan; liquids, cosmetics and orthoses via the UK; books via Armenia. Change a route per order
          or per item, mark goods that have not arrived, then tick the orders you pack and mark the box as
          sent: their postage is frozen and the open box is recalculated.
        </Text>
        {message && (
          <Text size={2} color={message.ok ? "success1" : "critical1"}>
            {message.text}
          </Text>
        )}
        {loading && !board && <Skeleton />}
        {board && (
          <>
            <Text size={2} color="default2">
              {openCount} order part(s) in open boxes · {board.hand.length} to decide · {board.held.length} on hold
              {busy ? " · saving…" : ""}
            </Text>
            <div className={styles.columns}>
              {columns.map(box => (
                <RouteColumn key={box.route} box={box} busy={busy} run={run} />
              ))}
            </div>

            {board.hand.length > 0 && (
              <DashboardCard>
                <DashboardCard.Header>
                  <DashboardCard.Title>Decide by hand ({board.hand.length})</DashboardCard.Title>
                </DashboardCard.Header>
                <DashboardCard.Content>
                  <Text size={2} color="default2">
                    No single route fits these orders: flammable goods, or tablets together with a liquid.
                    Split them by item, pick a route, or hold them.
                  </Text>
                  <div className={styles.list}>
                    {board.hand.map(order => (
                      <OrderRow
                        key={order.number}
                        order={order}
                        busy={busy}
                        run={run}
                        extra={
                          order.splitSuggestion &&
                          Object.values(order.splitSuggestion).every(Boolean) ? (
                            <div className={styles.inline}>
                              <Text size={2}>Suggested: {describeSplit(order, ROUTE_NAMES)}</Text>
                              <Button
                                variant="secondary"
                                size="small"
                                disabled={busy}
                                onClick={() =>
                                  void run(
                                    () => updateOrder({ orderNumber: order.number, lines: splitChanges(order) }),
                                    `#${order.number} split`,
                                  )
                                }
                              >
                                Apply split
                              </Button>
                            </div>
                          ) : null
                        }
                      />
                    ))}
                  </div>
                </DashboardCard.Content>
              </DashboardCard>
            )}

            {board.held.length > 0 && (
              <DashboardCard>
                <DashboardCard.Header>
                  <DashboardCard.Title>Not shipping now ({board.held.length})</DashboardCard.Title>
                </DashboardCard.Header>
                <DashboardCard.Content>
                  <div className={styles.list}>
                    {board.held.map(order => (
                      <OrderRow key={order.number} order={order} busy={busy} run={run} />
                    ))}
                  </div>
                </DashboardCard.Content>
              </DashboardCard>
            )}

            <DashboardCard>
              <DashboardCard.Header>
                <DashboardCard.Title>Sent boxes</DashboardCard.Title>
              </DashboardCard.Header>
              <DashboardCard.Content>
                {board.shipments.length === 0 ? (
                  <Text size={2} color="default2">
                    No boxes sent yet. Tick orders in a route above and press “Send selected”.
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
                        {board.shipments.map(shipment => (
                          <ShipmentRow key={shipment.id} shipment={shipment} busy={busy} run={run} />
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </DashboardCard.Content>
            </DashboardCard>
          </>
        )}
      </div>
    </>
  );
};
