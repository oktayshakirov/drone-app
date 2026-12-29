import assert from "node:assert/strict";
import { test } from "node:test";
import { fileNameOf, isSavedName, newImageName } from "../src/services/documentImageName";

const oldPath =
  "file:///var/mobile/Containers/Data/Application/A69FB4BA-1886/Library/Caches/ImagePicker/292BCA91.heic";

test("a photo saved by version 1.7.0 is found by its name, not by its old folder", () => {
  assert.equal(isSavedName(oldPath), false);
  assert.equal(fileNameOf(oldPath), "292BCA91.heic");
});

test("only the short name of a kept photo is saved", () => {
  assert.equal(isSavedName("documents/1_a_5.jpg"), true);
  assert.equal(fileNameOf("documents/1_a_5.jpg"), "1_a_5.jpg");
});

test("every photo gets a new name with its own ending", () => {
  assert.equal(newImageName("17_ab", oldPath, 5), "17_ab_5.heic");
  assert.equal(newImageName("17_ab", "content://media/42", 6), "17_ab_6.jpg");
  assert.equal(newImageName("../17", "file:///x/y.JPEG?w=1", 7), "17_7.jpeg");
});
