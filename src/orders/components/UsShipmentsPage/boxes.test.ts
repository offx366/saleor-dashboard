import { type Board, type BoardOrder } from "./api";
import {
  boxesFromProposal,
  boxOf,
  createBox,
  type DraftBox,
  pruneBoxes,
  putInBox,
  repairName,
  setBoxGrams,
  splitBox,
  takeOut,
} from "./boxes";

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

  it("keeps orders open on the box's route, waiting ones too, and drops the rest", () => {
    const { boxes, box } = createBox(empty, "KZ_box");
    const filled = putInBox(putInBox(putInBox(boxes, box.id, 1), box.id, 2), box.id, 3);
    const board = {
      routes: [{ route: "KZ_box", ready: [{ number: 2 } as BoardOrder], waiting: [{ number: 3 } as BoardOrder] }],
    } as unknown as Board;

    expect(pruneBoxes(filled, board)[0].orders).toEqual([2, 3]);
  });

  it("keeps a Kazakhstan box as Alexander's parcel: CDEK and Ozon/WB orders alike", () => {
    const { boxes, box } = createBox(empty, "KZ_box");
    const filled = putInBox(putInBox(putInBox(boxes, box.id, 1), box.id, 2), box.id, 7);
    const board = {
      routes: [
        { route: "KZ_box", ready: [{ number: 1 } as BoardOrder], waiting: [] },
        { route: "KZ_mp", ready: [], waiting: [{ number: 2 } as BoardOrder] },
        { route: "UK_box", ready: [{ number: 7 } as BoardOrder], waiting: [] },
      ],
    } as unknown as Board;

    expect(pruneBoxes(filled, board)[0].orders).toEqual([1, 2]);
    expect(boxOf(filled, 2, "KZ_mp")?.id).toBe(box.id);
    expect(boxOf(filled, 7, "UK_box")).toBeUndefined();
  });
});

describe("boxes from the automatic distribution", () => {
  it("numbers boxes per route and keeps their orders", () => {
    const boxes = boxesFromProposal([
      { route: "UK_box", orders: [1, 2], grams: 1000, goodsUsd: 100, postUsd: 30 },
      { route: "KZ_box", orders: [3], grams: 500, goodsUsd: 50, postUsd: 20 },
      { route: "UK_box", orders: [4], grams: 500, goodsUsd: 50, postUsd: 20 },
    ]);

    expect(boxes.map(box => [box.name, box.orders])).toEqual([
      ["UK box 1", [1, 2]],
      ["Kazakhstan box 1", [3]],
      ["UK box 2", [4]],
    ]);
  });
});

describe("repairName", () => {
  it("names a box made by a page that did not know its route yet", () => {
    const box = { id: "x", route: "PL_box" as const, name: "undefined 1", orders: [774] };

    expect(repairName(box).name).toBe("Poland box (Meest) 1");
    expect(repairName({ ...box, name: "Poland box (Meest) 2" }).name).toBe("Poland box (Meest) 2");
  });
});

describe("weighed boxes", () => {
  it("keeps the weight until the box contents change", () => {
    const { boxes, box } = createBox(empty, "PL_box");
    const filled = setBoxGrams(putInBox(putInBox(boxes, box.id, 774), box.id, 776), box.id, 4950);

    expect(filled[0].grams).toBe(4950);
    expect(putInBox(filled, box.id, 776)[0].grams).toBe(4950);
    expect(takeOut(filled, 776)[0].grams).toBeNull();
  });
});

describe("splitBox", () => {
  it("keeps the first group and makes a new box for each other group", () => {
    const { boxes, box } = createBox(empty, "UK_box");
    const filled = [774, 776, 836].reduce((current, n) => putInBox(current, box.id, n), boxes);
    const split = splitBox(filled, box.id, [[774, 836], [776]]);

    expect(split).toHaveLength(2);
    expect(split[0].orders).toEqual([774, 836]);
    expect(split[1].orders).toEqual([776]);
    expect(split[1].route).toBe("UK_box");
  });
});
