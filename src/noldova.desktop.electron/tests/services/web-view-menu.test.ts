/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import type { IWebViewMediaFlags, IWebViewMenuFrame, IWebViewMenuParams } from "@noldova/desktop.electron";
import { WebViewDownloadRules, WebViewDownloads, WebViewMenuAction } from "@noldova/desktop.protocol";

import { Resources } from "../../src/resources.js";
import { WebViewDownloadGate } from "../../src/services/web-view-download-gate.js";
import { WebViewMenu } from "../../src/services/web-view-menu.js";
import { WebViewPictureSaver } from "../../src/services/web-view-picture-saver.js";
import { CrashedWebViewFrame } from "../fixtures/crashed-web-view-frame.fixture.js";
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
    const menu = new WebViewMenu(new FakeWebViewSession(), null, WebViewMenuTests.neverAsync);

    const link = menu.show(WebViewMenuParamsFixture.create({ linkURL: "https://example.com/next", linkText: "Next" })).toJson();
    const image = menu.show(WebViewMenuParamsFixture.create({
      mediaType: "image", srcURL: "https://example.com/a.png", hasImageContents: true, frameURL: "https://example.com/frame"
    })).toJson();
    const field = menu.show(WebViewMenuParamsFixture.create({
      isEditable: true, misspelledWord: "wrold", dictionarySuggestions: ["world", "wold"], selectionText: "wrold", menuSourceType: "keyboard"
    }, { canCopy: true, canPaste: true })).toJson();

    Assert.areEqual(JSON.stringify({ number: 1, x: 40, y: 60, isKeyboard: false, page: "https://example.com/", link: "https://example.com/next", linkText: "Next",
      selection: "", isEditable: false, suggestions: [], actions: [] }), JSON.stringify(link));
    Assert.areEqual(JSON.stringify({ number: 2, x: 40, y: 60, isKeyboard: false, page: "https://example.com/", frame: "https://example.com/frame", linkText: "",
      media: "Image", mediaAddress: "https://example.com/a.png", selection: "", isEditable: false, suggestions: [],
      actions: ["CopyImage"] }), JSON.stringify(image));
    Assert.areEqual(JSON.stringify({ number: 3, x: 40, y: 60, isKeyboard: true, page: "https://example.com/", linkText: "", selection: "wrold", isEditable: true,
      word: "wrold", suggestions: ["world", "wold"], actions: ["Copy", "Paste", "ReplaceMisspelling", "AddToDictionary"] }), JSON.stringify(field));
  }

  @TestMethod
  public leavesOutAnAddressOverTheLimitOrWithoutMediaAndCutsLongTexts(): void {
    const menu = new WebViewMenu(new FakeWebViewSession(), null, WebViewMenuTests.neverAsync);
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
    const menu = new WebViewMenu(new FakeWebViewSession(), null, WebViewMenuTests.neverAsync);
    const select = (selectionText: string, formControlType: string): string =>
      menu.show(WebViewMenuParamsFixture.create({ selectionText, formControlType })).selection;

    Assert.areEqual("||||• One|size", [
      select("•••", "input-password"), select("dummy", "input-password"), select("•••", "none"), select("◦■", "none"),
      select("• One", "none"), select("size", "input-text")
    ].join("|"));
  }

  @TestMethod
  public leavesOutAMisspelledWordInAFieldThatIsOrWasAPassword(): void {
    const menu = new WebViewMenu(new FakeWebViewSession(), null, WebViewMenuTests.neverAsync);
    const show = (formControlType: string): string => {
      const shown = menu.show(WebViewMenuParamsFixture.create(
        { isEditable: true, formControlType, misspelledWord: "wrold", dictionarySuggestions: ["world"], selectionText: "wrold" }, { canPaste: true }));
      return `${String(shown.word)} ${shown.suggestions.length} ${shown.actions.join(",")} ${shown.selection}`;
    };

    Assert.areEqual("null 0 Paste |wrold 1 Paste,ReplaceMisspelling,AddToDictionary wrold", `${show("input-password")}|${show("input-text")}`);
  }

  @TestMethod
  public offersNothingForAFrameThatCrashed(): void {
    const menu = new WebViewMenu(new FakeWebViewSession(), null, WebViewMenuTests.neverAsync);

    const shown = menu.show(WebViewMenuParamsFixture.create({ frame: new CrashedWebViewFrame(), isEditable: true }, { canCopy: true, canPaste: true }));

    Assert.areEqual(0, shown.actions.length);
  }

  @TestMethod
  public async editsOnlyWhileTheMenusOwnFrameHasTheFocus(): Promise<void> {
    const places: readonly (IWebViewMenuFrame | null)[] = [
      new FakeWebViewMenuFrame(1, 3), null, new FakeWebViewMenuFrame(1, 2), new FakeWebViewMenuFrame(2, 3), new FakeWebViewMenuFrame(1, 4), new CrashedWebViewFrame()
    ];
    const answers: string[] = [];
    for (const place of places) {
      const menu = new WebViewMenu(new FakeWebViewSession(), null, WebViewMenuTests.neverAsync);
      const contents = new FakeWebViewContents(1);
      const frame = new FakeWebViewMenuFrame(1, 3, new FakeWebViewMenuFrame(1, 2, new FakeWebViewMenuFrame(1, 1)));
      const params = WebViewMenuParamsFixture.create({ frame, isEditable: true, misspelledWord: "wrold", dictionarySuggestions: ["world"] },
        { canUndo: true, canRedo: true, canCut: true, canCopy: true, canPaste: true, canDelete: true, canSelectAll: true, canEditRichly: true });
      const actions = menu.show(params).actions;
      contents.focusedFrame = place;

      const ran: boolean[] = [];
      for (const action of actions.filter(t => t !== WebViewMenuAction.AddToDictionary))
        ran.push(await menu.actAsync(contents, menu.show(params).number, action, "world"));

      answers.push(`${ran.filter(t => t).length} of ${ran.length}, ${contents.calls.length}, ${frame.scripts.filter(t => t.includes("preventScroll")).length}`);
    }

    Assert.areEqual("9 of 9, 9, 0|0 of 9, 0, 0|0 of 9, 0, 0|0 of 9, 0, 0|0 of 9, 0, 0|0 of 9, 0, 0", answers.join("|"));
  }

  @TestMethod
  public async givesTheFocusFromThePageBackToTheMenusFrameAndEditsOnlyOnceItIsThere(): Promise<void> {
    const other = new FakeWebViewMenuFrame(1, 9);
    const runAsync = async (isEditable: boolean, answer: unknown,
      change: (menu: WebViewMenu, contents: FakeWebViewContents, frame: FakeWebViewMenuFrame) => void): Promise<string> => {
      const menu = new WebViewMenu(new FakeWebViewSession(), null, WebViewMenuTests.neverAsync);
      const contents = new FakeWebViewContents(1);
      const page = new FakeWebViewMenuFrame(1, 1);
      const frame = new FakeWebViewMenuFrame(1, 3, page);
      contents.focusedFrame = page;
      const { number } = menu.show(WebViewMenuParamsFixture.create({ frame, isEditable }, { canCopy: true }));
      frame.onScript = () => {
        contents.focusedFrame = frame;
        change(menu, contents, frame);
        return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
      };
      const hasRun = await menu.actAsync(contents, number, isEditable ? WebViewMenuAction.Paste : WebViewMenuAction.Copy, undefined);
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
      await runAsync(true, true, (_menu, _contents, frame) => frame.moveTo(1, 5)),
      await runAsync(true, true, menu => menu.noteAgentInput())
    ];

    Assert.areEqual("true 1 2,true 1 1,false 0 1,false 0 2,false 0 2,false 0 2,false 0 2,false 0 2,false 0 2,false 0 2,false 0 2", answers.join(","));
  }

  @TestMethod
  public async givesAFieldInAFrameItsFocusBackOnceTheMenuIsLeftAndOnlyForThePersonsLastMenuThere(): Promise<void> {
    const runAsync = async (isEditable: boolean, change: (menu: WebViewMenu, contents: FakeWebViewContents, frame: FakeWebViewMenuFrame) => void,
      answer: boolean = true, number: number = 1): Promise<string> => {
      const menu = new WebViewMenu(new FakeWebViewSession(), null, WebViewMenuTests.neverAsync);
      const contents = new FakeWebViewContents(1);
      const page = new FakeWebViewMenuFrame(1, 1);
      const frame = new FakeWebViewMenuFrame(1, 3, page);
      contents.focusedFrame = page;
      menu.show(WebViewMenuParamsFixture.create({ frame, isEditable }));
      frame.onScript = () => Promise.resolve(answer);
      change(menu, contents, frame);
      const isBack = await menu.returnFocusAsync(contents, number);
      return `${String(isBack)} ${frame.scripts.filter(t => t.includes("preventScroll")).length}`;
    };

    const answers = [
      await runAsync(true, () => undefined),
      await runAsync(true, () => undefined, false),
      await runAsync(false, () => undefined),
      await runAsync(true, () => undefined, true, 2),
      await runAsync(true, menu => menu.clear()),
      await runAsync(true, menu => menu.noteAgentInput()),
      await runAsync(true, (_menu, _contents, frame) => frame.moveTo(1, 5)),
      await runAsync(true, (_menu, contents, frame) => {
        contents.focusedFrame = frame;
      }),
      await runAsync(true, (_menu, contents) => {
        contents.focusedFrame = null;
      })
    ];

    Assert.areEqual("true 1,false 1,false 0,false 0,false 0,false 0,false 0,false 0,false 0", answers.join(","));
  }

  @TestMethod
  public async answersFalseWhenTheMenusFrameNeverAnswersAndStopsWaitingOnceItDoes(): Promise<void> {
    const waits: string[] = [];
    const signals: AbortSignal[] = [];
    const runAsync = async (waitAsync: () => Promise<void>, answer: Promise<unknown>): Promise<boolean> => {
      const menu = new WebViewMenu(new FakeWebViewSession(), null, (milliseconds, signal) => {
        waits.push(String(milliseconds));
        signals.push(signal);
        return waitAsync();
      });
      const contents = new FakeWebViewContents(1);
      const page = new FakeWebViewMenuFrame(1, 1);
      const frame = new FakeWebViewMenuFrame(1, 3, page);
      contents.focusedFrame = page;
      const { number } = menu.show(WebViewMenuParamsFixture.create({ frame, isEditable: true }, { canPaste: true }));
      frame.onScript = () => {
        contents.focusedFrame = frame;
        return answer;
      };
      return await menu.actAsync(contents, number, WebViewMenuAction.Paste, undefined);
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
    const menu = new WebViewMenu(new FakeWebViewSession(), null, WebViewMenuTests.neverAsync, () => time);
    const contents = new FakeWebViewContents(1);
    const page = new FakeWebViewMenuFrame(1, 1);
    const frame = new FakeWebViewMenuFrame(1, 3, page);
    contents.focusedFrame = page;

    menu.show(WebViewMenuParamsFixture.create({ frame: page, isEditable: true }));
    menu.show(WebViewMenuParamsFixture.create({ frame }));
    const before = page.scripts.length + frame.scripts.length;
    const { number } = menu.show(WebViewMenuParamsFixture.create({ frame, isEditable: true, formControlType: "input-text" }, { canPaste: true }));
    time = 9_000;
    await menu.actAsync(contents, number, WebViewMenuAction.Paste, undefined);

    Assert.areEqual(0, before);
    const expected = [Resources.formatMenuFieldScript(3, "input-text", 6_000), Resources.formatMenuFocusScript(3, true, 10_000)];
    Assert.areEqual(expected.join("|"), frame.scripts.join("|"));
  }

  @TestMethod
  public offersTheEditsTheEngineCanDoAPasteInEveryFieldAloneAndInspectingOnlyWhereItIsAllowed(): void {
    const all = { canUndo: true, canRedo: true, canCut: true, canCopy: true, canPaste: true, canDelete: true, canSelectAll: true, canEditRichly: true };
    const menu = new WebViewMenu(new FakeWebViewSession(), () => Promise.resolve(true), WebViewMenuTests.neverAsync);

    const every = menu.show(WebViewMenuParamsFixture.create({ isEditable: true }, all)).actions.join(",");
    const rich = menu.show(WebViewMenuParamsFixture.create({}, { canEditRichly: true })).actions.join(",");
    const empty = menu.show(WebViewMenuParamsFixture.create({ isEditable: true })).actions.join(",");
    const beside = menu.show(WebViewMenuParamsFixture.create({}, { canPaste: true, canEditRichly: true })).actions.join(",");
    const phrase = menu.show(WebViewMenuParamsFixture.create({ misspelledWord: "two words" })).actions.join(",");

    Assert.areEqual("Undo,Redo,Cut,Copy,Paste,PasteAndMatchStyle,Delete,SelectAll,Inspect", every);
    Assert.areEqual("Inspect|Paste,Inspect|Inspect|Inspect", `${rich}|${empty}|${beside}|${phrase}`);
  }

  @TestMethod
  public offersWhatAVideoOrASoundCanDoNowInThePageOrAFrameOfItsOrigin(): void {
    const menu = new WebViewMenu(new FakeWebViewSession(), null, WebViewMenuTests.neverAsync);
    const player = WebViewMenuTests.PLAYER;
    const capable = { hasAudio: true, canLoop: true, canToggleControls: true };
    const show = (params: Partial<IWebViewMenuParams>, flags: Partial<IWebViewMediaFlags>): string =>
      menu.show(WebViewMenuParamsFixture.create(params, {}, flags)).actions.join(",");

    Assert.areEqual("PlayMedia,MuteMedia,LoopMedia,ShowMediaControls", show(player, { ...capable, isPaused: true }));
    Assert.areEqual("PauseMedia,UnmuteMedia,StopLoopingMedia,HideMediaControls",
      show(player, { ...capable, isMuted: true, isLooping: true, isControlsVisible: true }));
    Assert.areEqual("PauseMedia", show({ ...player, mediaType: "audio", frameURL: "https://example.com/frame" }, {}));
    Assert.areEqual("PauseMedia,OpenPictureInPicture|PauseMedia", [
      show(player, { canShowPictureInPicture: true }), show(player, { canShowPictureInPicture: true, isShowingPictureInPicture: true })
    ].join("|"));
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
    const menu = new WebViewMenu(new FakeWebViewSession(), null, WebViewMenuTests.neverAsync);
    const contents = new FakeWebViewContents(1);
    const params = WebViewMenuParamsFixture.create({ isEditable: true },
      { canUndo: true, canRedo: true, canCut: true, canCopy: true, canPaste: true, canDelete: true, canSelectAll: true, canEditRichly: true });

    const answers: boolean[] = [];
    for (const action of menu.show(params).actions)
      answers.push(await menu.actAsync(contents, menu.show(params).number, action, undefined));

    Assert.areEqual("undo,redo,cut,copy,paste,pasteAndMatchStyle,delete,selectAll", contents.calls.join(","));
    Assert.isTrue(answers.length === 8 && answers.every(t => t));
  }

  @TestMethod
  public async replacesTheWordOnlyWithASuggestionAndAddsItToTheProfilesDictionary(): Promise<void> {
    const session = new FakeWebViewSession();
    const menu = new WebViewMenu(session, null, WebViewMenuTests.neverAsync);
    const contents = new FakeWebViewContents(1);
    const act = (action: WebViewMenuAction, suggestion?: string): Promise<boolean> => menu.actAsync(contents,
      menu.show(WebViewMenuParamsFixture.create({ isEditable: true, misspelledWord: "wrold", dictionarySuggestions: ["world"] })).number, action, suggestion);

    const answers = [
      await act(WebViewMenuAction.ReplaceMisspelling, "world"),
      await act(WebViewMenuAction.ReplaceMisspelling, "other"),
      await act(WebViewMenuAction.ReplaceMisspelling),
      await act(WebViewMenuAction.AddToDictionary)
    ];
    session.takesWords = false;
    answers.push(await act(WebViewMenuAction.AddToDictionary));

    Assert.areEqual("true,false,false,true,false", answers.join(","));
    Assert.areEqual("replaceMisspelling world", contents.calls.join(","));
    Assert.areEqual("add wrold,add wrold", session.spellCalls.join(","));
  }

  @TestMethod
  public async actsOnTheImageTheElementOrTheMediaAtTheMenusPoint(): Promise<void> {
    const points: string[] = [];
    const inspectAsync = (x: number, y: number): Promise<boolean> => {
      points.push(`${x} ${y}`);
      return Promise.resolve(points.length === 1);
    };
    const menu = new WebViewMenu(new FakeWebViewSession(), inspectAsync, WebViewMenuTests.neverAsync);
    const contents = new FakeWebViewContents(1);
    contents.zoomFactor = 2;
    contents.onIsolated = () => Promise.resolve(true);
    const image = WebViewMenuParamsFixture.create({ x: 440, y: 260, mediaType: "image", hasImageContents: true });
    const video = WebViewMenuParamsFixture.create({ ...WebViewMenuTests.PLAYER, x: 440, y: 260 }, {}, { isPaused: true });
    menu.notePress({ type: "mouseDown", button: "right", x: 40, y: 60 }, false, false);
    menu.notePress({ type: "mouseUp", button: "right", x: 50, y: 70 }, false, false);
    menu.notePress({ type: "mouseDown", button: "left", x: 60, y: 80 }, false, false);
    menu.notePress({ type: "mouseDown", button: "left", modifiers: ["control"], x: 70, y: 90 }, false, false);

    const copied = await menu.actAsync(contents, menu.show(image).number, WebViewMenuAction.CopyImage, undefined);
    const inspected = await menu.actAsync(contents, menu.show(image).number, WebViewMenuAction.Inspect, undefined);
    const unopened = await menu.actAsync(contents, menu.show(image).number, WebViewMenuAction.Inspect, undefined);
    const shown = menu.show(video);
    menu.notePress({ type: "mouseDown", button: "right", x: 1, y: 2 }, false, false);
    const played = await menu.actAsync(contents, shown.number, WebViewMenuAction.PlayMedia, undefined);
    contents.onIsolated = () => Promise.resolve(false);
    menu.notePress({ type: "mouseDown", button: "left", modifiers: ["control"], x: 40, y: 60 }, false, true);
    const gone = await menu.actAsync(contents, menu.show(video).number, WebViewMenuAction.PlayMedia, undefined);
    contents.onIsolated = () => Promise.reject(new Error("closed"));
    const failed = await menu.actAsync(contents, menu.show(video).number, WebViewMenuAction.PlayMedia, undefined);

    Assert.areEqual("true,true,false,true,false,false", [copied, inspected, unopened, played, gone, failed].join(","));
    Assert.areEqual("copyImageAt 440 260", contents.calls.join(","));
    Assert.areEqual("440 260,440 260", points.join(","));
    Assert.areEqual(3, contents.isolated.length);
    Assert.isTrue(contents.isolated.every(t => t.startsWith("noldova.media ") && t.includes("find(document, visualViewport.offsetLeft + 20 / visualViewport.scale, visualViewport.offsetTop + 30 / visualViewport.scale)") && t.includes("switch (\"PlayMedia\")")));
  }

  @TestMethod
  public async savesThePictureUnderTheMenuOnceWhileTheViewTakesDownloads(): Promise<void> {
    const gate = new WebViewDownloadGate(() => 0);
    const menu = new WebViewMenu(new FakeWebViewSession(), null, WebViewMenuTests.neverAsync, () => 0, () => undefined, new WebViewPictureSaver(gate));
    const contents = new FakeWebViewContents(1);
    const picture = WebViewMenuParamsFixture.create({ mediaType: "image", hasImageContents: true, srcURL: "https://example.com/a.png", frameURL: "https://other.example/" });

    const closed = menu.show(picture).actions.join(",");
    gate.open(new WebViewDownloadRules(WebViewDownloads.ToDownloads), () => undefined);
    const shown = menu.show(picture);
    const saved = [await menu.actAsync(contents, shown.number, WebViewMenuAction.SaveImage, undefined), await menu.actAsync(contents, shown.number, WebViewMenuAction.SaveImage, undefined)];
    const asked = contents.calls.join(",");
    const expected = gate.take("https://cdn.example/a.png", /https:\S+/u.exec(asked)?.[0]);
    const late = menu.show(picture).number;
    gate.choose(WebViewDownloads.Refuse);
    const refused = await menu.actAsync(contents, late, WebViewMenuAction.SaveImage, undefined);

    Assert.areEqual("|SaveImage|true,false|Picture|false", [closed, shown.actions.join(","), saved.join(","), expected, refused].join("|"));
    Assert.isTrue(/^downloadURL https:\/\/example\.com\/a\.png#noldova-save-[0-9a-f-]{36} null$/u.test(asked));
    Assert.areEqual(asked, contents.calls.join(","));
  }

  @TestMethod
  public leavesOutCopyOnAPictureOpenedAsThePageWhereCopyPictureDoesTheSame(): void {
    const menu = new WebViewMenu(new FakeWebViewSession(), null, WebViewMenuTests.neverAsync);
    const list = (params: Partial<IWebViewMenuParams>): string =>
      menu.show(WebViewMenuParamsFixture.create({ mediaType: "image", hasImageContents: true, pageURL: "https://example.com/a.png", srcURL: "https://example.com/a.png", ...params }, { canCopy: true })).actions.join(",");

    Assert.areEqual("CopyImage|Copy,CopyImage|CopyImage|Copy", [
      list({}), list({ srcURL: "https://example.com/b.png" }), list({ pageURL: "https://example.com/", frameURL: "https://example.com/a.png" }),
      list({ pageURL: "https://other.example/", frameURL: "https://example.com/a.png" })
    ].join("|"));
  }

  @TestMethod
  public async movesTheVideoAtTheMenusPointAsThePersonsPressInTheWorldThatHearsVideos(): Promise<void> {
    const menu = new WebViewMenu(new FakeWebViewSession(), null, WebViewMenuTests.neverAsync);
    const contents = new FakeWebViewContents(1);
    contents.zoomFactor = 2;
    contents.onIsolated = () => Promise.resolve(true);
    menu.notePress({ type: "mouseDown", button: "right", x: 40, y: 60 }, false, false);
    const shown = menu.show(WebViewMenuParamsFixture.create(WebViewMenuTests.PLAYER, {}, { canShowPictureInPicture: true }));

    const isMoved = await menu.actAsync(contents, shown.number, WebViewMenuAction.OpenPictureInPicture, undefined);

    Assert.isTrue(isMoved);
    Assert.areEqual(1, contents.isolated.length);
    Assert.isTrue(contents.isolated.every(t => t.startsWith("noldova.prints pressed ") && t.includes("find(document, visualViewport.offsetLeft + 20 / visualViewport.scale, visualViewport.offsetTop + 30 / visualViewport.scale)")));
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
      let inspections = 0;
      const menu = new WebViewMenu(session, () => {
        inspections += 1;
        return Promise.resolve(true);
      }, WebViewMenuTests.neverAsync);
      const page = new FakeWebViewMenuFrame(1, 1);
      const outer = new FakeWebViewMenuFrame(1, 2, page);
      const inner = new FakeWebViewMenuFrame(1, 3, outer);
      const params = { ...WebViewMenuTests.PLAYER, frame: inner, misspelledWord: "wrold" };
      const ran: boolean[] = [];
      for (const action of [WebViewMenuAction.Copy, WebViewMenuAction.AddToDictionary, WebViewMenuAction.PlayMedia, WebViewMenuAction.Inspect]) {
        inner.moveTo(1, 3);
        outer.moveTo(1, 2);
        page.moveTo(1, 1);
        inner.detached = false;
        outer.destroyed = false;
        const shown = menu.show(WebViewMenuParamsFixture.create(params, { canCopy: true }, { isPaused: true }));
        change(page, outer, inner);
        ran.push(await menu.actAsync(contents, shown.number, action, undefined));
      }

      answers.push(`${ran.filter(t => t).length} ${contents.calls.length + contents.isolated.length + session.spellCalls.length + inspections}`);
    }

    Assert.areEqual("4 4|0 0|0 0|0 0|0 0|0 0|0 0", answers.join("|"));
  }

  @TestMethod
  public offersNothingWhenTheMenusFrameHasAlreadyGone(): void {
    const menu = new WebViewMenu(new FakeWebViewSession(), () => Promise.resolve(true), WebViewMenuTests.neverAsync);

    const shown = menu.show(WebViewMenuParamsFixture.create({ frame: null, linkURL: "https://example.com/next" }, { canCopy: true }));

    Assert.areEqual("https://example.com/next 0", `${String(shown.link)} ${shown.actions.length}`);
  }

  @TestMethod
  public async refusesAnActionTheShownMenuDoesNotOffer(): Promise<void> {
    const menu = new WebViewMenu(new FakeWebViewSession(), null, WebViewMenuTests.neverAsync);
    const contents = new FakeWebViewContents(1);

    const before = await menu.actAsync(contents, 1, WebViewMenuAction.Copy, undefined);
    const { number } = menu.show(WebViewMenuParamsFixture.create({}, { canCopy: true }));
    const refused = [
      await menu.actAsync(contents, number, WebViewMenuAction.Inspect, undefined), await menu.actAsync(contents, number, WebViewMenuAction.Paste, undefined),
      await menu.actAsync(contents, number, "copy", undefined)
    ];
    menu.clear();
    const after = await menu.actAsync(contents, number, WebViewMenuAction.Copy, undefined);

    Assert.areEqual("false,false,false,false,false", [before, ...refused, after].join(","));
    Assert.areEqual(0, contents.calls.length);
  }

  @TestMethod
  public async runsAnActionOfItsLastMenuAloneAndOnlyOnce(): Promise<void> {
    const menu = new WebViewMenu(new FakeWebViewSession(), null, WebViewMenuTests.neverAsync);
    const contents = new FakeWebViewContents(1);
    const params = WebViewMenuParamsFixture.create({}, { canCopy: true });
    const old = menu.show(params).number;
    const last = menu.show(params).number;

    const answers = [
      await menu.actAsync(contents, old, WebViewMenuAction.Copy, undefined),
      await menu.actAsync(contents, String(last), WebViewMenuAction.Copy, undefined),
      await menu.actAsync(contents, last, WebViewMenuAction.Copy, undefined),
      await menu.actAsync(contents, last, WebViewMenuAction.Copy, undefined)
    ];

    Assert.areEqual("1,2", `${old},${last}`);
    Assert.areEqual("false,false,true,false", answers.join(","));
    Assert.areEqual("copy", contents.calls.join(","));
  }

  @TestMethod
  public async tellsThatAnOpenMenuEndedOnceAndNothingForAUsedOne(): Promise<void> {
    let count = 0;
    const menu = new WebViewMenu(new FakeWebViewSession(), null, WebViewMenuTests.neverAsync, Date.now, () => {
      count += 1;
    });
    const counts: number[] = [];
    const clear = (): void => {
      menu.clear();
      counts.push(count);
    };

    clear();
    menu.show(WebViewMenuParamsFixture.create({}, { canCopy: true }));
    clear();
    clear();
    await menu.actAsync(new FakeWebViewContents(1), menu.show(WebViewMenuParamsFixture.create({}, { canCopy: true })).number, WebViewMenuAction.Copy, undefined);
    clear();

    Assert.areEqual("0,1,1,1", counts.join(","));
  }

  @TestMethod
  public isForThePersonFromTheirAskUntilAnAgentsNextInput(): void {
    const menu = new WebViewMenu(new FakeWebViewSession(), null, WebViewMenuTests.neverAsync);
    const press = (button: string, isRelayed: boolean, isMac: boolean = false, modifiers: readonly string[] = []): void =>
      menu.notePress({ type: "mouseDown", button, modifiers, x: 1, y: 2 }, isRelayed, isMac);
    const key = (name: string, shift: boolean, isRelayed: boolean, type: string = "rawKeyDown"): void =>
      menu.noteKey({ type, key: name, code: name, isAutoRepeat: false, control: false, alt: false, shift, meta: false }, isRelayed);
    const steps: readonly (() => void)[] = [
      () => undefined, () => press("right", true), () => key("a", false, false), () => press("left", false), () => press("left", false, false, ["control"]),
      () => key("F10", false, false), () => key("ContextMenu", false, false, "keyUp"), () => press("left", false, true, ["ctrl"]), () => key("a", false, true),
      () => press("left", true, true), () => key("F10", true, true), () => key("ContextMenu", false, false), () => menu.noteTouch(true), () => menu.noteTouch(false),
      () => menu.noteAgentInput(), () => key("a", false, false), () => press("right", false)
    ];

    const answers = steps.map(t => {
      t();
      return menu.isForPerson ? "person" : "agent";
    });

    Assert.areEqual("person,agent,agent,agent,agent,agent,agent,person,person,person,agent,person,agent,person,agent,agent,person", answers.join(","));
  }

  @TestMethod
  public async refusesAnEditAloneOnceAnAgentSentInputSinceTheMenuWasAskedFor(): Promise<void> {
    const menu = new WebViewMenu(new FakeWebViewSession(), () => Promise.resolve(true), WebViewMenuTests.neverAsync);
    const contents = new FakeWebViewContents(1);
    const press = (isRelayed: boolean): void => menu.notePress({ type: "mouseDown", button: "right", x: 1, y: 2 }, isRelayed, false);
    const actAsync = (action: WebViewMenuAction, change: () => void): Promise<boolean> => {
      press(false);
      const { number } = menu.show(WebViewMenuParamsFixture.create({ isEditable: true }));
      change();
      return menu.actAsync(contents, number, action, undefined);
    };

    const answers = [
      await actAsync(WebViewMenuAction.Paste, () => menu.noteAgentInput()), await actAsync(WebViewMenuAction.Paste, () => press(true)),
      await actAsync(WebViewMenuAction.Inspect, () => press(true)), await actAsync(WebViewMenuAction.Paste, () => undefined)
    ];

    Assert.areEqual("false,false,true,true", answers.join(","));
  }
}
