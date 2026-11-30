import { DashboardCard } from "@dashboard/components/Card";
import { Button, Input, Skeleton, Text } from "@saleor/macaw-ui-next";
import { RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useIntl } from "react-intl";

import { MARGIN_TARGET, MARGIN_THIN } from "../OrderListDatagrid/margin";
import {
  COST_CURRENCIES,
  type CostCurrency,
  type Dest,
  type EconomicsLine,
  fetchOrderEconomics,
  HOLD,
  type LineUpdate,
  type OrderEconomicsDetail,
  type RouteChoice,
  saveOrderEconomics,
} from "./api";
import {
  describeBox,
  describeCatalogCost,
  formatPercent,
  formatUsd,
  toUsd,
} from "./format";
import { messages } from "./messages";
import styles from "./OrderEconomicsCard.module.css";

interface OrderEconomicsCardProps {
  orderId: string;
  refreshTrigger?: number;
}

type LineDraft = Omit<LineUpdate, "sku">;

const AUTO = "auto";

const draftFromLine = (line: EconomicsLine): LineDraft => ({
  amount: line.manual ? String(line.manual.amount) : "",
  currency: line.manual?.currency ?? "BYN",
  boughtAs: line.manual?.boughtAs ?? "",
});

const marginColor = (margin: number | null): "success1" | "warning1" | "critical1" | "default1" => {
  if (margin === null) {
    return "default1";
  }

  return margin >= MARGIN_TARGET ? "success1" : margin >= MARGIN_THIN ? "warning1" : "critical1";
};

