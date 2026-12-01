import { fireEvent, render, screen } from "@testing-library/react";

import { isSmolenskLine, type ProcLine } from "./api";
import { LineRow, StatusSelect, SummaryPill } from "./Lines";

const line: Pick<ProcLine, "status" | "auto" | "manual" | "assumed"> = {
  status: "ordered",
  auto: "ordered",
  manual: false,
  assumed: false,
};

describe("StatusSelect", () => {
  it("shows the automatic status and hands back a manual one or null for automatic", () => {
    const onChange = jest.fn();

    render(<StatusSelect line={line} disabled={false} label="Status" onChange={onChange} />);

    const select = screen.getByLabelText("Status") as HTMLSelectElement;

    expect(select.value).toBe("auto");
    expect(screen.getByText("Auto · Ordered")).toBeTruthy();
    fireEvent.change(select, { target: { value: "in_hand" } });
    expect(onChange).toHaveBeenLastCalledWith("in_hand");
    fireEvent.change(select, { target: { value: "auto" } });
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it("shows a manual status as chosen", () => {
    render(
      <StatusSelect line={{ ...line, status: "problem", manual: true }} disabled={false} label="S" onChange={jest.fn()} />,
    );
    expect((screen.getByLabelText("S") as HTMLSelectElement).value).toBe("problem");
  });
});

describe("SummaryPill", () => {
  it("labels the order by its lines and shows shipped cleanly", () => {
    render(
      <SummaryPill
        summary={{
          status: "at_pickup",
          label: "4/5 in hand · 1 at the pickup point",
          counts: { not_ordered: 0, ordered: 0, at_pickup: 1, at_smolensk: 0, in_transit_hub: 0, in_hand: 4, problem: 0 },
          lines: 5,
          manual: 1,
        }}
      />,
    );
    expect(screen.getByText("4/5 in hand · 1 at the pickup point · manual")).toBeTruthy();

    render(
      <SummaryPill
        summary={{
          status: "in_hand",
          label: "all in hand",
          counts: { not_ordered: 0, ordered: 0, at_pickup: 0, at_smolensk: 0, in_transit_hub: 0, in_hand: 3, problem: 0 },
          lines: 3,
          shipped: true,
        }}
      />,
    );
    expect(screen.getByText("all in hand · shipped")).toBeTruthy();
  });

  it("supports Smolensk hub and Evropochta transit statuses in StatusSelect", () => {
    render(
      <StatusSelect
        line={{ ...line, status: "at_smolensk", manual: true }}
        disabled={false}
        label="SmolenskStatus"
        onChange={jest.fn()}
      />,
    );
    expect((screen.getByLabelText("SmolenskStatus") as HTMLSelectElement).value).toBe("at_smolensk");
    expect(screen.getByText("At Smolensk hub")).toBeTruthy();
    expect(screen.getByText("Evropochta → BY")).toBeTruthy();
  });

  it("classifies Smolensk hub consistently and renders unknown arrival as on list", () => {
    expect(isSmolenskLine({ source: "ozon_ru_smolensk", arrival: null })).toBe(true);
    expect(
      isSmolenskLine({
        source: "ozon_ru_smolensk",
        arrival: {
          source: "ozon",
          title: "Item",
          qty: 1,
          covered: 1,
          state: "ready_for_pickup",
          statusText: null,
          from: null,
          to: null,
          text: null,
          pickupUntil: null,
          missed: null,
          lastEvent: null,
          gone: null,
          pickupHub: "final",
        },
      }),
    ).toBe(false);

    const unknownLine: ProcLine = {
      orderNumber: 970,
      sku: "SKU-1",
      name: "Test item",
      qty: 1,
      image: null,
      status: "ordered",
      auto: "ordered",
      assumed: false,
      manual: false,
      note: null,
      markedBy: null,
      eta: null,
      covered: 0,
      buyUrl: null,
      source: "ozon",
      sourceSku: null,
      purchases: [],
      arrival: {
        source: "ozon",
        title: "Test item",
        qty: 1,
        covered: 1,
        state: "unknown",
        statusText: null,
        from: null,
        to: null,
        text: null,
        pickupUntil: null,
        missed: null,
        lastEvent: null,
        gone: null,
        pickupHub: null,
      },
    };

    render(
      <LineRow line={unknownLine} where={{ view: "board" }} busy={false} act={jest.fn()} />,
    );
    expect(screen.getByText("Ozon · on list")).toBeTruthy();
  });
});
