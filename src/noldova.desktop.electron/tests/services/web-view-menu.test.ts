/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import type { IWebViewMediaFlags, IWebViewMenuParams } from "@noldova/desktop.electron";
import { WebViewMenuAction } from "@noldova/desktop.protocol";

import { Resources } from "../../src/resources.js";
import { WebViewMenu } from "../../src/services/web-view-menu.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";
import { FakeWebViewMenuFrame } from "../fixtures/fake-web-view-menu-frame.fixture.js";
import { FakeWebViewSession } from "../fixtures/fake-web-view-session.fixture.js";
import { WebViewMenuParamsFixture } from "../fixtures/web-view-menu-params.fixture.js";

@TestClass
export class WebViewMenuTests {
  private static readonly neverAsync: () => Promise<void> = () => new Promise(() => undefined);
  private static readonly PLAYER: Partial<IWebViewMenuParams> = { mediaType: "video", srcURL: "https://example.com/a.mp4" };

  @TestMethod
  public tellsWhatIsUnderTheMenu(): void {
    const menu = new WebViewMenu(new FakeWebViewSession(), false, WebViewMenuTests.neverAsync);

    const link = menu.show(WebViewMenuParamsFixture.create({ linkURL: "https://example.com/next", linkText: "Next" })).toJson();
    const image = menu.show(WebViewMenuParamsFixture.create({
      mediaType: "image", srcURL: "https://example.com/a.png", hasImageContents: true, frameURL: "https://example.com/frame"
    })).toJson();
    const field = menu.show(WebViewMenuParamsFixture.create({
      isEditable: true, misspelledWord: "wrold", dictionarySuggestions: ["world", "wold"], selectionText: "wrold", menuSourceType: "keyboard"
    }, { canCopy: true, canPaste: true })).toJson();

    Assert.areEqual(JSON.stringify({ x: 40, y: 60, isKeyboard: false, page: "https://example.com/", link: "https://example.com/next", linkText: "Next",
      selection: "", isEditable: false, suggestions: [], actions: [] }), JSON.stringify(link));
    Assert.areEqual(JSON.stringify({ x: 40, y: 60, isKeyboard: false, page: "https://example.com/", frame: "https://example.com/frame", linkText: "",
      media: "Image", mediaAddress: "https://example.com/a.png", selection: "", isEditable: false, suggestions: [],
      actions: ["CopyImage"] }), JSON.stringify(image));
    Assert.areEqual(JSON.stringify({ x: 40, y: 60, isKeyboard: true, page: "https://example.com/", linkText: "", selection: "wrold", isEditable: true,
      word: "wrold", suggestions: ["world", "wold"], actions: ["Copy", "Paste", "ReplaceMisspelling", "AddToDictionary"] }), JSON.stringify(field));
  }

  @TestMethod
  public leavesOutAnAddressOverTheLimitOrWithoutMediaAndCutsLongTexts(): void {
    const menu = new WebViewMenu(new FakeWebViewSession(), false, WebViewMenuTests.neverAsync);
    const long = `data:image/png;base64,${"A".repeat(32_768)}`;

    const image = menu.show(WebViewMenuParamsFixture.create({
      mediaType: "image", srcURL: long, linkURL: long, linkText: "b".repeat(20_000), selectionText: "c".repeat(20_000)
    }));
    const plain = menu.show(WebViewMenuParamsFixture.create({
      srcURL: "https://example.com/a.png", frameURL: "https://example.com/", dictionarySuggestions: ["world"]
    }));

    Assert.areEqual("null null 16384 16384", `${String(image.link)} ${String(image.mediaAddress)} ${image.linkText.length} ${image.selection.length}`);
    Assert.areEqual("null null null 0", `${String(plain.media)} ${String(plain.mediaAddress)} ${String(plain.frame)} ${plain.suggestions.length}`);
  }

  @TestMethod
  public leavesOutAPasswordsSelectionEvenMaskedOrWhenTheMenuOpensBesideIt(): void {
    const menu = new WebViewMenu(new FakeWebViewSession(), false, WebViewMenuTests.neverAsync);
    const select = (selectionText: string, formControlType: string): string =>
      menu.show(WebViewMenuParamsFixture.create({ selectionText, formControlType })).selection;

    Assert.areEqual("||||• One|size", [
      select("•••", "input-password"), select("dummy", "input-password"), select("•••", "none"), select("◦■", "none"),
      select("• One", "none"), select("size", "input-text")
    ].join("|"));
  }

