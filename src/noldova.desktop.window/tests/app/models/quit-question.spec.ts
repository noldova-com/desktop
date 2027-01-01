/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { JsonException } from "@noldova/context.json";

import { QuitNotice } from "../../../src/app/models/quit-notice";
import { QuitQuestion } from "../../../src/app/models/quit-question";

describe("QuitQuestion", () => {
  it("reads the work in progress, whether the person chose to wait and whether it asks for an update, and shows at most five pieces of work", () => {
    const question = QuitQuestion.fromJson({ descriptions: ["One", "Two", "Three", "Four", "Five", "Six"], isWaiting: true, isUpdate: true });
    const short = new QuitQuestion(["One"], false, false);

    expect([question.shown, question.hiddenCount, question.isWaiting, question.isUpdate]).toEqual([["One", "Two", "Three", "Four", "Five"], 1, true, true]);
    expect([short.shown, short.hiddenCount, short.isWaiting, short.isUpdate]).toEqual([["One"], 0, false, false]);
  });

  it("reads why the app isn't closed yet when the question says so", () => {
    const notice = { title: "Busy", paragraphs: ["Wait."], quitText: "Quit now", losesText: true };

    const question = QuitQuestion.fromJson({ descriptions: [], isWaiting: false, isUpdate: false, notice, number: 3 });

    expect(question.notice).toEqual(new QuitNotice("Busy", ["Wait."], "Quit now", true));
    expect([question.number, QuitQuestion.fromJson({ descriptions: [], isWaiting: false, isUpdate: false, notice }).number]).toEqual([3, 0]);
    expect(QuitQuestion.fromJson({ descriptions: [], isWaiting: false, isUpdate: false }).notice).toBeNull();
    expect(() => QuitQuestion.fromJson({ descriptions: [], isWaiting: false, isUpdate: false, notice: { title: "Busy" } })).toThrow(JsonException);
  });

  it("refuses a question without its fields", () => {
    expect(() => QuitQuestion.fromJson({ descriptions: [] })).toThrow(JsonException);
    expect(() => QuitQuestion.fromJson({ isWaiting: false, isUpdate: false })).toThrow(JsonException);
    expect(() => QuitQuestion.fromJson({ descriptions: [], isWaiting: false })).toThrow(JsonException);
  });
});
