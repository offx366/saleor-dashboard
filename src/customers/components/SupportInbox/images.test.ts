import { addImages, formatBytes, MAX_IMAGES, toAttachments } from "./images";

const png = (name: string): File => new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], name, { type: "image/png" });

describe("reply images", () => {
  it("keeps at most five images and refuses files that are not images", async () => {
    const files = [...Array.from({ length: 6 }, (_, i) => png(`p${i}.png`)), new File(["x"], "notes.txt", { type: "text/plain" })];
    const { images, refused } = await addImages([], files);

    expect(images).toHaveLength(MAX_IMAGES);
    expect(refused).toHaveLength(2);
    expect(refused.join(" ")).toMatch(/notes\.txt: not an image/);
    expect(toAttachments(images)[0]).toEqual({ filename: "p0.png", contentBase64: "iVBORw0KGgo=" });
  });

  it("formats sizes for people", () => {
    expect(formatBytes(800)).toBe("1 KB");
    expect(formatBytes(2.5 * 1024 * 1024)).toBe("2.5 MB");
  });
});
