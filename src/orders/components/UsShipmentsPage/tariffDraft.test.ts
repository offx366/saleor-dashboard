import { parseDraft, toDraft } from "./tariffDraft";

describe("parseDraft", () => {
  it("reads numbers with a comma or a dot", () => {
    expect(parseDraft("100")).toEqual({ value: 100 });
    expect(parseDraft("55,81")).toEqual({ value: 55.81 });
    expect(parseDraft("").error).toBeDefined();
    expect(parseDraft("-1").error).toBeDefined();
  });

  it("sorts table rows and rejects a weight given twice", () => {
    expect(parseDraft([["10000", "76.19"], ["5000", "55,81"]])).toEqual({
      value: [
        [5000, 55.81],
        [10000, 76.19],
      ],
    });
    expect(parseDraft([["5000", "1"], ["5000", "2"]]).error).toBeDefined();
    expect(parseDraft([["", "1"]]).error).toBeDefined();
  });

  it("round-trips a saved table", () => {
    expect(parseDraft(toDraft([[5000, 53.85]]))).toEqual({ value: [[5000, 53.85]] });
  });
});
