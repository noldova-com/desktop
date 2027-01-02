/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException, JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { KeyChord, WebViewBrowser, WebViewDeclaration, WebViewKey, WebViewMethod, WebViewPermission, WebViewWatchedKey } from "@noldova/desktop.protocol";

@TestClass
export class WebViewDeclarationTests {
  @TestMethod
  public takesTheSavedPageProfileOnlyFromAnExplicitDeclaration(): void {
    const declaration = WebViewDeclaration.fromJson({ savedPageProfile: "links" });
    Assert.areEqual("links", WebViewDeclaration.fromJson(declaration.toJson()).savedPageProfile);
    Assert.isNull(WebViewDeclaration.fromJson({}).savedPageProfile);
    Assert.isFalse(declaration.hasInvalidSavedPageProfile);
    for (const savedPageProfile of ["../links", true, null, ""]) {
      const invalid = WebViewDeclaration.fromJson({ savedPageProfile, newWindows: true });
      Assert.isTrue(invalid.hasInvalidSavedPageProfile);
      Assert.isNull(invalid.savedPageProfile);
      Assert.isTrue(invalid.newWindows);
      Assert.isUndefined(invalid.toJson()["savedPageProfile"]);
    }
  }

  @TestMethod
  public pinsItsWireFormWithBothFields(): void {
    const full = "{\"methods\":[{\"name\":\"Page.enable\"},{\"name\":\"Page.captureScreenshot\",\"parameters\":{\"quality\":{\"minimum\":0,\"maximum\":100}}}],\"events\":[\"Page.loadEventFired\"],\"keys\":[{\"name\":\"reload\",\"keys\":[\"Mod+R\",\"F5\"],\"macKeys\":[\"Mod+R\"]}]}";

    Assert.areEqual(full, JSON.stringify(WebViewDeclaration.fromJson(JsonReader.parse(full).toJson()).toJson()));
    Assert.areEqual("{\"methods\":[],\"events\":[],\"keys\":[]}", JSON.stringify(WebViewDeclaration.fromJson({}).toJson()));
    Assert.areEqual("{\"methods\":[],\"events\":[],\"keys\":[]}", JSON.stringify(new WebViewDeclaration().toJson()));
  }

  @TestMethod
  public takesNewWindowRequestsOnlyWhenItSaysSo(): void {
    const declaration = WebViewDeclaration.fromJson({ newWindows: true });

    Assert.isTrue(declaration.newWindows);
    Assert.areEqual("{\"methods\":[],\"events\":[],\"keys\":[],\"newWindows\":true}", JSON.stringify(declaration.toJson()));
    Assert.isFalse(WebViewDeclaration.fromJson({ newWindows: false }).newWindows);
    Assert.isFalse(WebViewDeclaration.fromJson({}).newWindows);
    Assert.isFalse(new WebViewDeclaration().newWindows);
    Assert.areEqual("$.newWindows", Assert.throws(() => WebViewDeclaration.fromJson({ newWindows: "yes" }), JsonException).path);
  }

  @TestMethod
  public takesFileUploadsOnlyWhenItSaysSo(): void {
    const declaration = WebViewDeclaration.fromJson({ fileUploads: true });

    Assert.isTrue(declaration.fileUploads);
    Assert.isFalse(declaration.popUps);
    Assert.areEqual("{\"methods\":[],\"events\":[],\"keys\":[],\"fileUploads\":true}", JSON.stringify(declaration.toJson()));
    Assert.isTrue(new WebViewDeclaration([], [], [], false, [], [], null, null, false, null, true).fileUploads);
    Assert.isFalse(WebViewDeclaration.fromJson({ fileUploads: false }).fileUploads);
    Assert.isFalse(WebViewDeclaration.fromJson({}).fileUploads);
    Assert.isFalse(new WebViewDeclaration().fileUploads);
    Assert.areEqual("$.fileUploads", Assert.throws(() => WebViewDeclaration.fromJson({ fileUploads: "yes" }), JsonException).path);
  }