  @TestMethod
  public leavesOutAMisspelledWordInAFieldThatIsOrWasAPassword(): void {
    const menu = new WebViewMenu(new FakeWebViewSession(), false, WebViewMenuTests.neverAsync);
    const show = (formControlType: string): string => {
      const shown = menu.show(WebViewMenuParamsFixture.create(
        { isEditable: true, formControlType, misspelledWord: "wrold", dictionarySuggestions: ["world"], selectionText: "wrold" }, { canPaste: true }));
      return `${String(shown.word)} ${shown.suggestions.length} ${shown.actions.join(",")} ${shown.selection}`;
    };

    Assert.areEqual("null 0 Paste |wrold 1 Paste,ReplaceMisspelling,AddToDictionary wrold", `${show("input-password")}|${show("input-text")}`);
  }

  @TestMethod
  public async editsOnlyWhileTheMenusOwnFrameHasTheFocus(): Promise<void> {
    const places: readonly (FakeWebViewMenuFrame | null)[] = [
      new FakeWebViewMenuFrame(1, 3), null, new FakeWebViewMenuFrame(1, 2), new FakeWebViewMenuFrame(2, 3), new FakeWebViewMenuFrame(1, 4)
    ];
    const answers: string[] = [];
    for (const place of places) {
      const menu = new WebViewMenu(new FakeWebViewSession(), false, WebViewMenuTests.neverAsync);
      const contents = new FakeWebViewContents(1);
      const frame = new FakeWebViewMenuFrame(1, 3, new FakeWebViewMenuFrame(1, 2, new FakeWebViewMenuFrame(1, 1)));
      const shown = menu.show(WebViewMenuParamsFixture.create({ frame, misspelledWord: "wrold", dictionarySuggestions: ["world"] },
        { canUndo: true, canRedo: true, canCut: true, canCopy: true, canPaste: true, canDelete: true, canSelectAll: true, canEditRichly: true }));
      contents.focusedFrame = place;

      const ran = await Promise.all(shown.actions.filter(t => t !== WebViewMenuAction.AddToDictionary).map(t => menu.actAsync(contents, t, "world")));

      answers.push(`${ran.filter(t => t).length} of ${ran.length}, ${contents.calls.length}, ${frame.scripts.length}`);
    }

    Assert.areEqual("9 of 9, 9, 0|0 of 9, 0, 0|0 of 9, 0, 0|0 of 9, 0, 0|0 of 9, 0, 0", answers.join("|"));
  }

  @TestMethod
  public async givesTheFocusFromThePageBackToTheMenusFrameAndEditsOnlyOnceItIsThere(): Promise<void> {
    const other = new FakeWebViewMenuFrame(1, 9);
    const runAsync = async (isEditable: boolean, answer: unknown,
      change: (menu: WebViewMenu, contents: FakeWebViewContents, frame: FakeWebViewMenuFrame) => void): Promise<string> => {
      const menu = new WebViewMenu(new FakeWebViewSession(), false, WebViewMenuTests.neverAsync);
      const contents = new FakeWebViewContents(1);
      const page = new FakeWebViewMenuFrame(1, 1);
      const frame = new FakeWebViewMenuFrame(1, 3, page);
      contents.focusedFrame = page;
      menu.show(WebViewMenuParamsFixture.create({ frame, isEditable }, { canPaste: true }));
      frame.onScript = () => {
        contents.focusedFrame = frame;
        change(menu, contents, frame);
        return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
      };
      const hasRun = await menu.actAsync(contents, WebViewMenuAction.Paste, undefined);
      return `${String(hasRun)} ${contents.calls.length} ${frame.scripts.length}`;
    };

    const answers = [
      await runAsync(true, true, () => undefined),
      await runAsync(false, true, () => undefined),
      await runAsync(false, false, () => undefined),
      await runAsync(true, false, () => undefined),
      await runAsync(true, new Error("gone"), () => undefined),
      await runAsync(true, true, (_menu, contents) => {
        contents.focusedFrame = other;
      }),
      await runAsync(true, true, (_menu, contents) => {
        contents.focusedFrame = null;
      }),
      await runAsync(true, true, menu => menu.clear()),
      await runAsync(true, true, menu => {
        menu.show(WebViewMenuParamsFixture.create({}, { canPaste: true }));
      }),
      await runAsync(true, true, (_menu, _contents, frame) => frame.moveTo(1, 5))
    ];

    Assert.areEqual("true 1 2,true 1 1,false 0 1,false 0 2,false 0 2,false 0 2,false 0 2,false 0 2,false 0 2,false 0 2", answers.join(","));
  }