export const OrderEconomicsCard = ({
  orderId,
  refreshTrigger = 0,
}: OrderEconomicsCardProps): JSX.Element => {
  const intl = useIntl();
  const [order, setOrder] = useState<OrderEconomicsDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [lineDrafts, setLineDrafts] = useState<Record<string, LineDraft>>({});
  const [route, setRoute] = useState<string>(AUTO);
  const [parcelGrams, setParcelGrams] = useState("");
  const [dest, setDest] = useState<string>(AUTO);
  const [saving, setSaving] = useState(false);
  const [saveResult, setSaveResult] = useState<{ ok: boolean; text: string } | null>(null);
  const reqSeqRef = useRef(0);

  const applyOrder = useCallback((next: OrderEconomicsDetail | null): void => {
    setOrder(next);
    setLineDrafts(
      Object.fromEntries((next?.lines ?? []).map(line => [line.sku, draftFromLine(line)])),
    );
    setRoute(next?.override.route ?? AUTO);
    setParcelGrams(next?.override.parcelGrams ? String(next.override.parcelGrams) : "");
    setDest(next?.override.dest ?? AUTO);
  }, []);

  const load = useCallback(async (): Promise<void> => {
    const seq = ++reqSeqRef.current;

    setLoading(true);
    setLoadError(false);

    try {
      const next = await fetchOrderEconomics(orderId);

      if (reqSeqRef.current === seq) {
        applyOrder(next);
      }
    } catch {
      if (reqSeqRef.current === seq) {
        setLoadError(true);
      }
    } finally {
      if (reqSeqRef.current === seq) {
        setLoading(false);
      }
    }
  }, [applyOrder, orderId]);

  useEffect(
    function loadOrderEconomics() {
      setOrder(null);
      void load();
    },
    [load],
  );

  useEffect(
    function refreshOrderEconomicsOnTrigger() {
      if (refreshTrigger <= 0) {
        return;
      }

      void load();

      // Re-fetch once more after background order_economics.py finishes recomputing.
      const timer = window.setTimeout(() => {
        void load();
      }, 4500);

      return (): void => window.clearTimeout(timer);
    },
    [load, refreshTrigger],
  );

  const changedLines = useMemo(
    () =>
      (order?.lines ?? []).filter(line => {
        const draft = lineDrafts[line.sku];
        const initial = draftFromLine(line);

        return (
          draft &&
          (draft.amount.trim() !== initial.amount ||
            draft.currency !== initial.currency ||
            draft.boughtAs.trim() !== initial.boughtAs)
        );
      }),
    [lineDrafts, order],
  );
  const routeChanged = order !== null && route !== (order.override.route ?? AUTO);
  const weightChanged =
    order !== null &&
    parcelGrams.trim() !== (order.override.parcelGrams ? String(order.override.parcelGrams) : "");
  const destChanged = order !== null && dest !== (order.override.dest ?? AUTO);
  const dirty = changedLines.length > 0 || routeChanged || weightChanged || destChanged;

  const handleSave = async (): Promise<void> => {
    if (!order) {
      return;
    }

    setSaving(true);
    setSaveResult(null);

    try {
      const next = await saveOrderEconomics({
        orderId,
        lines: changedLines.map(line => ({ sku: line.sku, ...lineDrafts[line.sku] })),
        ...(routeChanged || weightChanged
          ? {
              route: route === AUTO ? null : (route as RouteChoice),
              parcelGrams: parcelGrams.trim() ? Number(parcelGrams) : null,
            }
          : {}),
        ...(destChanged ? { dest: dest === AUTO ? null : (dest as Dest) } : {}),
      });

      applyOrder(next);
      setSaveResult({ ok: true, text: intl.formatMessage(messages.saved) });
    } catch (error) {
      setSaveResult({
        ok: false,
        text: intl.formatMessage(messages.saveFailed, {
          error: error instanceof Error ? error.message : String(error),
        }),
      });
    } finally {
      setSaving(false);
    }
  };

  const setLineDraft = (sku: string, patch: Partial<LineDraft>): void => {
    setLineDrafts(current => ({ ...current, [sku]: { ...current[sku], ...patch } }));
    setSaveResult(null);
  };

  const plan = order?.routePlan ?? null;
  const currentOption = plan?.options.find(option => option.route === order?.route);
  const postageSource = !order
    ? ""
    : order.postageSource === "receipt"
      ? intl.formatMessage(messages.postageReceipt)
      : order.postageSource === "route"
        ? currentOption
          ? intl.formatMessage(messages.postageRoute, { route: currentOption.label })
          : intl.formatMessage(messages.postageRouteAverage)
        : intl.formatMessage(messages.postageTariff);
  const confirmed = order?.costStatus === "live" && order.postageSource === "receipt";

  return (
    <DashboardCard data-test-id="order-economics">
      <DashboardCard.Header>
        <DashboardCard.Title>{intl.formatMessage(messages.title)}</DashboardCard.Title>
        <DashboardCard.Toolbar>
          <Button
            variant="secondary"
            onClick={() => void load()}
            disabled={loading || saving}
            icon={<RefreshCw size={16} />}
          >
            {intl.formatMessage(messages.refresh)}
          </Button>
        </DashboardCard.Toolbar>
      </DashboardCard.Header>
      <DashboardCard.Content>
        {loading && !order && <Skeleton />}
        {!loading && loadError && (
          <Text color="critical1">{intl.formatMessage(messages.loadFailed)}</Text>
        )}
        {!loading && !loadError && !order && (
          <Text color="default2">{intl.formatMessage(messages.notYet)}</Text>
        )}
        {order && (
          <>
            <div className={styles.summary}>
              <Text>
                {intl.formatMessage(messages.revenue, { shipping: formatUsd(order.shippingPaid) })}
              </Text>
              <Text className={styles.amount}>{formatUsd(order.revenue)}</Text>
              <Text>{intl.formatMessage(messages.purchase)}</Text>
              <Text className={styles.amount}>{formatUsd(-order.goodsCost)}</Text>
              <Text>{intl.formatMessage(messages.fees)}</Text>
              <Text className={styles.amount}>{formatUsd(-order.fee)}</Text>
              <Text>{intl.formatMessage(messages.postage, { source: postageSource })}</Text>
              <Text className={styles.amount}>{formatUsd(-order.postage)}</Text>
              <Text>{intl.formatMessage(messages.boxDuty)}</Text>
              <Text className={styles.amount}>{formatUsd(-(order.box + order.duty))}</Text>
              <Text fontWeight="bold" className={styles.total}>
                {intl.formatMessage(messages.net)} (
                {intl.formatMessage(confirmed ? messages.confirmed : messages.estimate)})
              </Text>
              <Text
                fontWeight="bold"
                color={marginColor(order.margin)}
                className={`${styles.amount} ${styles.total}`}
              >
                {formatUsd(order.net)} · {formatPercent(order.margin)}
              </Text>
            </div>
            {order.reasons.length > 0 && (
              <Text size={2} color="default2">
                {order.reasons.join("; ")}
              </Text>
            )}

            <section className={styles.section}>
              <Text fontWeight="bold">{intl.formatMessage(messages.purchaseTitle)}</Text>
              {order.lines.map(line => {
                const draft = lineDrafts[line.sku] ?? draftFromLine(line);
                const perUsd =
                  order.perUsd?.[draft.currency] ?? (draft.currency === "BYN" ? order.usdByn : 1);
                const typedUsd = toUsd(draft.amount, perUsd);

                return (
                  <div className={styles.line} key={line.sku}>
                    <div className={styles.lineName}>
                      <Text size={3}>
                        {line.name} × {line.qty}
                      </Text>
                      <Text size={2} color="default2">
                        {line.manual
                          ? intl.formatMessage(messages.enteredBy, {
                              who: line.manual.updatedBy ?? "staff",
                            })
                          : line.cost
                            ? intl.formatMessage(messages.catalogCost, {
                                cost: formatUsd(line.cost),
                                source: describeCatalogCost(line) || "—",
                              })
                            : intl.formatMessage(messages.noCatalogCost)}
                      </Text>
                    </div>
                    <Input
                      name={`economics-price-${line.sku}`}
                      label={intl.formatMessage(messages.realPrice)}
                      value={draft.amount}
                      inputMode="decimal"
                      disabled={saving}
                      helperText={
                        typedUsd !== null && draft.currency !== "USD" ? formatUsd(typedUsd) : undefined
                      }
                      onChange={event => setLineDraft(line.sku, { amount: event.target.value })}
                    />
                    <select
                      className={styles.currency}
                      aria-label="Currency"
                      value={draft.currency}
                      disabled={saving}
                      onChange={event =>
                        setLineDraft(line.sku, { currency: event.target.value as CostCurrency })
                      }
                    >
                      {COST_CURRENCIES.map(currency => (
                        <option key={currency} value={currency}>
                          {currency}
                        </option>
                      ))}
                    </select>
                    <Input
                      name={`economics-bought-as-${line.sku}`}
                      label={intl.formatMessage(messages.boughtAs)}
                      value={draft.boughtAs}
                      maxLength={500}
                      disabled={saving}
                      onChange={event => setLineDraft(line.sku, { boughtAs: event.target.value })}
                    />
                  </div>
                );
              })}
            </section>

            {plan && (
              <section className={styles.section}>
                <Text fontWeight="bold">{intl.formatMessage(messages.routeTitle)}</Text>
                {plan.held ? (
                  <Text size={2} color="warning1">
                    {intl.formatMessage(messages.routeHeld)}
                  </Text>
                ) : (
                  !plan.route && (
                    <Text size={2} color="warning1">
                      {intl.formatMessage(messages.routeHold)}
                    </Text>
                  )
                )}
                {plan.warning && (
                  <Text size={2} color="warning1">
                    {intl.formatMessage(messages.routeAgainstRules, { reason: plan.warning })}
                  </Text>
                )}
                <label className={styles.option}>
                  <input
                    type="radio"
                    name="economics-route"
                    checked={route === AUTO}
                    disabled={saving}
                    onChange={() => {
                      setRoute(AUTO);
                      setSaveResult(null);
                    }}
                  />
                  <span className={styles.optionText}>
                    <Text size={3}>{intl.formatMessage(messages.routeAuto)}</Text>
                  </span>
                  <span />
                </label>
                {plan.options.map(option => (
                  <label
                    key={option.route}
                    className={`${styles.option} ${option.allowed ? "" : styles.optionDisabled}`}
                  >
                    <input
                      type="radio"
                      name="economics-route"
                      checked={route === option.route}
                      disabled={saving}
                      onChange={() => {
                        setRoute(option.route);
                        setSaveResult(null);
                      }}
                    />
                    <span className={styles.optionText}>
                      <Text size={3} fontWeight={option.route === order.route ? "bold" : undefined}>
                        {option.label}
                      </Text>
                      <Text size={2} color="default2">
                        {describeBox(option, order.number)}
                      </Text>
                      {!option.allowed && option.reason && (
                        <Text size={2} color="warning1">
                          {option.reason}
                        </Text>
                      )}
                    </span>
                    <Text size={3}>{formatUsd(option.cost)}</Text>
                  </label>
                ))}
                <label className={styles.option}>
                  <input
                    type="radio"
                    name="economics-route"
                    checked={route === HOLD}
                    disabled={saving}
                    onChange={() => {
                      setRoute(HOLD);
                      setSaveResult(null);
                    }}
                  />
                  <span className={styles.optionText}>
                    <Text size={3}>{intl.formatMessage(messages.routeHoldOption)}</Text>
                  </span>
                  <span />
                </label>
                {plan.route !== "KZ_single" && !plan.held && (
                  <label className={styles.weight}>
                    <Text size={2} color="default2">
                      {intl.formatMessage(messages.destTitle)}
                    </Text>
                    <select
                      className={styles.currency}
                      aria-label={intl.formatMessage(messages.destTitle)}
                      value={dest}
                      disabled={saving}
                      onChange={event => {
                        setDest(event.target.value);
                        setSaveResult(null);
                      }}
                    >
                      <option value={AUTO}>{intl.formatMessage(messages.destAuto)}</option>
                      <option value="prep">{intl.formatMessage(messages.destPrep)}</option>
                      <option value="direct">{intl.formatMessage(messages.destDirect)}</option>
                    </select>
                  </label>
                )}
                <div className={styles.weight}>
                  <Input
                    name="economics-parcel-grams"
                    label={intl.formatMessage(messages.parcelWeight)}
                    value={parcelGrams}
                    inputMode="numeric"
                    disabled={saving}
                    helperText={intl.formatMessage(messages.parcelWeightHelp, {
                      grams: plan.parcel_grams,
                    })}
                    onChange={event => {
                      setParcelGrams(event.target.value.replace(/[^\d]/g, ""));
                      setSaveResult(null);
                    }}
                  />
                </div>
              </section>
            )}

            <div className={styles.actions}>
              <Text size={2} color={saveResult ? (saveResult.ok ? "success1" : "critical1") : "default2"}>
                {saveResult?.text ?? ""}
              </Text>
              <Button onClick={() => void handleSave()} disabled={!dirty || saving}>
                {intl.formatMessage(saving ? messages.saving : messages.save)}
              </Button>
            </div>
          </>
        )}
      </DashboardCard.Content>
    </DashboardCard>
  );
};