  @TestMethod
  public namesWhatItsPagesMayAskFor(): void {
    const declaration = WebViewDeclaration.fromJson({ permissions: ["Camera", "ClipboardRead"] });
    const both = [WebViewPermission.Microphone, WebViewPermission.Microphone];

    Assert.areEqual("Camera,ClipboardRead", declaration.permissions.join(","));
    Assert.areEqual("{\"methods\":[],\"events\":[],\"keys\":[],\"permissions\":[\"Camera\",\"ClipboardRead\"]}", JSON.stringify(declaration.toJson()));
    Assert.areEqual(0, new WebViewDeclaration().permissions.length);
    Assert.areEqual(0, WebViewDeclaration.fromJson({}).permissions.length);
    Assert.areEqual("$.permissions[1]", Assert.throws(() => WebViewDeclaration.fromJson({ permissions: ["Camera", "location"] }), JsonException).path);
    Assert.areEqual("permissions", Assert.throws(() => new WebViewDeclaration([], [], [], false, [], [], null, null, false, null, false, both), ArgumentException).parameterName);
  }

  @TestMethod
  public opensPopUpsOnlyWhenItSaysSo(): void {
    const declaration = WebViewDeclaration.fromJson({ popUps: true });

    Assert.isTrue(declaration.popUps);
    Assert.isFalse(declaration.newWindows);
    Assert.areEqual("{\"methods\":[],\"events\":[],\"keys\":[],\"popUps\":true}", JSON.stringify(declaration.toJson()));
    Assert.isTrue(new WebViewDeclaration([], [], [], false, [], [], null, null, true).popUps);
    Assert.isFalse(WebViewDeclaration.fromJson({ popUps: false }).popUps);
    Assert.isFalse(WebViewDeclaration.fromJson({}).popUps);
    Assert.isFalse(new WebViewDeclaration().popUps);
    Assert.areEqual("$.popUps", Assert.throws(() => WebViewDeclaration.fromJson({ popUps: "yes" }), JsonException).path);
  }

  @TestMethod
  public letsLinksOpenAppsOnlyWhenItSaysSo(): void {
    const declaration = WebViewDeclaration.fromJson({ appLinks: true });

    Assert.isTrue(declaration.appLinks);
    Assert.areEqual("{\"methods\":[],\"events\":[],\"keys\":[],\"appLinks\":true}", JSON.stringify(declaration.toJson()));
    Assert.isFalse(WebViewDeclaration.fromJson({ appLinks: false }).appLinks);
    Assert.isFalse(new WebViewDeclaration().appLinks);
    Assert.areEqual("$.appLinks", Assert.throws(() => WebViewDeclaration.fromJson({ appLinks: "yes" }), JsonException).path);
  }

  @TestMethod
  public asksForSignInsOnlyWhenItSaysSo(): void {
    const declaration = WebViewDeclaration.fromJson({ signIns: true });

    Assert.isTrue(declaration.signIns);
    Assert.areEqual("{\"methods\":[],\"events\":[],\"keys\":[],\"signIns\":true}", JSON.stringify(declaration.toJson()));
    Assert.isFalse(WebViewDeclaration.fromJson({ signIns: false }).signIns);
    Assert.isFalse(new WebViewDeclaration().signIns);
    Assert.areEqual("$.signIns", Assert.throws(() => WebViewDeclaration.fromJson({ signIns: "yes" }), JsonException).path);
  }

  @TestMethod
  public magnifiesItsPagesUnlessItLeavesThatOff(): void {
    const declaration = WebViewDeclaration.fromJson({ magnify: false });

    Assert.isFalse(declaration.magnify);
    Assert.areEqual("{\"methods\":[],\"events\":[],\"keys\":[],\"magnify\":false}", JSON.stringify(declaration.toJson()));
    Assert.isTrue(WebViewDeclaration.fromJson({ magnify: true }).magnify);
    Assert.isTrue(new WebViewDeclaration().magnify);
    Assert.areEqual("{\"methods\":[],\"events\":[],\"keys\":[]}", JSON.stringify(new WebViewDeclaration().toJson()));
    Assert.areEqual("$.magnify", Assert.throws(() => WebViewDeclaration.fromJson({ magnify: "yes" }), JsonException).path);
  }