  @TestMethod
  public async answersFalseWhenTheMenusFrameNeverAnswersAndStopsWaitingOnceItDoes(): Promise<void> {
    const waits: string[] = [];
    const signals: AbortSignal[] = [];
    const runAsync = async (waitAsync: () => Promise<void>, answer: Promise<unknown>): Promise<boolean> => {
      const menu = new WebViewMenu(new FakeWebViewSession(), false, (milliseconds, signal) => {
        waits.push(String(milliseconds));
        signals.push(signal);
        return waitAsync();
      });
      const contents = new FakeWebViewContents(1);
      const page = new FakeWebViewMenuFrame(1, 1);
      const frame = new FakeWebViewMenuFrame(1, 3, page);
      contents.focusedFrame = page;
      menu.show(WebViewMenuParamsFixture.create({ frame, isEditable: true }, { canPaste: true }));
      frame.onScript = () => {
        contents.focusedFrame = frame;
        return answer;
      };
      return await menu.actAsync(contents, WebViewMenuAction.Paste, undefined);
    };

    const late = await runAsync(() => Promise.resolve(), new Promise(() => undefined));
    const stopped = await runAsync(() => Promise.reject(new Error("stopped")), new Promise(() => undefined));
    const answered = await runAsync(WebViewMenuTests.neverAsync, Promise.resolve(true));

    Assert.areEqual("false,false,true", [late, stopped, answered].join(","));
    Assert.areEqual("1000,1000,1000", waits.join(","));
    Assert.isTrue(signals.every(t => t.aborted));
  }

  @TestMethod
  public async remembersTheFieldOfAMenuInAFrameAndGivesEachScriptTheTimeItHasToRunBy(): Promise<void> {
    let time = 5_000;
    const menu = new WebViewMenu(new FakeWebViewSession(), false, WebViewMenuTests.neverAsync, () => time);
    const contents = new FakeWebViewContents(1);
    const page = new FakeWebViewMenuFrame(1, 1);
    const frame = new FakeWebViewMenuFrame(1, 3, page);
    contents.focusedFrame = page;

    menu.show(WebViewMenuParamsFixture.create({ frame: page, isEditable: true }));
    menu.show(WebViewMenuParamsFixture.create({ frame }));
    const before = page.scripts.length + frame.scripts.length;
    menu.show(WebViewMenuParamsFixture.create({ frame, isEditable: true, formControlType: "input-text" }, { canPaste: true }));
    time = 9_000;
    await menu.actAsync(contents, WebViewMenuAction.Paste, undefined);

    Assert.areEqual(0, before);
    const expected = [Resources.formatMenuFieldScript(3, "input-text", 6_000), Resources.formatMenuFocusScript(3, true, 10_000)];
    Assert.areEqual(expected.join("|"), frame.scripts.join("|"));
  }

  @TestMethod
  public offersTheEditsTheEngineCanDoAndInspectingOnlyWhereItIsAllowed(): void {
    const all = { canUndo: true, canRedo: true, canCut: true, canCopy: true, canPaste: true, canDelete: true, canSelectAll: true, canEditRichly: true };
    const menu = new WebViewMenu(new FakeWebViewSession(), true, WebViewMenuTests.neverAsync);

    const every = menu.show(WebViewMenuParamsFixture.create({}, all)).actions.join(",");
    const rich = menu.show(WebViewMenuParamsFixture.create({}, { canEditRichly: true })).actions.join(",");
    const phrase = menu.show(WebViewMenuParamsFixture.create({ misspelledWord: "two words" })).actions.join(",");

    Assert.areEqual("Undo,Redo,Cut,Copy,Paste,PasteAndMatchStyle,Delete,SelectAll,Inspect", every);
    Assert.areEqual("Inspect|Inspect", `${rich}|${phrase}`);
  }

