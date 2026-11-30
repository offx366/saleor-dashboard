import { ThemeProvider } from "@saleor/macaw-ui-next";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { IntlProvider } from "react-intl";

import {
  buyUspsLabel,
  downloadUspsLabelPdf,
  fetchUspsLabelStatus,
  fetchUspsRates,
  type UspsLabelStatus,
} from "./api";
import { OrderUspsLabelCard } from "./OrderUspsLabelCard";

jest.mock("./api", () => {
  const actual = jest.requireActual("./api");

  return {
    ...actual,
    fetchUspsLabelStatus: jest.fn(),
    syncUspsLabelStatus: jest.fn(),
    fetchUspsRates: jest.fn(),
    buyUspsLabel: jest.fn(),
    downloadUspsLabelPdf: jest.fn(),
  };
});

const mockFetchStatus = fetchUspsLabelStatus as jest.MockedFunction<typeof fetchUspsLabelStatus>;
const mockFetchRates = fetchUspsRates as jest.MockedFunction<typeof fetchUspsRates>;
const mockBuyLabel = buyUspsLabel as jest.MockedFunction<typeof buyUspsLabel>;
const mockDownloadPdf = downloadUspsLabelPdf as jest.MockedFunction<typeof downloadUspsLabelPdf>;

const renderCard = (onLabelPurchased?: () => void): ReturnType<typeof render> =>
  render(
    <IntlProvider locale="en" messages={{}}>
      <ThemeProvider>
        <OrderUspsLabelCard orderId="T3JkZXI6Nzk0" onLabelPurchased={onLabelPurchased} />
      </ThemeProvider>
    </IntlProvider>,
  );