  @TestMethod
  public saysWhetherItShowsThatAPageWaitsForASecurityKey(): void {
    const declaration = WebViewDeclaration.fromJson({ securityKeys: true });

    Assert.isTrue(declaration.securityKeys);
    Assert.areEqual("{\"methods\":[],\"events\":[],\"keys\":[],\"securityKeys\":true}", JSON.stringify(declaration.toJson()));
    Assert.isFalse(WebViewDeclaration.fromJson({ securityKeys: false }).securityKeys);
    Assert.isFalse(new WebViewDeclaration().securityKeys);
    Assert.areEqual("$.securityKeys", Assert.throws(() => WebViewDeclaration.fromJson({ securityKeys: "yes" }), JsonException).path);
  }

  @TestMethod
  public takesTheHistoryPressesOnlyWhenItSaysSo(): void {
    const declaration = WebViewDeclaration.fromJson({ history: true });

    Assert.isTrue(declaration.history);
    Assert.areEqual("{\"methods\":[],\"events\":[],\"keys\":[],\"history\":true}", JSON.stringify(declaration.toJson()));
    Assert.isTrue(new WebViewDeclaration([], [], [], false, [], [], null, null, false, null, false, [], true).history);
    Assert.isFalse(WebViewDeclaration.fromJson({ history: false }).history);
    Assert.isFalse(new WebViewDeclaration().history);
    Assert.areEqual("$.history", Assert.throws(() => WebViewDeclaration.fromJson({ history: "yes" }), JsonException).path);
  }

  @TestMethod
  public hasTheButtonOnItsVideosOnlyWhenItSaysSo(): void {
    const declaration = WebViewDeclaration.fromJson({ videoButton: true });

    Assert.isTrue(declaration.videoButton);
    Assert.areEqual("{\"methods\":[],\"events\":[],\"keys\":[],\"videoButton\":true}", JSON.stringify(declaration.toJson()));
    Assert.isTrue(new WebViewDeclaration([], [], [], false, [], [], null, null, false, null, false, [], false, true).videoButton);
    Assert.isFalse(WebViewDeclaration.fromJson({ videoButton: false }).videoButton);
    Assert.isFalse(new WebViewDeclaration().videoButton);
    Assert.areEqual("$.videoButton", Assert.throws(() => WebViewDeclaration.fromJson({ videoButton: "yes" }), JsonException).path);
  }

  @TestMethod
  public namesTheBrowserItsViewsPresentOnlyWhenItSaysSo(): void {
    const declaration = WebViewDeclaration.fromJson({ browser: { name: "SampleBrowser", version: "1.2.3" } });

    Assert.areEqual("SampleBrowser 1.2.3", `${declaration.browser?.name ?? String.empty} ${declaration.browser?.version ?? String.empty}`);
    Assert.areEqual("{\"methods\":[],\"events\":[],\"keys\":[],\"browser\":{\"name\":\"SampleBrowser\",\"version\":\"1.2.3\"}}", JSON.stringify(declaration.toJson()));
    Assert.areEqual("Other", new WebViewDeclaration([], [], [], false, [], [], null, null, false, new WebViewBrowser("Other", "1")).browser?.name);
    Assert.isNull(WebViewDeclaration.fromJson({}).browser);
    Assert.isNull(new WebViewDeclaration().browser);
    Assert.areEqual("$.browser.name", Assert.throws(() => WebViewDeclaration.fromJson({ browser: { name: "Sample Browser", version: "1.2.3" } }), JsonException).path);
  }

  @TestMethod
  public allowsOnlyDeclaredCallsAndEvents(): void {
    const declaration = WebViewDeclaration.fromJson({
      methods: [{ name: "Page.enable" }, { name: "Page.captureScreenshot", parameters: { quality: { maximum: 100 } } }],
      events: ["Page.loadEventFired"]
    });

    Assert.isTrue(declaration.allows("Page.enable", {}));
    Assert.isTrue(declaration.allows("Page.captureScreenshot", { quality: 100 }));
    Assert.isFalse(declaration.allows("Page.captureScreenshot", { quality: 101 }));
    Assert.isFalse(declaration.allows("Page.reload", {}));
    Assert.isFalse(declaration.allows("page.enable", {}));
    Assert.isTrue(declaration.allowsEvent("Page.loadEventFired"));
    Assert.isFalse(declaration.allowsEvent("Page.frameNavigated"));
    Assert.isFalse(new WebViewDeclaration().allows("Page.enable", {}));
  }

