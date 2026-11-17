import { fireEvent, render, screen } from "@testing-library/react";

import { type Board, type BoardLine, type BoardOrder, skipLine as realSkip } from "./api";
import { SkippedRow, SkipThumb } from "./SkipThumb";
import styles from "./UsShipmentsPage.module.css";

jest.mock("./api", () => ({
  ...jest.requireActual("./api"),
  skipLine: jest.fn(() => Promise.resolve({} as Board)),
}));

const skipLine = realSkip as jest.Mock;

const line = (extra: Partial<BoardLine> = {}): BoardLine => ({
  sku: "908971846",
  name: "IAS glass bottle tincture",
  qty: 1,
  status: "ready",
  eta: null,
  route: null,
  shipment: null,
  kind: "general",
  liquid: true,
  drops: false,
  spray: false,
  flammable: false,
  grams: 125,
  image: null,
  ...extra,
});

const order = { number: 873, lines: [], units: [] } as unknown as BoardOrder;

const run = jest.fn((action: () => Promise<Board>) => action().then(() => true));

describe("SkipThumb", () => {
  beforeEach(() => jest.clearAllMocks());

  it("leaves an item out of the parcel with its ×", () => {
    render(<SkipThumb className="t" order={order} line={line()} busy={false} run={run} />);
    fireEvent.click(screen.getByRole("button", { name: "Do not send IAS glass bottle tincture" }));
    expect(skipLine).toHaveBeenCalledWith(873, "908971846", true);
  });

  it("shows a left-out item crossed out and sends it again with ↺", () => {
    const { container } = render(
      <SkipThumb
        className="t"
        order={order}
        line={line({ skipped: true })}
        busy={false}
        run={run}
      />,
    );
    expect(container.querySelector(`.${styles.thumbCross}`)).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Send IAS glass bottle tincture again" }));
    expect(skipLine).toHaveBeenCalledWith(873, "908971846", false);
  });

  it("never offers to leave out the last item or one already in a box", () => {
    const { rerender } = render(
      <SkipThumb className="t" order={order} line={line()} busy={false} run={run} last />,
    );
    expect(screen.queryByRole("button")).toBeNull();
    rerender(
      <SkipThumb className="t" order={order} line={line({ shipment: 4 })} busy={false} run={run} />,
    );
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("lists a left-out item with a way back", () => {
    render(<SkippedRow order={order} line={line({ skipped: true })} busy={false} run={run} />);
    expect(screen.getByText(/Not sent · 125 g out of the parcel/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Send it again/ }));
    expect(skipLine).toHaveBeenCalledWith(873, "908971846", false);
  });
});
