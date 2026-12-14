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

import { WebViewMenu } from "../../src/services/web-view-menu.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";
import { FakeWebViewMenuFrame } from "../fixtures/fake-web-view-menu-frame.fixture.js";
import { FakeWebViewSession } from "../fixtures/fake-web-view-session.fixture.js";
import { WebViewMenuParamsFixture } from "../fixtures/web-view-menu-params.fixture.js";

@TestClass
export class WebViewMenuTests {
  private static readonly PLAYER: Partial<IWebViewMenuParams> = { mediaType: "video", srcURL: "https://example.com/a.mp4" };

  @TestMethod
  public tellsWhatIsUnderTheMenu(): void {
    const menu = new WebViewMenu(new FakeWebViewSession(), false);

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
    const menu = new WebViewMenu(new FakeWebViewSession(), false);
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
    const menu = new WebViewMenu(new FakeWebViewSession(), false);
    const select = (selectionText: string, formControlType: string): string =>
      menu.show(WebViewMenuParamsFixture.create({ selectionText, formControlType })).selection;

    Assert.areEqual("||||• One|size", [
      select("•••", "input-password"), select("dummy", "input-password"), select("•••", "none"), select("◦■", "none"),
      select("• One", "none"), select("size", "input-text")
    ].join("|"));
  }

  @TestMethod
  public offersTheEditsTheEngineCanDoAndInspectingOnlyWhereItIsAllowed(): void {
    const all = { canUndo: true, canRedo: true, canCut: true, canCopy: true, canPaste: true, canDelete: true, canSelectAll: true, canEditRichly: true };
    const menu = new WebViewMenu(new FakeWebViewSession(), true);

    const every = menu.show(WebViewMenuParamsFixture.create({}, all)).actions.join(",");
    const rich = menu.show(WebViewMenuParamsFixture.create({}, { canEditRichly: true })).actions.join(",");
    const phrase = menu.show(WebViewMenuParamsFixture.create({ misspelledWord: "two words" })).actions.join(",");

    Assert.areEqual("Undo,Redo,Cut,Copy,Paste,PasteAndMatchStyle,Delete,SelectAll,Inspect", every);
    Assert.areEqual("Inspect|Inspect", `${rich}|${phrase}`);
  }

  @TestMethod
  public offersWhatAVideoOrASoundCanDoNowInThePageOrAFrameOfItsOrigin(): void {
    const menu = new WebViewMenu(new FakeWebViewSession(), false);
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
    const menu = new WebViewMenu(new FakeWebViewSession(), false);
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
    const menu = new WebViewMenu(session, false);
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
    const menu = new WebViewMenu(new FakeWebViewSession(), true);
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
      contents.onIsolated = () => Promise.resolve(true);
      const session = new FakeWebViewSession();
      const menu = new WebViewMenu(session, true);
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
    const menu = new WebViewMenu(new FakeWebViewSession(), true);

    const shown = menu.show(WebViewMenuParamsFixture.create({ frame: null, linkURL: "https://example.com/next" }, { canCopy: true }));

    Assert.areEqual("https://example.com/next 0", `${String(shown.link)} ${shown.actions.length}`);
  }

  @TestMethod
  public async refusesAnActionTheShownMenuDoesNotOffer(): Promise<void> {
    const menu = new WebViewMenu(new FakeWebViewSession(), false);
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
