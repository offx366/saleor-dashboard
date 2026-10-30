import { Box, Text } from "@saleor/macaw-ui-next";
import { createPortal } from "react-dom";

import { type OrderLineSummary } from "./useOrderEconomicsSummaries";

const SHOWN = 8;
const WIDTH = 340;
const GAP = 12;

export interface OrderItemsPreviewProps {
  number: string;
  customer?: string | null;
  lines: OrderLineSummary[];
  /** Pointer position on the screen. */
  x: number;
  y: number;
}

/** What an order holds, beside the pointer while its row is hovered: no need to open it. */
export const OrderItemsPreview = ({ number, customer, lines, x, y }: OrderItemsPreviewProps): JSX.Element | null => {
  if (!lines.length) {
    return null;
  }

  const height = Math.min(lines.length, SHOWN) * 64 + 48;
  const left = x + GAP + WIDTH > window.innerWidth ? Math.max(GAP, x - GAP - WIDTH) : x + GAP;
  const top = Math.max(GAP, Math.min(y + GAP, window.innerHeight - height - GAP));
  const units = lines.reduce((sum, line) => sum + line.qty, 0);

  return createPortal(
    <Box
      position="fixed"
      zIndex="3"
      backgroundColor="default1"
      borderColor="default1"
      borderStyle="solid"
      borderWidth={1}
      borderRadius={4}
      boxShadow="defaultOverlay"
      padding={3}
      display="flex"
      flexDirection="column"
      gap={2}
      pointerEvents="none"
      data-test-id="order-items-preview"
      __left={left}
      __top={top}
      __width={WIDTH}
    >
      <Text size={2} fontWeight="bold">
        #{number}
        {customer ? ` · ${customer}` : ""} · {units} item{units === 1 ? "" : "s"}
      </Text>
      {lines.slice(0, SHOWN).map((line, index) => (
        <Box key={`${line.name}-${index}`} display="flex" alignItems="center" gap={3}>
          <Box
            __width={56}
            __height={56}
            __minWidth={56}
            borderRadius={3}
            backgroundColor="default2"
            overflow="hidden"
            display="flex"
            alignItems="center"
            justifyContent="center"
          >
            {line.image ? (
              <img src={line.image} alt={line.name} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
            ) : null}
          </Box>
          <Text size={2} __lineHeight="1.3">
            {line.name} <b>× {line.qty}</b>
          </Text>
        </Box>
      ))}
      {lines.length > SHOWN && (
        <Text size={1} color="default2">
          +{lines.length - SHOWN} more
        </Text>
      )}
    </Box>,
    document.body,
  );
};
