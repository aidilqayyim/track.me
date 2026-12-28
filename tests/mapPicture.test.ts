import assert from "node:assert/strict";
import { test } from "node:test";
import { newestPicture, oldPictures, pictureOf, sameView } from "../src/lib/mapPicture.ts";

test("the small picture shows the same area as the map: a quarter of the size, two zoom levels out", () => {
  const view = { center: [101.715, 3] as [number, number], zoom: 13, bearing: 20, pitch: 30 };
  assert.deepEqual(pictureOf(view, 360, 802, 1), { ...view, zoom: 11, width: 90, height: 201 });
  // The same area on a sharper screen, in more pixels.
  assert.deepEqual(pictureOf(view, 360, 802, 2.75), { ...view, zoom: 11, width: 180, height: 402 });
});

test("the small picture never asks for zoom 0 or less, which Mapbox would take as zoom 16", () => {
  const view = { center: [0, 0] as [number, number], zoom: 1, bearing: 0, pitch: 0 };
  assert.ok(pictureOf(view, 360, 802, 2).zoom > 0);
});

test("a view counts as moved only when the camera moved", () => {
  const view = { center: [101.715, 3] as [number, number], zoom: 13, bearing: 0, pitch: 0 };
  assert.equal(sameView(null, view), false);
  assert.equal(sameView(view, { ...view, center: [101.715 + 1e-9, 3] }), true);
  assert.equal(sameView(view, { ...view, center: [101.716, 3] }), false);
  assert.equal(sameView(view, { ...view, zoom: 13.5 }), false);
  assert.equal(sameView(view, { ...view, bearing: 20 }), false);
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
