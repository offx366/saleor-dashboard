import { DashboardCard } from "@dashboard/components/Card";
import { StatusDot } from "@dashboard/components/StatusDot/StatusDot";
import { Button, Input, Skeleton, Text } from "@saleor/macaw-ui-next";
import { CheckCircle2, Download, ExternalLink, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useIntl } from "react-intl";

import {
  buyUspsLabel,
  downloadUspsLabelPdf,
  fetchUspsLabelStatus,
  fetchUspsRates,
  syncUspsLabelStatus,
  type UspsAddress,
  UspsLabelError,
  type UspsLabelStatus,
  type UspsRateOption,
} from "./api";
import styles from "./OrderUspsLabelCard.module.css";

interface OrderUspsLabelCardProps {
  orderId: string;
  onLabelPurchased?: () => void;
}

const STAGE_LABELS: Record<string, string> = {
  label: "Label created · awaiting USPS",
  transit: "In transit",
  out: "Out for delivery",
  pickup: "Ready for pickup",
  delivered: "Delivered",
  issue: "Delivery exception",
  return: "Returning to sender",
};

const CONFIRMED_DECLINE_STATUSES = new Set([400, 403, 404, 422]);

const formatAddress = (addr?: UspsAddress): string => {
  if (!addr) {
    return "";
  }

  return [
    addr.name,
    addr.company,
    addr.street1,
    addr.street2,
    [addr.city, addr.state, addr.zip].filter(Boolean).join(" "),
  ]
    .filter(Boolean)
    .join(", ");
};

