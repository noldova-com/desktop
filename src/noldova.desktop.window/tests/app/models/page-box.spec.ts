/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import { PageBox } from "../../../src/app/models/page-box";
import { PageBoxAnswer } from "../../../src/app/models/page-box-answer";
import { PageBoxOutcome } from "../../../src/app/enums/page-box-outcome";

describe("PageBox", () => {
  it.each([
    ["Message", "example.com", "example.com says"], ["Confirm", "example.com", "example.com asks"], ["Prompt", null, "This page asks"], ["Message", null, "This page says"]
  ])("names who opened a %s of %s", (kind, host, title) => {
    const box = PageBox.fromJson(JsonReader.parse(JSON.stringify({ id: 3, kind, host, text: "Go on?", preset: "Untitled", offersStop: true })));

    expect(box.title).toBe(title);
    expect([box.id, box.text, box.preset, box.offersStop]).toEqual([3, "Go on?", "Untitled", true]);
  });

  it("gives an answer with the box's number", () => {
    expect(new PageBoxAnswer(PageBoxOutcome.Shown).toJson(3)).toEqual({ id: 3, outcome: "Shown", text: "", stops: false });
    expect(new PageBoxAnswer(PageBoxOutcome.Accepted, "Ideas", true).toJson(4)).toEqual({ id: 4, outcome: "Accepted", text: "Ideas", stops: true });
  });
});
