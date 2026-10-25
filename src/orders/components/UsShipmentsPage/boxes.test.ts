import { type Board, type BoardOrder } from "./api";
import { boxOf, createBox, type DraftBox, pruneBoxes, putInBox, takeOut } from "./boxes";

const empty: DraftBox[] = [];

describe("draft boxes", () => {
  it("numbers new boxes per route", () => {
    const first = createBox(empty, "UK_box");
    const second = createBox(first.boxes, "UK_box");
    const kz = createBox(second.boxes, "KZ_box");

    expect([first.box.name, second.box.name, kz.box.name]).toEqual(["UK box 1", "UK box 2", "Kazakhstan box 1"]);
  });

  it("keeps an order in one box only", () => {
    const { boxes: one, box: a } = createBox(empty, "UK_box");
    const { boxes: two, box: b } = createBox(one, "UK_box");
    const moved = putInBox(putInBox(two, a.id, 826), b.id, 826);

    expect(moved.find(box => box.id === a.id)?.orders).toEqual([]);
    expect(moved.find(box => box.id === b.id)?.orders).toEqual([826]);
    expect(boxOf(moved, 826, "UK_box")?.id).toBe(b.id);
    expect(takeOut(moved, 826).every(box => box.orders.length === 0)).toBe(true);
  });

  it("drops orders that are no longer ready on the box's route", () => {
    const { boxes, box } = createBox(empty, "KZ_box");
    const filled = putInBox(putInBox(boxes, box.id, 1), box.id, 2);
    const board = {
      routes: [{ route: "KZ_box", ready: [{ number: 2 } as BoardOrder], waiting: [] }],
    } as unknown as Board;

    expect(pruneBoxes(filled, board)[0].orders).toEqual([2]);
  });
});