describe("OrderUspsLabelCard", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("shows generated timestamp, tracking, and download button without buy controls when label already exists", async () => {
    mockFetchStatus.mockResolvedValue({
      reference: "US-773",
      filename: "773.pdf",
      numbers: [773],
      tracking: "9300120845500119468642",
      amount: "6.93",
      currency: "USD",
      stage: "transit",
      createdAt: "2026-11-25T22:06:01.234Z",
    });

    renderCard();

    expect(await screen.findByTestId("usps-label-generated")).toBeInTheDocument();
    expect(screen.getByTestId("usps-label-created-at")).toHaveTextContent(/Generated/i);
    expect(screen.getByText(/9300120845500119468642/)).toBeInTheDocument();
    expect(screen.getByTestId("usps-label-download")).toHaveTextContent("Download 773.pdf");
    expect(screen.queryByTestId("usps-label-buy")).not.toBeInTheDocument();
  });

  it("quotes live rates, confirms purchase, downloads <order>.pdf, and triggers order refresh", async () => {
    const onPurchased = jest.fn();

    mockFetchStatus.mockResolvedValue({
      reference: null,
      parcelRef: "US-794",
      filename: "794.pdf",
      numbers: [794],
      eligible: true,
      defaultWeightG: 440,
      defaultDimsIn: { length: 14, width: 12, height: 4 },
      toAddress: {
        name: "Olena Kokosh",
        street1: "24602 E 38th Ave",
        city: "AURORA",
        state: "CO",
        zip: "80019",
      },
    });
    mockFetchRates.mockResolvedValue({
      reference: "US-794",
      filename: "794.pdf",
      numbers: [794],
      store: "pharmacy",
      weightG: 440,
      dimsIn: { length: 14, width: 12, height: 4 },
      toAddress: { name: "Olena Kokosh", city: "AURORA", state: "CO", zip: "80019" },
      fromAddress: { name: "Anton Hurban", city: "Hallandale Beach", state: "FL", zip: "33009" },
      rates: [
        {
          rateId: "rate_ga",
          serviceToken: "usps_ground_advantage",
          serviceName: "Ground Advantage",
          amount: "7.80",
          currency: "USD",
          estimatedDays: 4,
          attributes: ["CHEAPEST"],
        },
      ],
    });
    mockBuyLabel.mockResolvedValue({
      reference: "US-794",
      filename: "794.pdf",
      numbers: [794],
      tracking: "9300120845500119999999",
      amount: "7.80",
      currency: "USD",
      stage: "label",
      createdAt: "2026-11-30T09:00:00.000Z",
      saleorSynced: true,
    });
    mockDownloadPdf.mockResolvedValue(undefined);

    renderCard(onPurchased);

    const quoteBtn = await screen.findByTestId("usps-label-quote");

    fireEvent.click(quoteBtn);

    const buyBtn = await screen.findByTestId("usps-label-buy");

    expect(buyBtn).toHaveTextContent("$7.80");
    fireEvent.click(buyBtn);

    const confirmBtn = await screen.findByTestId("usps-label-confirm-buy");

    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(mockBuyLabel).toHaveBeenCalledWith("T3JkZXI6Nzk0", "rate_ga", "7.80");
    });
    expect(await screen.findByTestId("usps-label-generated")).toBeInTheDocument();
    expect(screen.getByTestId("usps-label-download")).toHaveTextContent("Download 794.pdf");
    expect(mockDownloadPdf).toHaveBeenCalledWith("T3JkZXI6Nzk0", "794.pdf");
    expect(onPurchased).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("usps-label-buy")).not.toBeInTheDocument();
  });

  it("shows pending reconciliation view when Shippo times out or lock is pending", async () => {
    mockFetchStatus.mockResolvedValue({
      reference: "US-794",
      filename: "794.pdf",
      numbers: [794],
      pendingPurchase: true,
    });

    renderCard();

    expect(await screen.findByTestId("usps-label-pending")).toBeInTheDocument();
    expect(screen.getByTestId("usps-label-check-status")).toBeInTheDocument();
    expect(screen.queryByTestId("usps-label-buy")).not.toBeInTheDocument();
  });

  it("prevents rapid double-click from sending two concurrent buy requests", async () => {
    let resolveBuy: ((value: UspsLabelStatus) => void) | null = null;

    mockFetchStatus.mockResolvedValue({
      reference: null,
      parcelRef: "US-794",
      filename: "794.pdf",
      numbers: [794],
      eligible: true,
      defaultWeightG: 440,
      defaultDimsIn: { length: 14, width: 12, height: 4 },
    });
    mockFetchRates.mockResolvedValue({
      reference: "US-794",
      filename: "794.pdf",
      numbers: [794],
      store: "pharmacy",
      weightG: 440,
      dimsIn: { length: 14, width: 12, height: 4 },
      toAddress: { name: "Olena Kokosh" },
      fromAddress: { name: "Anton Hurban" },
      rates: [
        {
          rateId: "rate_ga",
          serviceToken: "usps_ground_advantage",
          serviceName: "Ground Advantage",
          amount: "7.80",
          currency: "USD",
        },
      ],
    });
    mockBuyLabel.mockImplementation(
      () =>
        new Promise(resolve => {
          resolveBuy = resolve;
        }),
    );
    mockDownloadPdf.mockResolvedValue(undefined);

    renderCard();

    fireEvent.click(await screen.findByTestId("usps-label-quote"));
    fireEvent.click(await screen.findByTestId("usps-label-buy"));

    const confirmBtn = await screen.findByTestId("usps-label-confirm-buy");

    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn);

    expect(mockBuyLabel).toHaveBeenCalledTimes(1);

    resolveBuy?.({
      reference: "US-794",
      filename: "794.pdf",
      numbers: [794],
      tracking: "9300120845500119999999",
      amount: "7.80",
      currency: "USD",
      stage: "label",
      createdAt: "2026-11-30T09:00:00.000Z",
      saleorSynced: true,
    });
    expect(await screen.findByTestId("usps-label-generated")).toBeInTheDocument();
  });
});
