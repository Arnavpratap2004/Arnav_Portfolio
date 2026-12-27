import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import sharp from "sharp";

const fixture = {
  "glass-desktop": [1120, 896, "76f9554bff2b9291a7913fab5ea47cbd17752fb58c0c30292265bebdd013fcba"],
  "glass-mobile": [360, 1250, "f669579f7bb38c034c3894d590fe8d74e696024cf812cec920a25be6fd3df232"],
  "line-waves": [1160, 920, "9a309f7bbb9897fb9a98c3299e893b1392c3a76f2180adbcfd348f0414f2cebd"],
  "particle-nebula": [1280, 800, "0b1daf07722da6d92c71aaecd58792ed2eeffb3f7fcae1e1af3820131a1fbcf7"],
};

for (const [slug, [w, h, expectedDigest]] of Object.entries(fixture)) {
  test(`Original fallback art is decodable, detailed, and reproducible: ${slug}`, async () => {
    const file = await readFile(new URL(`../../../public/fallback/${slug}.webp`, import.meta.url));
    assert.equal(createHash("sha256").update(file).digest("hex"), expectedDigest);
    assert.ok(file.length <= 175 * 1024);
    const image = sharp(file);
    const { width, height, format, hasAlpha } = await image.metadata();
    assert.deepEqual([width, height, format, hasAlpha], [w, h, "webp", false]);
    const { channels } = await image.stats();
    assert.ok(channels.every((c) => c.stdev > 8), "poster must not be an empty or flat fill");
  });
}