  @TestMethod
  public refusesRepeatedNamesAndEventsThatAreNotNames(): void {
    Assert.areEqual("methods", Assert.throws(() => new WebViewDeclaration([new WebViewMethod("Page.enable"), new WebViewMethod("Page.enable")]), ArgumentException).parameterName);
    Assert.areEqual("events", Assert.throws(() => new WebViewDeclaration([], ["Page.loadEventFired", "Page.loadEventFired"]), ArgumentException).parameterName);
    Assert.areEqual("events", Assert.throws(() => new WebViewDeclaration([], ["loadEventFired"]), ArgumentException).parameterName);
  }

  @TestMethod
  public findsTheDeclaredKeyOfAPressOnEachPlatform(): void {
    const declaration = WebViewDeclaration.fromJson({ keys: [{ name: "reload", keys: ["Mod+R", "F5"], macKeys: ["Mod+R"] }, { name: "newTab", keys: ["Mod+T"] }] });
    const press = (key: string, code: string, modifiers: { ctrlKey?: boolean; metaKey?: boolean } = {}): { key: string; code: string; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean } =>
      ({ key, code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...modifiers });

    Assert.areEqual("reload", declaration.findKey(press("r", "KeyR", { ctrlKey: true }), "win32"));
    Assert.areEqual("reload", declaration.findKey(press("F5", "F5"), "linux"));
    Assert.areEqual("reload", declaration.findKey(press("r", "KeyR", { metaKey: true }), "darwin"));
    Assert.isNull(declaration.findKey(press("F5", "F5"), "darwin"));
    Assert.areEqual("newTab", declaration.findKey(press("t", "KeyT", { metaKey: true }), "darwin"));
    Assert.isNull(declaration.findKey(press("t", "KeyT"), "win32"));
    Assert.isNull(new WebViewDeclaration().findKey(press("r", "KeyR", { ctrlKey: true }), "win32"));
  }

  @TestMethod
  public findsALoadingKeyOnlyWhileThePageLoadsAndPinsItsWireForm(): void {
    const json = "{\"methods\":[],\"events\":[],\"keys\":[{\"name\":\"reload\",\"keys\":[\"Mod+R\"],\"macKeys\":[\"Mod+R\"]}],\"loadingKeys\":[{\"name\":\"stop\",\"keys\":[\"Escape\"],\"macKeys\":[\"Escape\"]}]}";
    const declaration = WebViewDeclaration.fromJson(JsonReader.parse(json).toJson());
    const escape = { key: "Escape", code: "Escape", ctrlKey: false, altKey: false, shiftKey: false, metaKey: false };
    const reload = { key: "r", code: "KeyR", ctrlKey: true, altKey: false, shiftKey: false, metaKey: false };

    Assert.areEqual(json, JSON.stringify(declaration.toJson()));
    Assert.areEqual("stop|null|stop", `${declaration.findKey(escape, "win32", true)}|${declaration.findKey(escape, "win32")}|${declaration.findKey(escape, "darwin", true)}`);
    Assert.areEqual("reload|reload", `${declaration.findKey(reload, "linux", true)}|${declaration.findKey(reload, "linux", false)}`);
    Assert.isTrue(declaration.loadingKeys.every(t => t.isLoadingKey));
    Assert.areEqual(0, WebViewDeclaration.fromJson({}).loadingKeys.length);
  }

