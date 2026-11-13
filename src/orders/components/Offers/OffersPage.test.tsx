import Wrapper from "@test/wrapper";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";

import * as api from "./api";
import { OffersPage } from "./OffersPage";
import { board, offerRow } from "./testRows";

jest.mock("@dashboard/components/AppLayout/TopNav", () => ({
  TopNav: ({ title, children }: { title: ReactNode; children?: ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));

jest.mock("./api", () => {
  const actual = jest.requireActual("./api");

  return { ...actual, fetchBoard: jest.fn(), fetchQuote: jest.fn(), answerOffer: jest.fn() };
});

const mocked = api as jest.Mocked<typeof api>;

const rows = [
  offerRow(),
  offerRow({
    key: "rus:old",
    id: "old",
    shop: "rus",
    status: "declined",
    canAct: false,
    product: { ...offerRow().product, name: "Гипотеза любви" },
  }),
];

beforeEach(() => {
  window.localStorage.clear();
  mocked.fetchBoard.mockReset().mockResolvedValue(board(rows));
  mocked.fetchQuote.mockReset().mockResolvedValue(null);
  mocked.answerOffer.mockReset();
});

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/orders/offers"]}>
      <Wrapper>
        <OffersPage />
      </Wrapper>
    </MemoryRouter>,
  );

describe("OffersPage", () => {
  it("opens on the offers that need a reply, with the default 30% floor", async () => {
    renderPage();

    expect(await screen.findByText("19Lab Hair Growth Serum")).toBeInTheDocument();
    expect(screen.queryByText("Гипотеза любви")).not.toBeInTheDocument();
    expect(mocked.fetchBoard).toHaveBeenCalledWith(0.3);
    expect(screen.getByText("Lowest for 30%")).toBeInTheDocument();
  });

  it("sends nothing until the owner confirms, then answers through the API once", async () => {
    const user = userEvent.setup();

    mocked.answerOffer.mockResolvedValue({
      offer: offerRow({
        status: "accepted",
        botStatus: "approved",
        canAct: false,
        acceptedPrice: 20,
        revision: 2,
      }),
      reopened: false,
      existing: false,
    });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Accept" }));

    expect(screen.getByText(/contact support before buying/)).toBeInTheDocument();
    expect(mocked.answerOffer).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Accept and email the customer" }));

    await waitFor(() =>
      expect(mocked.answerOffer).toHaveBeenCalledWith({
        key: "ghw:11111111-2222",
        action: "accept",
        price: undefined,
        revision: 1,
        floor: 0.3,
      }),
    );
    expect(
      await screen.findByText(/Accepted\. The customer's email and the Telegram message/),
    ).toBeInTheDocument();
    expect(mocked.answerOffer).toHaveBeenCalledTimes(1);
  });

  it("blocks a counter at or above the price the customer saw", async () => {
    const user = userEvent.setup();

    renderPage();
    await user.click(await screen.findByRole("button", { name: "Counter" }));

    const input = screen.getByLabelText("Our price");

    expect(input).toHaveValue(29.99);
    await user.clear(input);
    await user.type(input, "39");

    expect(screen.getByText(/A counter must be below \$39\.00/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Send counter/ })).toBeDisabled();

    await user.clear(input);
    await user.type(input, "31");
    mocked.answerOffer.mockResolvedValue({
      offer: offerRow({ status: "waiting_customer", ourCounter: 31 }),
      reopened: false,
      existing: false,
    });
    await user.click(screen.getByRole("button", { name: /Send counter \$31\.00/ }));

    await waitFor(() =>
      expect(mocked.answerOffer).toHaveBeenCalledWith(
        expect.objectContaining({ action: "counter", price: 31, revision: 1 }),
      ),
    );
  });

  it("reloads the list when the offer changed in Telegram meanwhile", async () => {
    const user = userEvent.setup();

    mocked.answerOffer.mockRejectedValue(
      new api.ApiError("This offer changed since you opened it", 409),
    );
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Decline" }));
    await user.click(screen.getByRole("button", { name: "Decline and email the customer" }));

    expect(await screen.findByText("This offer changed since you opened it")).toBeInTheDocument();
    await waitFor(() => expect(mocked.fetchBoard).toHaveBeenCalledTimes(2));
  });
});
