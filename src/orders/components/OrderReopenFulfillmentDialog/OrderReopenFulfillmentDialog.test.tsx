import Wrapper from "@test/wrapper";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import {
  reopenOrderFulfillment,
  type ReopenFulfillmentResult,
} from "../OrderEconomicsCard/api";
import { OrderReopenFulfillmentDialog } from "./OrderReopenFulfillmentDialog";

jest.mock("../OrderEconomicsCard/api", () => ({
  reopenOrderFulfillment: jest.fn(),
}));

global.IntersectionObserver = jest.fn().mockImplementation(() => ({
  observe: jest.fn(),
  unobserve: jest.fn(),
  disconnect: jest.fn(),
}));

describe("OrderReopenFulfillmentDialog", () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it("renders silent-reopen guarantees and submits with default options", async () => {
    const onClose = jest.fn();
    const onReopened = jest.fn();
    const apiResult: ReopenFulfillmentResult = {
      ok: true,
      orderId: "T3JkZXI6MQ==",
      orderNumber: 822,
      canceledFulfillments: ["RnVsZmlsbG1lbnQ6ODQ4"],
      previousShipmentIds: [4],
      previousTrackingNumbers: [],
      trackingHold: true,
      suppressEmails: true,
      markedInHand: false,
    };
    const mockReopen = reopenOrderFulfillment as jest.MockedFunction<typeof reopenOrderFulfillment>;

    mockReopen.mockResolvedValueOnce(apiResult);

    render(
      <Wrapper>
        <OrderReopenFulfillmentDialog
          open
          orderId="T3JkZXI6MQ=="
          orderNumber="822"
          onClose={onClose}
          onReopened={onReopened}
        />
      </Wrapper>,
    );

    expect(screen.getByText("Reopen order #822 for US shipping")).toBeInTheDocument();
    expect(screen.getByText(/Zero emails or notifications/)).toBeInTheDocument();
    expect(screen.getByText(/Existing tracking stays visible/)).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("confirm-reopen-fulfillment"));

    await waitFor(() => {
      expect(mockReopen).toHaveBeenCalledWith({
        orderId: "T3JkZXI6MQ==",
        orderNumber: 822,
        shipmentId: undefined,
        markInHand: false,
        note: "",
      });
      expect(onReopened).toHaveBeenCalledWith(apiResult);
      expect(onClose).toHaveBeenCalled();
    });
  });

  it("supports custom submit handler with markInHand and note, and surfaces API errors inline", async () => {
    const onClose = jest.fn();
    const onSubmitCustom = jest
      .fn()
      .mockRejectedValueOnce(new Error("Order #822 has no active fulfillment"))
      .mockResolvedValueOnce(undefined);

    render(
      <Wrapper>
        <OrderReopenFulfillmentDialog
          open
          orderNumber={822}
          onClose={onClose}
          onSubmitCustom={onSubmitCustom}
        />
      </Wrapper>,
    );

    fireEvent.click(screen.getByTestId("reopen-mark-in-hand"));
    fireEvent.change(screen.getByTestId("reopen-note-input"), {
      target: { value: "  Missed in Box #4  " },
    });
    fireEvent.click(screen.getByTestId("confirm-reopen-fulfillment"));

    expect(await screen.findByTestId("reopen-dialog-error")).toHaveTextContent(
      "Order #822 has no active fulfillment",
    );
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("confirm-reopen-fulfillment"));
    await waitFor(() => {
      expect(onSubmitCustom).toHaveBeenLastCalledWith({
        markInHand: true,
        note: "Missed in Box #4",
      });
      expect(onClose).toHaveBeenCalled();
    });
  });
});