  @TestMethod
  public offersWhatAVideoOrASoundCanDoNowInThePageOrAFrameOfItsOrigin(): void {
    const menu = new WebViewMenu(new FakeWebViewSession(), false, WebViewMenuTests.neverAsync);
    const player = WebViewMenuTests.PLAYER;
    const capable = { hasAudio: true, canLoop: true, canToggleControls: true };
    const show = (params: Partial<IWebViewMenuParams>, flags: Partial<IWebViewMediaFlags>): string =>
      menu.show(WebViewMenuParamsFixture.create(params, {}, flags)).actions.join(",");

    Assert.areEqual("PlayMedia,MuteMedia,LoopMedia,ShowMediaControls", show(player, { ...capable, isPaused: true }));
    Assert.areEqual("PauseMedia,UnmuteMedia,StopLoopingMedia,HideMediaControls",
      show(player, { ...capable, isMuted: true, isLooping: true, isControlsVisible: true }));
    Assert.areEqual("PauseMedia", show({ ...player, mediaType: "audio", frameURL: "https://example.com/frame" }, {}));
    Assert.areEqual("||||", [
      show({ ...player, menuSourceType: "keyboard" }, capable),
      show(player, { ...capable, inError: true }),
      show({ ...player, frameURL: "https://example.net/" }, capable),
      show({ ...player, pageURL: "about:blank", frameURL: "about:srcdoc" }, capable),
      show({ mediaType: "image", hasImageContents: true, frameURL: "not an address" }, capable)
    ].join("|"));
  }

  @TestMethod
  public async runsEachEditOnThePage(): Promise<void> {
    const menu = new WebViewMenu(new FakeWebViewSession(), false, WebViewMenuTests.neverAsync);
    const contents = new FakeWebViewContents(1);
    const shown = menu.show(WebViewMenuParamsFixture.create({},
      { canUndo: true, canRedo: true, canCut: true, canCopy: true, canPaste: true, canDelete: true, canSelectAll: true, canEditRichly: true }));

    const answers = await Promise.all(shown.actions.map(t => menu.actAsync(contents, t, undefined)));

    Assert.areEqual("undo,redo,cut,copy,paste,pasteAndMatchStyle,delete,selectAll", contents.calls.join(","));
    Assert.isTrue(answers.length === 8 && answers.every(t => t));
  }

  @TestMethod
  public async replacesTheWordOnlyWithASuggestionAndAddsItToTheProfilesDictionary(): Promise<void> {
    const session = new FakeWebViewSession();
    const menu = new WebViewMenu(session, false, WebViewMenuTests.neverAsync);
    const contents = new FakeWebViewContents(1);
    menu.show(WebViewMenuParamsFixture.create({ isEditable: true, misspelledWord: "wrold", dictionarySuggestions: ["world"] }));

    const answers = [
      await menu.actAsync(contents, WebViewMenuAction.ReplaceMisspelling, "world"),
      await menu.actAsync(contents, WebViewMenuAction.ReplaceMisspelling, "other"),
      await menu.actAsync(contents, WebViewMenuAction.ReplaceMisspelling, undefined),
      await menu.actAsync(contents, WebViewMenuAction.AddToDictionary, undefined)
    ];
    session.takesWords = false;
    answers.push(await menu.actAsync(contents, WebViewMenuAction.AddToDictionary, undefined));

    Assert.areEqual("true,false,false,true,false", answers.join(","));
    Assert.areEqual("replaceMisspelling world", contents.calls.join(","));
    Assert.areEqual("add wrold,add wrold", session.spellCalls.join(","));
  }

