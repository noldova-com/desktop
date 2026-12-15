/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonException, type JsonObject, type JsonValue } from "@noldova/context.json";
import { WebViewCutAddress, WebViewRequest, WebViewVerdict } from "@noldova/desktop.protocol";

import { LateVerdict } from "../../models/late-verdict.js";
import { Resources } from "../../resources.js";
import type { WebViewCenter } from "./web-view-center.js";

export class WebViewVerdicts {
  private readonly center: WebViewCenter;
  private readonly late: Map<number, LateVerdict> = new Map();
  private nextLate: number = 1;

  public constructor(center: WebViewCenter) {
    this.center = center;
  }

  public async judgeAsync(connection: number, requests: readonly JsonValue[]): Promise<readonly (WebViewVerdict | JsonObject | number)[]> {
    const answers: (WebViewVerdict | JsonObject | null)[] = requests.map(() => null);
    const verdicts = requests.map((request, index) => this.readVerdictAsync(connection, request).then(verdict => answers[index] = verdict));
    const turn = Promise.withResolvers<null>();
    const immediate = setImmediate(() => turn.resolve(null));
    await Promise.race([Promise.all(verdicts), turn.promise]);
    clearImmediate(immediate);
    return verdicts.map((verdict, index) => answers[index] ?? this.keep(new LateVerdict(connection, verdict)));
  }

  public async takeAsync(connection: number, id: JsonValue): Promise<WebViewVerdict | JsonObject> {
    const late = Number.isInteger(id) ? this.late.get(Number(id)) : undefined;
    if (Object.isUndefined(late) || late.connection !== connection)
      return WebViewVerdict.Allow;
    this.late.delete(Number(id));
    return await late.verdict;
  }

  private async readVerdictAsync(connection: number, value: JsonValue): Promise<WebViewVerdict | JsonObject> {
    let request: WebViewRequest;
    try {
      request = WebViewRequest.fromJson(value);
    }
    catch (error) {
      if (!(error instanceof JsonException))
        throw error;
      return WebViewVerdict.Allow;
    }
    const verdict = await this.center.judgeAsync(connection, request);
    return verdict instanceof WebViewCutAddress ? verdict.toJson() : verdict;
  }

  private keep(late: LateVerdict): number {
    const id = this.nextLate++;
    this.late.set(id, late);
    setTimeout(() => this.late.delete(id), Resources.webViewLateVerdictKeepMilliseconds).unref();
    return id;
  }
}
