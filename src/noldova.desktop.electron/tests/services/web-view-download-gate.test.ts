/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewDownloadPermit, WebViewDownloadRules, WebViewDownloads } from "@noldova/desktop.protocol";

import { WebViewNavigationPolicy } from "../../src/models/web-view-navigation-policy.js";
import { Resources } from "../../src/resources.js";
import { WebViewAskedLoad } from "../../src/services/web-view-asked-load.js";
import { WebViewDownloadGate } from "../../src/services/web-view-download-gate.js";
import { FakeWebView } from "../fixtures/fake-web-view.fixture.js";

@TestClass
export class WebViewDownloadGateTests {
  private static readonly FILE: string = "https://example.com/report.pdf";
  private static readonly OTHER: string = "https://example.com/other.pdf";

  private time: number = 0;
  private dropped: number = 0;

  @TestMethod
  public refusesEachDownloadUntilItIsOpened(): void {
    Assert.areEqual("Refuse", new WebViewDownloadGate(() => 0).take(WebViewDownloadGateTests.FILE));
  }

  @TestMethod
  public makesADownloadWithoutAPressWaitWithoutCountingItWhereTheModuleAskedForThat(): void {
    const gate = this.open(true);

    const unpressed = this.take(gate, 5);
    this.time = 1000;
    gate.notePress();
    const pressed = this.take(gate, 4);
    gate.open(new WebViewDownloadRules(WebViewDownloads.ToDownloads), () => undefined);
    this.time = 9000;
    const counted = this.take(gate, 4);

    Assert.areEqual("Wait,Wait,Wait,Wait,Wait", unpressed);
    Assert.areEqual("Start,Start,Start,Wait", pressed);
    Assert.areEqual("Start,Start,Start,Refuse", counted);
  }

  @TestMethod
  public startsOneFileOfAnAddressThePersonOpened(): void {
    const gate = this.open(true);

    gate.expect(WebViewDownloadGateTests.load());
    const other = gate.take(WebViewDownloadGateTests.OTHER);
    const asked = this.take(gate, 2);
    gate.expect(WebViewDownloadGateTests.load());
    gate.noteDocument(WebViewDownloadGateTests.OTHER);
    const afterAnOlderPage = gate.take(WebViewDownloadGateTests.FILE);
    this.time = 1000;
    gate.expect(WebViewDownloadGateTests.load());
    gate.noteDocument(WebViewDownloadGateTests.FILE);
    const afterItsPage = gate.take(WebViewDownloadGateTests.FILE);
    gate.expect(WebViewDownloadGateTests.load());
    gate.noteFailure(WebViewDownloadGateTests.FILE);
    const afterItsFailure = gate.take(WebViewDownloadGateTests.FILE);
    gate.expect(WebViewDownloadGateTests.load());
    gate.noteCrash();
    const afterACrash = gate.take(WebViewDownloadGateTests.FILE);

    Assert.areEqual("Wait|Start,Wait|Start|Wait|Wait|Wait", [other, asked, afterAnOlderPage, afterItsPage, afterItsFailure, afterACrash].join("|"));
  }

  @TestMethod
  public letsTheStricterOfTheChoiceAndThePermitHold(): void {
    const gate = this.open(false, true);
    gate.notePress();
    const takeOnce = (): string => {
      this.time += 200;
      return gate.take(WebViewDownloadGateTests.FILE);
    };

    const undecided = takeOnce();
    gate.setPermit(WebViewDownloadPermit.Allow);
    const allowed = takeOnce();
    gate.setPermit(WebViewDownloadPermit.Wait);
    const held = takeOnce();
    gate.noteDocument(WebViewDownloadGateTests.OTHER);
    const onTheNextPage = takeOnce();
    gate.choose(WebViewDownloads.Refuse);
    const refused = takeOnce();
    gate.choose(WebViewDownloads.Ask);
    const chosen = takeOnce();
    gate.setPermit(WebViewDownloadPermit.Refuse);
    gate.noteDocument(WebViewDownloadGateTests.OTHER);
    const forbidden = takeOnce();

    Assert.areEqual("Refuse,Start,Wait,Start,Refuse,Start,Refuse", [undecided, allowed, held, onTheNextPage, refused, chosen, forbidden].join(","));
    Assert.areEqual(WebViewDownloads.Ask, gate.choice);
  }

  @TestMethod
  public forgetsThePermitOnlyWhereTheRuntimePartDecidesToo(): void {
    const [needing, free] = [this.open(false, true), this.open(false)];
    for (const gate of [needing, free]) {
      gate.setPermit(WebViewDownloadPermit.Allow);
      gate.forgetPermit();
    }

    Assert.areEqual("Refuse,Start", [needing, free].map(t => t.take(WebViewDownloadGateTests.FILE)).join(","));
  }

  @TestMethod
  public dropsAWaitingDownloadWhenItsPageIsLeftOrEitherSideRefuses(): void {
    const gate = this.open(true);
    const steps = [
      (): void => gate.noteDocument(WebViewDownloadGateTests.OTHER),
      (): void => gate.noteCrash(),
      (): void => gate.choose(WebViewDownloads.ToDownloads),
      (): void => gate.choose(WebViewDownloads.Refuse),
      (): void => gate.setPermit(WebViewDownloadPermit.Wait),
      (): void => gate.setPermit(WebViewDownloadPermit.Refuse)
    ];

    const counts = steps.map(t => {
      const before = this.dropped;
      t();
      return this.dropped - before;
    });

    Assert.areEqual("1,1,0,1,0,1", counts.join(","));
  }