  @TestMethod
  public refusesALoadingKeyThatRepeatsAKeysNameOrKeyAndAnEscapeAmongTheKeys(): void {
    const key = (name: string, text: string, isLoadingKey: boolean = false): WebViewKey => new WebViewKey(name, [KeyChord.parse(text)], undefined, isLoadingKey);
    const many = Array.from({ length: 32 }, (_, index) => key(`key${index}`, index < 24 ? `F${index + 1}` : `Mod+Alt+F${index - 23}`));

    Assert.areEqual("loadingKeys", Assert.throws(() => new WebViewDeclaration([], [], [key("stop", "Mod+R")], false, [key("stop", "Escape", true)]), ArgumentException).parameterName);
    Assert.areEqual("loadingKeys", Assert.throws(() => new WebViewDeclaration([], [], [key("reload", "F5")], false, [key("stop", "F5", true)]), ArgumentException).parameterName);
    Assert.areEqual("loadingKeys", Assert.throws(() => new WebViewDeclaration([], [], many, false, [key("stop", "Escape", true)]), ArgumentException).parameterName);
    Assert.areEqual("keys", Assert.throws(() => new WebViewDeclaration([], [], [key("stop", "Escape", true)]), ArgumentException).parameterName);
    Assert.areEqual("keys", Assert.throws(() => new WebViewDeclaration([], [], [key("reload", "F5"), key("reload", "Mod+R")], false, [key("stop", "Escape", true)]), ArgumentException).parameterName);
    Assert.areEqual(1, new WebViewDeclaration([], [], many.slice(0, 31), false, [key("stop", "Escape", true)]).loadingKeys.length);
    Assert.areEqual("$.loadingKeys.0.keys", Assert.throws(() => WebViewDeclaration.fromJson({ loadingKeys: [{ name: "stop", keys: ["Enter"] }] }), JsonException).path);
    Assert.areEqual("$.keys.0.keys", Assert.throws(() => WebViewDeclaration.fromJson({ keys: [{ name: "stop", keys: ["Escape"] }] }), JsonException).path);
  }

  @TestMethod
  public refusesARepeatedKeyNameAKeyTwiceOnOnePlatformAndMoreThanThirtyTwoNames(): void {
    const key = (name: string, keys: readonly string[], macKeys: readonly string[] = keys): WebViewKey =>
      new WebViewKey(name, keys.map(t => KeyChord.parse(t)), macKeys.map(t => KeyChord.parse(t)));
    const many = [...Array.from({ length: 24 }, (_, index) => `F${index + 1}`), ...Array.from({ length: 9 }, (_, index) => `Mod+Alt+F${index + 1}`)]
      .map((t, index) => key(`key${index}`, [t]));

    Assert.areEqual("keys", Assert.throws(() => new WebViewDeclaration([], [], [key("reload", ["Mod+R"]), key("reload", ["F5"])]), ArgumentException).parameterName);
    Assert.areEqual("keys", Assert.throws(() => new WebViewDeclaration([], [], [key("reload", ["Mod+R"], ["Mod+R"]), key("refresh", ["F5"], ["Mod+R"])]), ArgumentException).parameterName);
    Assert.areEqual("keys", Assert.throws(() => new WebViewDeclaration([], [], [key("reload", ["Ctrl+R"], ["Mod+R"]), key("refresh", ["Mod+R"], ["F5"])]), ArgumentException).parameterName);
    Assert.areEqual("keys", Assert.throws(() => new WebViewDeclaration([], [], many), ArgumentException).parameterName);
    Assert.areEqual(32, new WebViewDeclaration([], [], many.slice(0, 32)).keys.length);
    Assert.areEqual(2, new WebViewDeclaration([], [], [key("reload", ["Mod+R"]), key("refresh", ["F5"], ["Ctrl+R"])]).keys.length);
  }

  @TestMethod
  public findsAWatchedKeyAndPinsItsWireForm(): void {
    const declaration = WebViewDeclaration.fromJson({ keys: [{ name: "reload", keys: ["F5"] }], watchedKeys: [{ name: "pan", keys: ["Space"] }] });
    const space = { key: " ", code: "Space", ctrlKey: false, altKey: false, shiftKey: false, metaKey: false };

    Assert.areEqual("pan", declaration.findWatchedKey(space, "linux")?.name);
    Assert.isNull(declaration.findWatchedKey({ ...space, key: "F5", code: "F5" }, "linux"));
    Assert.areEqual("[{\"name\":\"pan\",\"keys\":[\"Space\"]}]", JSON.stringify(declaration.toJson()["watchedKeys"]));
    Assert.isFalse(Object.hasOwn(new WebViewDeclaration().toJson(), "watchedKeys"));
  }

