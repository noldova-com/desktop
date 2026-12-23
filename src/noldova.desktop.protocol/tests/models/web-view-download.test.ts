/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException, JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewDownload, WebViewDownloadFailure, WebViewDownloadState } from "@noldova/desktop.protocol";

@TestClass
export class WebViewDownloadTests {
  private static readonly ADDRESS: string = "https://example.com/report.pdf";

  @TestMethod
  public pinsItsWireForm(): void {
    const progressing = new WebViewDownload("1", "7", WebViewDownloadTests.ADDRESS, "report.pdf", null, "application/pdf", 10, 0, true, WebViewDownloadState.Progressing);
    const failed = new WebViewDownload("2", "7", WebViewDownloadTests.ADDRESS, "report.pdf", "/downloads/report.pdf", String.empty, 10, 40, false, WebViewDownloadState.Failed,
      "interrupted");

    Assert.areEqual("{\"id\":\"1\",\"view\":\"7\",\"address\":\"https://example.com/report.pdf\",\"name\":\"report.pdf\",\"type\":\"application/pdf\","
      + "\"received\":10,\"total\":0,\"canResume\":true,\"state\":\"Progressing\"}", JSON.stringify(progressing.toJson()));
    Assert.areEqual("{\"id\":\"2\",\"view\":\"7\",\"address\":\"https://example.com/report.pdf\",\"name\":\"report.pdf\",\"path\":\"/downloads/report.pdf\",\"type\":\"\","
      + "\"received\":10,\"total\":40,\"canResume\":false,\"state\":\"Failed\",\"reason\":\"interrupted\",\"failure\":\"Stopped\"}", JSON.stringify(failed.toJson()));
    Assert.areEqual(JSON.stringify(failed.toJson()), JSON.stringify(WebViewDownload.fromJson(failed.toJson()).toJson()));
    Assert.areEqual(JSON.stringify(progressing.toJson()), JSON.stringify(WebViewDownload.fromJson(progressing.toJson()).toJson()));
  }

  @TestMethod
  public isActiveUntilItEnds(): void {
    const states = Object.values(WebViewDownloadState).filter(t => new WebViewDownload("1", "7", WebViewDownloadTests.ADDRESS, "a.txt", "/a.txt", "text/plain", 0, 0, false, t,
      t === WebViewDownloadState.Failed ? "failed" : null).isActive);

    Assert.areEqual("Waiting,Progressing,Paused", states.join(","));
  }

  @TestMethod
  public refusesAnInvalidDownload(): void {
    const create = (id: string, view: string, name: string, path: string | null, received: number, total: number, state: WebViewDownloadState,
      reason: string | null): WebViewDownload => new WebViewDownload(id, view, WebViewDownloadTests.ADDRESS, name, path, String.empty, received, total, false, state, reason);
    const progressing = WebViewDownloadState.Progressing;

    Assert.areEqual("id", Assert.throws(() => create(" ", "7", "a.txt", null, 0, 0, progressing, null), ArgumentException).parameterName);
    Assert.areEqual("view", Assert.throws(() => create("1", String.empty, "a.txt", null, 0, 0, progressing, null), ArgumentException).parameterName);
    Assert.areEqual("name", Assert.throws(() => create("1", "7", " ", null, 0, 0, progressing, null), ArgumentException).parameterName);
    Assert.areEqual("received", Assert.throws(() => create("1", "7", "a.txt", null, -1, 0, progressing, null), ArgumentException).parameterName);
    Assert.areEqual("received", Assert.throws(() => create("1", "7", "a.txt", null, 0, 1.5, progressing, null), ArgumentException).parameterName);
    Assert.areEqual("reason", Assert.throws(() => create("1", "7", "a.txt", null, 0, 0, WebViewDownloadState.Failed, null), ArgumentException).parameterName);
    Assert.areEqual("reason", Assert.throws(() => create("1", "7", "a.txt", null, 0, 0, progressing, "failed"), ArgumentException).parameterName);
    Assert.areEqual("path", Assert.throws(() => create("1", "7", "a.txt", null, 0, 0, WebViewDownloadState.Completed, null), ArgumentException).parameterName);
  }

  @TestMethod
  public saysWhatFailed(): void {
    const create = (state: WebViewDownloadState, failure?: WebViewDownloadFailure | null): WebViewDownload => new WebViewDownload("1", "7", WebViewDownloadTests.ADDRESS, "a.txt",
      "/kept/a.txt", String.empty, 0, 0, false, state, state === WebViewDownloadState.Failed ? "failed" : null, failure);
    const kept = create(WebViewDownloadState.Failed, WebViewDownloadFailure.Kept);
    const unnamed = JsonReader.parse(JSON.stringify(kept.toJson()).replace(",\"failure\":\"Kept\"", String.empty)).toJson();

    Assert.areEqual(WebViewDownloadFailure.Kept, WebViewDownload.fromJson(kept.toJson()).failure);
    Assert.areEqual(WebViewDownloadFailure.Stopped, WebViewDownload.fromJson(unnamed).failure);
    Assert.isNull(create(WebViewDownloadState.Completed).failure);
    Assert.isNull(WebViewDownload.fromJson(create(WebViewDownloadState.Paused).toJson()).failure);
    Assert.areEqual(WebViewDownloadFailure.Stopped, WebViewDownload.fromJson(create(WebViewDownloadState.Paused, WebViewDownloadFailure.Stopped).toJson()).failure);
    Assert.areEqual("failure", Assert.throws(() => create(WebViewDownloadState.Failed, null), ArgumentException).parameterName);
    Assert.areEqual("failure", Assert.throws(() => create(WebViewDownloadState.Completed, WebViewDownloadFailure.Kept), ArgumentException).parameterName);
    Assert.areEqual("$.failure", Assert.throws(() => WebViewDownload.fromJson({ ...kept.toJson(), failure: "Lost" }), JsonException).path);
  }

  @TestMethod
  public namesTheInvalidField(): void {
    const valid = { id: "1", view: "7", address: WebViewDownloadTests.ADDRESS, name: "a.txt", type: "text/plain", received: 0, total: 0, canResume: false, state: "Paused" };

    Assert.areEqual("$.state", Assert.throws(() => WebViewDownload.fromJson({ ...valid, state: "Done" }), JsonException).path);
    Assert.areEqual("$.extra", Assert.throws(() => WebViewDownload.fromJson({ ...valid, extra: 1 }), JsonException).path);
    Assert.areEqual("$.reason", Assert.throws(() => WebViewDownload.fromJson({ ...valid, reason: "x" }), JsonException).path);
  }
}
