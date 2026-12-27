import assert from "node:assert/strict";
import { test } from "node:test";
import { isPictureCreditNote, newestPicture, oldPictures, pictureOf } from "../src/lib/mapPicture.ts";

test("the small picture shows the same area as the map: a quarter of the size, two zoom levels out", () => {
  const view = { center: [101.715, 3] as [number, number], zoom: 13, bearing: 20, pitch: 30 };
  assert.deepEqual(pictureOf(view, 360, 802), { ...view, zoom: 11, width: 90, height: 201 });
});

test("only the credit note is silenced, not real map errors", () => {
  const note = "[Mbgl-MapSnapshotter] Could not generate attribution for snapshot size: 180 x 402. You are required to provide";
  assert.equal(isPictureCreditNote(note), true);
  assert.equal(isPictureCreditNote("[Mbgl-MapSnapshotter] Failed to load style"), false);
});

const KEEP = "file:///data/user/0/com.trackme.app/cache/BitmapUtils222.png";

const file = (name: string, modified: number) => ({ name, modified });

test("the picture on screen is kept and older ones go", () => {
  const files = [file("BitmapUtils111.png", 100), file("BitmapUtils222.png", 200)];
  assert.deepEqual(oldPictures(files, KEEP), ["BitmapUtils111.png"]);
});

test("a newer picture, just taken but not on screen yet, is never removed", () => {
  const files = [file("BitmapUtils222.png", 200), file("BitmapUtils333.png", 201), file("BitmapUtils444.png", 200)];
  assert.deepEqual(oldPictures(files, KEEP), []);
});

test("other files in the cache folder are left alone", () => {
  const files = [file("http-cache", 1), file("photo.png", 1), file("BitmapUtils.txt", 1), file("BitmapUtils222.png", 200)];
  assert.deepEqual(oldPictures(files, KEEP), []);
});

test("after a restart the newest saved picture is used, never another file", () => {
  const files = [
    { name: "BitmapUtils111.png", modified: 100 },
    { name: "BitmapUtils222.png", modified: 300 },
    { name: "BitmapUtils333.png", modified: 200 },
    { name: "photo.png", modified: 900 },
  ];
  assert.equal(newestPicture(files), "BitmapUtils222.png");
  assert.equal(newestPicture([{ name: "http-cache", modified: 5 }]), null);
});