  @TestMethod
  public knowsASavedPictureByItsOwnMarkOnceAndNeverByItsAddress(): void {
    const gate = this.open(true);
    const picture = "https://example.com/picture";
    const [one, two, three] = ["#noldova-save-1", "#noldova-save-2", "#noldova-save-3"];

    gate.expectPicture(one, "data:image/png;base64,AAAA");
    gate.expectPicture(two, picture);
    gate.expectPicture(three, picture);
    const taken = [picture, `${picture}${two}`, `${picture}${two}`, `https://other.example/${three}`, `${picture}${three}`, `data:image/png;base64,AAAA${one}`, picture]
      .map(t => gate.take(WebViewDownloadGateTests.FILE, t));

    Assert.areEqual("Wait,Picture,Refuse,Refuse,Refuse,Picture,Wait", taken.join(","));
  }

  @TestMethod
  public refusesASavedPictureThatComesAfterItsSaveHasEnded(): void {
    const mark = "#noldova-save-1";
    const ends: readonly ((gate: WebViewDownloadGate) => void)[] = [
      () => undefined, t => t.noteDocument("https://example.com/next"), t => t.noteCrash(), t => t.dropPicture(mark),
      () => {
        this.time += Resources.pictureMarkLifetime;
      },
      t => {
        for (let index = 0; index < Resources.pictureMarkLimit; index++)
          t.expectPicture(`#noldova-save-next-${index}`, WebViewDownloadGateTests.OTHER);
      }
    ];
    const taken = ends.map(end => {
      const gate = this.open(false);
      gate.expectPicture(mark, WebViewDownloadGateTests.OTHER);
      end(gate);
      return gate.take(WebViewDownloadGateTests.OTHER, `${WebViewDownloadGateTests.OTHER}${mark}`);
    });

    Assert.areEqual("Picture,Refuse,Refuse,Refuse,Refuse,Refuse", taken.join(","));
  }

  @TestMethod
  public endsAPendingSaveOnceDownloadsAreRefusedAlsoWhenTheyAreAllowedAgainAndTakesAFreshOne(): void {
    const [late, fresh] = ["#noldova-save-1", "#noldova-save-2"];
    const changes: readonly ((gate: WebViewDownloadGate) => void)[] = [
      t => t.choose(WebViewDownloads.Refuse), t => t.setPermit(WebViewDownloadPermit.Refuse), t => t.forgetPermit(), t => t.setPermit(WebViewDownloadPermit.Wait), t => t.choose(WebViewDownloads.Ask)
    ];
    const taken = changes.map(change => {
      const gate = this.open(false, true);
      gate.setPermit(WebViewDownloadPermit.Allow);
      gate.expectPicture(late, WebViewDownloadGateTests.OTHER);
      change(gate);
      gate.choose(WebViewDownloads.ToDownloads);
      gate.setPermit(WebViewDownloadPermit.Allow);
      gate.expectPicture(fresh, WebViewDownloadGateTests.OTHER);
      return [late, fresh].map(t => gate.take(WebViewDownloadGateTests.OTHER, `${WebViewDownloadGateTests.OTHER}${t}`)).join(" ");
    });

    Assert.areEqual("Refuse Picture,Refuse Picture,Refuse Picture,Picture Picture,Picture Picture", taken.join(","));
  }

  @TestMethod
  public savesAPictureOnlyWhileTheViewMayDownload(): void {
    const gate = this.open(true, true);
    const save = (): string => {
      gate.expectPicture("#noldova-save-1", WebViewDownloadGateTests.OTHER);
      return `${String(gate.allowsPicture)} ${gate.take(WebViewDownloadGateTests.OTHER, `${WebViewDownloadGateTests.OTHER}#noldova-save-1`)}`;
    };

    const undecided = save();
    gate.setPermit(WebViewDownloadPermit.Wait);
    const held = save();
    gate.setPermit(WebViewDownloadPermit.Allow);
    const allowed = save();
    gate.choose(WebViewDownloads.Refuse);
    const refused = save();

    Assert.areEqual("false Refuse,true Picture,true Picture,false Refuse", [undecided, held, allowed, refused].join(","));
  }

  private open(waits: boolean, needsPermit: boolean = false): WebViewDownloadGate {
    const gate = new WebViewDownloadGate(() => this.time);
    gate.open(new WebViewDownloadRules(WebViewDownloads.ToDownloads, waits, needsPermit), () => {
      this.dropped += 1;
    });
    return gate;
  }

  private take(gate: WebViewDownloadGate, count: number): string {
    return Array.from({ length: count }, () => gate.take(WebViewDownloadGateTests.FILE)).join(",");
  }

  private static load(): WebViewAskedLoad {
    return new WebViewAskedLoad(new FakeWebView(7, 3, "persist:browser.workspace-1").contents, WebViewDownloadGateTests.FILE, new WebViewNavigationPolicy([]), 1);
  }
}
