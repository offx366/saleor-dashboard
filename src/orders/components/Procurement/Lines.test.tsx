import { fireEvent, render, screen } from "@testing-library/react";

import { type ProcLine } from "./api";
import { StatusSelect, SummaryPill } from "./Lines";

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
  it("labels the order by its lines", () => {
    render(
      <SummaryPill
        summary={{
          status: "at_pickup",
          label: "4/5 in hand · 1 at the pickup point",
          counts: { not_ordered: 0, ordered: 0, at_pickup: 1, in_hand: 4, problem: 0 },
          lines: 5,
          manual: 1,
        }}
      />,
    );
    expect(screen.getByText("4/5 in hand · 1 at the pickup point · manual")).toBeTruthy();
  });
});
