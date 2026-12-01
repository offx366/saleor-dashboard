import BackButton from "@dashboard/components/BackButton";
import { ConfirmButton } from "@dashboard/components/ConfirmButton";
import { DashboardModal } from "@dashboard/components/Modal";
import { Box, Checkbox, Input, Text } from "@saleor/macaw-ui-next";
import { useEffect, useRef, useState } from "react";

import {
  reopenOrderFulfillment,
  type ReopenFulfillmentResult,
} from "../OrderEconomicsCard/api";

export interface OrderReopenFulfillmentDialogProps {
  open: boolean;
  orderId?: string;
  orderNumber: string | number;
  shipmentId?: number;
  onClose: () => void;
  /** Optional custom submit handler (used by SentBoxes via UsShipments `run`). */
  onSubmitCustom?: (options: { markInHand: boolean; note: string }) => Promise<void>;
  onReopened?: (result: ReopenFulfillmentResult) => void;
}

export const OrderReopenFulfillmentDialog = ({
  open,
  orderId,
  orderNumber,
  shipmentId,
  onClose,
  onSubmitCustom,
  onReopened,
}: OrderReopenFulfillmentDialogProps): JSX.Element => {
  const [markInHand, setMarkInHand] = useState(false);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sessionRef = useRef(0);

  useEffect(() => {
    sessionRef.current += 1;
    if (open) {
      setMarkInHand(false);
      setNote("");
      setSubmitting(false);
      setError(null);
    }
  }, [open, orderId, orderNumber, shipmentId]);

  const handleOpenChange = (nextOpen: boolean): void => {
    if (!nextOpen && !submitting) {
      onClose();
    }
  };

  const handleConfirm = async (): Promise<void> => {
    if (submitting) {
      return;
    }

    const activeSession = sessionRef.current;

    setSubmitting(true);
    setError(null);

    try {
      if (onSubmitCustom) {
        await onSubmitCustom({ markInHand, note: note.trim() });
        if (sessionRef.current === activeSession) {
          onClose();
        }
      } else {
        const result = await reopenOrderFulfillment({
          orderId,
          orderNumber:
            typeof orderNumber === "number" ? orderNumber : Number(orderNumber) || undefined,
          shipmentId,
          markInHand,
          note: note.trim(),
        });

        if (sessionRef.current === activeSession) {
          onReopened?.(result);
          onClose();
        }
      }
    } catch (err) {
      if (sessionRef.current === activeSession) {
        setError(err instanceof Error ? err.message : "Could not reopen fulfillment");
      }
    } finally {
      if (sessionRef.current === activeSession) {
        setSubmitting(false);
      }
    }
  };

  return (
    <DashboardModal onChange={handleOpenChange} open={open}>
      <DashboardModal.Content
        size="sm"
        data-test-id="order-reopen-fulfillment-dialog"
        disableAutofocus={false}
      >
        <DashboardModal.Header
          subtitle="Silently reverts fulfillment so this order returns to US Shipments without alerting the customer."
        >
          Reopen order #{orderNumber} for US shipping
        </DashboardModal.Header>

        <DashboardModal.Body>
          <DashboardModal.Inset>
            <Box display="flex" flexDirection="column" gap={4}>
              <Box
                as="ul"
                margin={0}
                paddingLeft={5}
                display="flex"
                flexDirection="column"
                gap={2}
              >
                <Box as="li">
                  <Text size={3}>
                    Cancels active Saleor fulfillment(s) so status returns to{" "}
                    <b>Unfulfilled</b> and the order appears in <b>US Shipments</b>.
                  </Text>
                </Box>
                <Box as="li">
                  <Text size={3}>
                    <b>Zero emails or notifications</b> will be sent to the customer (now or when
                    re-shipped).
                  </Text>
                </Box>
                <Box as="li">
                  <Text size={3}>
                    <b>Existing tracking stays visible</b> to the buyer until the replacement parcel
                    leaves the UK/intermediary hub for the US.
                  </Text>
                </Box>
              </Box>

              <Box display="flex" flexDirection="column" gap={1}>
                <Checkbox
                  checked={markInHand}
                  disabled={submitting}
                  onCheckedChange={checked => setMarkInHand(checked === true)}
                  data-test-id="reopen-mark-in-hand"
                >
                  <Text size={3} fontWeight="medium">
                    Mark items as &quot;In hand&quot; (ready to add to a box right away)
                  </Text>
                </Checkbox>
                <Text size={2} color="default2">
                  Leave unchecked if items still need to be bought or delivered first.
                </Text>
              </Box>

              <Input
                label="Internal note (optional)"
                placeholder="e.g. Missed in Box #4"
                value={note}
                disabled={submitting}
                onChange={event => setNote(event.target.value)}
                size="small"
                data-test-id="reopen-note-input"
              />

              {error && (
                <Text display="block" color="critical1" size={3} data-test-id="reopen-dialog-error">
                  {error}
                </Text>
              )}
            </Box>
          </DashboardModal.Inset>
        </DashboardModal.Body>

        <DashboardModal.Actions>
          <BackButton onClick={() => !submitting && onClose()} disabled={submitting} />
          <ConfirmButton
            data-test-id="confirm-reopen-fulfillment"
            transitionState={submitting ? "loading" : "default"}
            variant="primary"
            onClick={() => void handleConfirm()}
          >
            Reopen silently
          </ConfirmButton>
        </DashboardModal.Actions>
      </DashboardModal.Content>
    </DashboardModal>
  );
};