  @TestMethod
  public async actsOnTheImageTheElementOrTheMediaAtTheMenusPoint(): Promise<void> {
    const menu = new WebViewMenu(new FakeWebViewSession(), true, WebViewMenuTests.neverAsync);
    const contents = new FakeWebViewContents(1);
    contents.zoomFactor = 2;
    contents.onIsolated = () => Promise.resolve(true);
    menu.notePress({ type: "mouseDown", x: 40, y: 60 });
    menu.notePress({ type: "mouseUp", x: 50, y: 70 });

    menu.show(WebViewMenuParamsFixture.create({ x: 440, y: 260, mediaType: "image", hasImageContents: true }));
    const copied = await menu.actAsync(contents, WebViewMenuAction.CopyImage, undefined);
    const inspected = await menu.actAsync(contents, WebViewMenuAction.Inspect, undefined);
    menu.show(WebViewMenuParamsFixture.create({ ...WebViewMenuTests.PLAYER, x: 440, y: 260 }, {}, { isPaused: true }));
    menu.notePress({ type: "mouseDown", x: 1, y: 2 });
    const played = await menu.actAsync(contents, WebViewMenuAction.PlayMedia, undefined);
    contents.onIsolated = () => Promise.resolve(false);
    const gone = await menu.actAsync(contents, WebViewMenuAction.PlayMedia, undefined);
    contents.onIsolated = () => Promise.reject(new Error("closed"));
    const failed = await menu.actAsync(contents, WebViewMenuAction.PlayMedia, undefined);

    Assert.areEqual("true,true,true,false,false", [copied, inspected, played, gone, failed].join(","));
    Assert.areEqual("copyImageAt 440 260,inspectElement 440 260", contents.calls.join(","));
    Assert.areEqual(3, contents.isolated.length);
    Assert.isTrue(contents.isolated.every(t => t.startsWith("noldova.media ") && t.includes("find(document, 20, 30)") && t.includes("switch (\"PlayMedia\")")));
  }

  @TestMethod
  public async runsNoActionOnceItsFrameOrOneAroundItHoldsAnotherDocumentOrIsGone(): Promise<void> {
    const changes: readonly ((page: FakeWebViewMenuFrame, outer: FakeWebViewMenuFrame, inner: FakeWebViewMenuFrame) => void)[] = [
      () => undefined,
      (_page, _outer, inner) => inner.moveTo(2, 3),
      (_page, _outer, inner) => inner.moveTo(1, 4),
      (_page, outer) => outer.moveTo(2, 2),
      page => page.moveTo(2, 1),
      (_page, _outer, inner) => {
        inner.detached = true;
      },
      (_page, outer) => {
        outer.destroyed = true;
      }
    ];
    const answers: string[] = [];
    for (const change of changes) {
      const contents = new FakeWebViewContents(1);
      contents.focusedFrame = new FakeWebViewMenuFrame(1, 3);
      contents.onIsolated = () => Promise.resolve(true);
      const session = new FakeWebViewSession();
      const menu = new WebViewMenu(session, true, WebViewMenuTests.neverAsync);
      const page = new FakeWebViewMenuFrame(1, 1);
      const outer = new FakeWebViewMenuFrame(1, 2, page);
      const inner = new FakeWebViewMenuFrame(1, 3, outer);
      const params = { ...WebViewMenuTests.PLAYER, frame: inner, misspelledWord: "wrold" };
      const shown = menu.show(WebViewMenuParamsFixture.create(params, { canCopy: true }, { isPaused: true }));
      change(page, outer, inner);

      const ran = await Promise.all(shown.actions.map(t => menu.actAsync(contents, t, undefined)));

      answers.push(`${ran.filter(t => t).length} ${contents.calls.length + contents.isolated.length + session.spellCalls.length}`);
    }

    Assert.areEqual("4 4|0 0|0 0|0 0|0 0|0 0|0 0", answers.join("|"));
  }

  @TestMethod
  public offersNothingWhenTheMenusFrameHasAlreadyGone(): void {
    const menu = new WebViewMenu(new FakeWebViewSession(), true, WebViewMenuTests.neverAsync);

    const shown = menu.show(WebViewMenuParamsFixture.create({ frame: null, linkURL: "https://example.com/next" }, { canCopy: true }));

    Assert.areEqual("https://example.com/next 0", `${String(shown.link)} ${shown.actions.length}`);
  }

  @TestMethod
  public async refusesAnActionTheShownMenuDoesNotOffer(): Promise<void> {
    const menu = new WebViewMenu(new FakeWebViewSession(), false, WebViewMenuTests.neverAsync);
    const contents = new FakeWebViewContents(1);

    const before = await menu.actAsync(contents, WebViewMenuAction.Copy, undefined);
    menu.show(WebViewMenuParamsFixture.create({}, { canCopy: true }));
    const refused = [
      await menu.actAsync(contents, WebViewMenuAction.Inspect, undefined), await menu.actAsync(contents, WebViewMenuAction.Paste, undefined),
      await menu.actAsync(contents, "copy", undefined)
    ];
    menu.clear();
    const after = await menu.actAsync(contents, WebViewMenuAction.Copy, undefined);

    Assert.areEqual("false,false,false,false,false", [before, ...refused, after].join(","));
    Assert.areEqual(0, contents.calls.length);
  }
}