  @TestMethod
  public readsThePrivacyItDeclaresAndLeavesOutNone(): void {
    const declaration = WebViewDeclaration.fromJson({ privacy: { settings: true } });

    Assert.isTrue(declaration.privacy?.settings === true && !declaration.privacy.partitionConnections);
    Assert.areEqual("{\"settings\":true}", JSON.stringify(declaration.toJson()["privacy"]));
    Assert.isFalse(Object.hasOwn(new WebViewDeclaration().toJson(), "privacy"));
    Assert.areEqual("$.privacy.partitionConnections", Assert.throws(() => WebViewDeclaration.fromJson({ privacy: { partitionConnections: 1 } }), JsonException).path);
  }

  @TestMethod
  public readsTheFilterItDeclaresAndLeavesOutNone(): void {
    const declaration = WebViewDeclaration.fromJson({ filter: { requests: true } });

    Assert.isTrue(declaration.filter?.requests === true && !declaration.filter.inject);
    Assert.areEqual("{\"requests\":true}", JSON.stringify(declaration.toJson()["filter"]));
    Assert.isFalse(Object.hasOwn(new WebViewDeclaration().toJson(), "filter"));
    Assert.areEqual("$.filter.inject", Assert.throws(() => WebViewDeclaration.fromJson({ filter: { inject: 1 } }), JsonException).path);
  }

  @TestMethod
  public refusesAWatchedKeyThatRepeatsANameOrATakenKeyAndMoreThanFour(): void {
    const watched = (name: string, text: string): WebViewWatchedKey => new WebViewWatchedKey(name, [KeyChord.parse(text)]);
    const taken = new WebViewKey("reload", [KeyChord.parse("F5")], [KeyChord.parse("F6")]);
    const stop = new WebViewKey("stop", [KeyChord.parse("F7")], undefined, true);
    const five = ["F1", "F2", "F3", "F4", "F8"].map((t, index) => watched(`key${index}`, t));
    const refused = (keys: readonly WebViewWatchedKey[]): string | undefined =>
      Assert.throws(() => new WebViewDeclaration([], [], [taken], false, [stop], keys), ArgumentException).parameterName;

    Assert.areEqual("watchedKeys", refused([watched("reload", "Space")]));
    Assert.areEqual("watchedKeys", refused([watched("pan", "F5")]));
    Assert.areEqual("watchedKeys", refused([watched("pan", "F6")]));
    Assert.areEqual("watchedKeys", refused([watched("pan", "F7")]));
    Assert.areEqual("watchedKeys", refused([watched("pan", "Space"), watched("pan", "F1")]));
    Assert.areEqual("watchedKeys", refused([watched("pan", "Space"), watched("drag", "Space")]));
    Assert.areEqual("watchedKeys", refused(five));
    Assert.areEqual(4, new WebViewDeclaration([], [], [taken], false, [stop], five.slice(0, 4)).watchedKeys.length);
    Assert.areEqual("$.watchedKeys.0.keys", Assert.throws(() => WebViewDeclaration.fromJson({ watchedKeys: [{ name: "pan", keys: ["A"] }] }), JsonException).path);
  }

  @TestMethod
  public namesThePathThatIsInvalid(): void {
    Assert.areEqual("$.methods.1.name", Assert.throws(() => WebViewDeclaration.fromJson({ methods: [{ name: "Page.enable" }, { name: "Target.createTarget" }] }), JsonException).path);
    Assert.areEqual("$.methods", Assert.throws(() => WebViewDeclaration.fromJson({ methods: [{ name: "Page.enable" }, { name: "Page.enable" }] }), JsonException).path);
    Assert.areEqual("$.events", Assert.throws(() => WebViewDeclaration.fromJson({ events: "Page.loadEventFired" }), JsonException).path);
    Assert.areEqual("$.method", Assert.throws(() => WebViewDeclaration.fromJson({ method: [] }), JsonException).path);
    Assert.areEqual("$.keys.0.keys", Assert.throws(() => WebViewDeclaration.fromJson({ keys: [{ name: "back", keys: ["Alt+ArrowLeft"] }] }), JsonException).path);
  }
}