export const OrderUspsLabelCard = ({
  orderId,
  onLabelPurchased,
}: OrderUspsLabelCardProps): JSX.Element => {
  const intl = useIntl();
  const mountedRef = useRef(true);
  const activeOrderRef = useRef(orderId);
  const busyRef = useRef(false);

  const [status, setStatus] = useState<UspsLabelStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<null | "sync" | "rates" | "buy" | "download">(null);
  const [error, setError] = useState<{ message: string; pending: boolean } | null>(null);

  const [weightG, setWeightG] = useState("");
  const [lengthIn, setLengthIn] = useState("");
  const [widthIn, setWidthIn] = useState("");
  const [heightIn, setHeightIn] = useState("");

  const [rates, setRates] = useState<UspsRateOption[]>([]);
  const [quotedWeightG, setQuotedWeightG] = useState<number | null>(null);
  const [selectedRateId, setSelectedRateId] = useState<string | null>(null);
  const [rateWarnings, setRateWarnings] = useState<string>("");
  const [confirming, setConfirming] = useState(false);

  useEffect(function trackMounted() {
    mountedRef.current = true;

    return (): void => {
      mountedRef.current = false;
    };
  }, []);

  const isCurrent = useCallback(
    (reqOrderId: string): boolean => mountedRef.current && activeOrderRef.current === reqOrderId,
    [],
  );

  const applyStatus = useCallback((next: UspsLabelStatus): void => {
    setStatus(next);

    if (next.defaultWeightG) {
      setWeightG(prev => prev || String(next.defaultWeightG));
    }

    const dims = next.defaultDimsIn;

    if (dims) {
      setLengthIn(prev => prev || String(dims.length));
      setWidthIn(prev => prev || String(dims.width));
      setHeightIn(prev => prev || String(dims.height));
    }
  }, []);

  useEffect(
    function loadUspsStatus() {
      activeOrderRef.current = orderId;
      busyRef.current = false;

      const controller = new AbortController();

      setStatus(null);
      setLoading(true);
      setBusyAction(null);
      setError(null);
      setRates([]);
      setQuotedWeightG(null);
      setSelectedRateId(null);
      setRateWarnings("");
      setConfirming(false);
      setWeightG("");
      setLengthIn("");
      setWidthIn("");
      setHeightIn("");

      void fetchUspsLabelStatus(orderId, controller.signal)
        .then(next => {
          if (!controller.signal.aborted && isCurrent(orderId)) {
            applyStatus(next);
          }
        })
        .catch(err => {
          if (!controller.signal.aborted && isCurrent(orderId)) {
            setError({
              message: err instanceof Error ? err.message : "Could not load USPS label status.",
              pending: err instanceof UspsLabelError ? err.pending : false,
            });
          }
        })
        .finally(() => {
          if (!controller.signal.aborted && isCurrent(orderId)) {
            setLoading(false);
          }
        });

      return (): void => controller.abort();
    },
    [applyStatus, isCurrent, orderId],
  );

  const selectedRate = useMemo(
    () => rates.find(r => r.rateId === selectedRateId) ?? null,
    [rates, selectedRateId],
  );

  const filename = status?.filename || "label.pdf";
  const orderBadge =
    status?.numbers?.length ? status.numbers.map(n => `#${n}`).join(" + ") : null;

  const formattedCreatedAt = useMemo(() => {
    if (!status?.createdAt) {
      return null;
    }

    const parsed = new Date(status.createdAt);

    if (Number.isNaN(parsed.getTime())) {
      return null;
    }

    return `${intl.formatDate(parsed, {
      day: "numeric",
      month: "short",
      year: "numeric",
    })}, ${intl.formatTime(parsed, {
      hour: "2-digit",
      minute: "2-digit",
    })}`;
  }, [intl, status?.createdAt]);

  const weightHint = useMemo(() => {
    const grams = Number(weightG);

    if (!Number.isFinite(grams) || grams <= 0) {
      return "";
    }

    const oz = grams / 28.349523125;
    const lb = grams / 453.59237;

    return `≈ ${oz.toFixed(1)} oz (${lb.toFixed(2)} lb) · PDF: ${filename}`;
  }, [filename, weightG]);

  const invalidateRates = useCallback((): void => {
    setRates([]);
    setQuotedWeightG(null);
    setSelectedRateId(null);
    setRateWarnings("");
    setConfirming(false);
  }, []);

  const handleSync = useCallback(async (): Promise<void> => {
    if (busyRef.current) {
      return;
    }

    const reqOrderId = orderId;
    const hadTracking = Boolean(status?.tracking);
    const wasUnsynced = status?.saleorSynced === false;

    busyRef.current = true;
    setBusyAction("sync");
    setError(null);

    try {
      const next = await syncUspsLabelStatus(reqOrderId);

      if (!isCurrent(reqOrderId)) {
        return;
      }

      applyStatus(next);

      if (next.tracking && (!hadTracking || wasUnsynced)) {
        onLabelPurchased?.();
      }
    } catch (err) {
      if (isCurrent(reqOrderId)) {
        setError({
          message: err instanceof Error ? err.message : "Could not sync with Shippo.",
          pending: err instanceof UspsLabelError ? err.pending : false,
        });
      }
    } finally {
      if (isCurrent(reqOrderId)) {
        busyRef.current = false;
        setBusyAction(null);
      }
    }
  }, [applyStatus, isCurrent, onLabelPurchased, orderId, status?.saleorSynced, status?.tracking]);

  const handleQuote = useCallback(async (): Promise<void> => {
    if (busyRef.current) {
      return;
    }

    const reqOrderId = orderId;

    busyRef.current = true;
    setBusyAction("rates");
    setError(null);
    setRateWarnings("");
    setConfirming(false);

    try {
      const res = await fetchUspsRates(reqOrderId, {
        weightG: Number(weightG),
        lengthIn: Number(lengthIn || "14"),
        widthIn: Number(widthIn || "12"),
        heightIn: Number(heightIn || "4"),
      });

      if (!isCurrent(reqOrderId)) {
        return;
      }

      setRates(res.rates);
      setQuotedWeightG(res.weightG);
      setSelectedRateId(res.rates[0]?.rateId ?? null);
      setRateWarnings(res.warnings || "");
      setStatus(prev => ({
        ...(prev ?? { filename: res.filename, numbers: res.numbers }),
        filename: res.filename,
        numbers: res.numbers,
        toAddress: res.toAddress,
        fromAddress: res.fromAddress,
        eligible: true,
      }));
    } catch (err) {
      if (isCurrent(reqOrderId)) {
        invalidateRates();
        setError({
          message: err instanceof Error ? err.message : "Could not load USPS rates.",
          pending: err instanceof UspsLabelError ? err.pending : false,
        });
      }
    } finally {
      if (isCurrent(reqOrderId)) {
        busyRef.current = false;
        setBusyAction(null);
      }
    }
  }, [heightIn, invalidateRates, isCurrent, lengthIn, orderId, weightG, widthIn]);

  const handleDownload = useCallback(async (): Promise<void> => {
    if (busyRef.current) {
      return;
    }

    const reqOrderId = orderId;

    busyRef.current = true;
    setBusyAction("download");
    setError(null);

    try {
      await downloadUspsLabelPdf(reqOrderId, filename);
    } catch (err) {
      if (isCurrent(reqOrderId)) {
        setError({
          message: err instanceof Error ? err.message : "Could not download PDF.",
          pending: false,
        });
      }
    } finally {
      if (isCurrent(reqOrderId)) {
        busyRef.current = false;
        setBusyAction(null);
      }
    }
  }, [filename, isCurrent, orderId]);

  const handleBuy = useCallback(async (): Promise<void> => {
    if (busyRef.current || !selectedRate) {
      return;
    }

    const reqOrderId = orderId;
    const rate = selectedRate;

    busyRef.current = true;
    setBusyAction("buy");
    setConfirming(false);
    setError(null);

    try {
      const bought = await buyUspsLabel(reqOrderId, rate.rateId, rate.amount);

      if (!isCurrent(reqOrderId)) {
        return;
      }

      invalidateRates();
      applyStatus(bought);
      onLabelPurchased?.();

      if (bought.tracking) {
        try {
          await downloadUspsLabelPdf(reqOrderId, bought.filename || filename);
        } catch {
          // Paid label is saved and Download button stays visible if browser blocks auto-download.
        }
      }
    } catch (err) {
      if (isCurrent(reqOrderId)) {
        const confirmedDecline =
          err instanceof UspsLabelError &&
          !err.pending &&
          CONFIRMED_DECLINE_STATUSES.has(err.status);

        setError({
          message: err instanceof Error ? err.message : "Label purchase was not confirmed.",
          pending: !confirmedDecline,
        });
      }
    } finally {
      if (isCurrent(reqOrderId)) {
        busyRef.current = false;
        setBusyAction(null);
      }
    }
  }, [applyStatus, filename, invalidateRates, isCurrent, onLabelPurchased, orderId, selectedRate]);

  const isBusy = busyAction !== null;
  const showPending = Boolean(status?.pendingPurchase || error?.pending);

  return (
    <DashboardCard data-test-id="order-usps-label-card">
      <DashboardCard.Header>
        <div>
          <DashboardCard.Title>
            USPS shipping label{orderBadge ? ` · ${orderBadge}` : ""}
          </DashboardCard.Title>
          <DashboardCard.Subtitle>
            Generate a 4×6 USPS label via Shippo and fill order tracking automatically
          </DashboardCard.Subtitle>
        </div>
        <DashboardCard.Toolbar>
          <Button
            variant="secondary"
            onClick={() => void handleSync()}
            disabled={loading || isBusy}
            data-test-id="usps-label-sync"
          >
            <RefreshCw size={16} />
            Sync
          </Button>
        </DashboardCard.Toolbar>
      </DashboardCard.Header>

      <DashboardCard.Content paddingBottom={6}>
        {loading && !status ? (
          <Skeleton __height="76px" />
        ) : status?.tracking ? (
          <div className={`${styles.banner} ${styles.bannerOk}`} data-test-id="usps-label-generated">
            <div className={styles.bannerHeader}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <CheckCircle2 size={18} />
                <Text fontWeight="bold">Label generated · {filename}</Text>
                {status.stage && (
                  <span className={styles.pill}>
                    <StatusDot status={status.stage === "issue" ? "error" : "success"} />
                    {STAGE_LABELS[status.stage] || status.stage}
                  </span>
                )}
              </div>
              {formattedCreatedAt && (
                <Text size={2} color="default2" data-test-id="usps-label-created-at">
                  Generated {formattedCreatedAt}
                </Text>
              )}
            </div>

            <Text size={3} className={styles.mono}>
              USPS {status.tracking} · {status.currency || "USD"} ${status.amount}
            </Text>

            {status.saleorSynced === false && (
              <Text size={2} color="warning1">
                Label is saved, tracking sync to Saleor is retrying automatically. Click Sync to retry now.
              </Text>
            )}

            {error && (
              <Text size={2} color="critical1" data-test-id="usps-label-error">
                {error.message}
              </Text>
            )}

            <div className={styles.actions}>
              <Button
                variant="primary"
                onClick={() => void handleDownload()}
                disabled={isBusy}
                data-test-id="usps-label-download"
              >
                <Download size={16} />
                {busyAction === "download" ? "Downloading…" : `Download ${filename}`}
              </Button>
              <a
                className={styles.link}
                href={`https://tools.usps.com/go/TrackConfirmAction?tLabels=${encodeURIComponent(status.tracking)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Track on USPS <ExternalLink size={12} style={{ verticalAlign: "middle" }} />
              </a>
            </div>
          </div>
        ) : showPending ? (
          <div className={`${styles.banner} ${styles.bannerWarn}`} data-test-id="usps-label-pending">
            <Text fontWeight="bold">Purchase awaiting Shippo confirmation</Text>
            <Text size={2}>
              {error?.message ||
                "Check Shippo status before retrying so this parcel is never charged twice."}
            </Text>
            <div className={styles.actions}>
              <Button
                variant="primary"
                onClick={() => void handleSync()}
                disabled={isBusy}
                data-test-id="usps-label-check-status"
              >
                {busyAction === "sync" ? "Checking…" : "Check Shippo status"}
              </Button>
              <a
                className={styles.link}
                href="https://apps.goshippo.com/orders"
                target="_blank"
                rel="noopener noreferrer"
              >
                Open Shippo Orders ↗
              </a>
            </div>
          </div>
        ) : status?.eligible ? (
          <div>
            {error && (
              <div className={`${styles.banner} ${styles.bannerErr}`} style={{ marginBottom: 12 }}>
                <Text size={2} fontWeight="bold">
                  {error.message}
                </Text>
              </div>
            )}

            {(status.toAddress || status.fromAddress) && (
              <div className={styles.addresses}>
                {status.toAddress && (
                  <Text size={2}>
                    <strong>To:</strong> {formatAddress(status.toAddress)}
                  </Text>
                )}
                {status.fromAddress && (
                  <Text size={2} color="default2">
                    <strong>From:</strong> {formatAddress(status.fromAddress)}
                  </Text>
                )}
              </div>
            )}

            <div className={styles.grid}>
              <Input
                label="Weight (g)"
                type="number"
                size="small"
                disabled={isBusy}
                value={weightG}
                onChange={e => {
                  setWeightG(e.target.value);
                  invalidateRates();
                }}
              />
              <Input
                label="L (in)"
                type="number"
                size="small"
                disabled={isBusy}
                value={lengthIn}
                onChange={e => {
                  setLengthIn(e.target.value);
                  invalidateRates();
                }}
              />
              <Input
                label="W (in)"
                type="number"
                size="small"
                disabled={isBusy}
                value={widthIn}
                onChange={e => {
                  setWidthIn(e.target.value);
                  invalidateRates();
                }}
              />
              <Input
                label="H (in)"
                type="number"
                size="small"
                disabled={isBusy}
                value={heightIn}
                onChange={e => {
                  setHeightIn(e.target.value);
                  invalidateRates();
                }}
              />
            </div>

            {weightHint && (
              <Text size={2} color="default2" style={{ display: "block", marginTop: 6 }}>
                {weightHint}
              </Text>
            )}

            <div className={styles.actions}>
              <Button
                variant="secondary"
                onClick={() => void handleQuote()}
                disabled={isBusy}
                data-test-id="usps-label-quote"
              >
                {busyAction === "rates" ? "Loading USPS rates…" : "Get USPS rates"}
              </Button>
            </div>

            {rates.length > 0 && (
              <div className={styles.rates} data-test-id="usps-rates-list">
                {rates.map(rate => {
                  const isSelected = rate.rateId === selectedRateId;
                  const metaParts = [
                    rate.estimatedDays
                      ? `Est. ${rate.estimatedDays} day${rate.estimatedDays === 1 ? "" : "s"}`
                      : "",
                    rate.attributes?.includes("CHEAPEST") ? "Cheapest" : "",
                  ].filter(Boolean);

                  return (
                    <label
                      key={rate.rateId}
                      className={`${styles.rateOption} ${isSelected ? styles.rateSelected : ""}`}
                    >
                      <div className={styles.rateLeft}>
                        <input
                          type="radio"
                          name={`uspsRate-${orderId}`}
                          value={rate.rateId}
                          checked={isSelected}
                          disabled={isBusy}
                          onChange={() => {
                            setSelectedRateId(rate.rateId);
                            setConfirming(false);
                          }}
                        />
                        <div className={styles.rateInfo}>
                          <Text fontWeight="bold" size={3}>
                            USPS {rate.serviceName}
                          </Text>
                          {metaParts.length > 0 && (
                            <Text size={2} color="default2">
                              {metaParts.join(" · ")}
                            </Text>
                          )}
                        </div>
                      </div>
                      <Text fontWeight="bold" size={4} className={styles.mono}>
                        ${rate.amount}
                      </Text>
                    </label>
                  );
                })}
              </div>
            )}

            {rateWarnings && (
              <Text size={2} color="default2" style={{ display: "block", marginTop: 6 }}>
                Shippo note: {rateWarnings}
              </Text>
            )}

            {selectedRate && !confirming && (
              <div className={styles.actions}>
                <Button
                  variant="primary"
                  onClick={() => setConfirming(true)}
                  disabled={isBusy}
                  data-test-id="usps-label-buy"
                >
                  Buy USPS label · ${selectedRate.amount}
                </Button>
              </div>
            )}

            {selectedRate && confirming && (
              <div className={styles.confirmBox} data-test-id="usps-label-confirm-box">
                <Text size={3} fontWeight="bold">
                  Charge Shippo ${selectedRate.amount} for USPS {selectedRate.serviceName} ({quotedWeightG ?? weightG} g), save {filename}, and fill tracking into this order?
                </Text>
                <div className={styles.actions} style={{ marginTop: 4 }}>
                  <Button
                    variant="primary"
                    onClick={() => void handleBuy()}
                    disabled={isBusy}
                    data-test-id="usps-label-confirm-buy"
                  >
                    {busyAction === "buy" ? "Purchasing via Shippo…" : "Confirm & buy label"}
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => setConfirming(false)}
                    disabled={isBusy}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className={styles.banner} data-test-id="usps-label-ineligible">
            <Text size={2} color="default2">
              {error?.message ||
                status?.ineligibleReason ||
                "USPS label generation unlocks once the shared box arrives at the US prep warehouse."}
            </Text>
          </div>
        )}
      </DashboardCard.Content>
    </DashboardCard>
  );
};
