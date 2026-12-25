/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader, type JsonObject } from "@noldova/context.json";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import { WebViewFileRequest } from "../models/web-view-file-request.js";
import { Resources } from "../resources.js";

export class WebViewFileChooser {
  private readonly view: string;
  private readonly askAsync: (request: WebViewFileRequest) => Promise<readonly string[]>;
  private readonly log: (text: string) => void;
  private isAsking: boolean = false;

  public constructor(view: string, askAsync: (request: WebViewFileRequest) => Promise<readonly string[]>, log: (text: string) => void) {
    this.view = view;
    this.askAsync = askAsync;
    this.log = log;
  }

  public async chooseAsync(guest: IWebViewContents, params: unknown, session: string, isAllowed: () => boolean): Promise<string | null> {
    const chooser = JsonReader.fromValue(params);
    if (this.isAsking || !chooser.hasField(Resources.backendNodeIdField))
      return Resources.fileChooserRequest;
    this.isAsking = true;
    try {
      const target = String.isNullOrWhitespace(session) ? undefined : session;
      const field: JsonObject = { [Resources.backendNodeIdField]: chooser.readNumber(Resources.backendNodeIdField) };
      const frame = chooser.readString(Resources.frameIdField);
      const request = await this.readFieldAsync(guest, frame, field, target, Resources.readFileFieldScript);
      if (Object.isNull(request) || !isAllowed())
        return Resources.fileChooserRequest;
      if (request.lacksSite)
        return Resources.folderWithoutSiteRequest;
      const paths = await this.askAsync(request);
      if (!isAllowed())
        return Resources.fileChooserRequest;
      const current = await this.readFieldAsync(guest, frame, field, target, paths.length === 0 ? Resources.cancelFileFieldScript : Resources.readFileFieldScript);
      if (paths.length === 0)
        return null;
      if (Object.isNull(current) || !current.asksAs(request) || !isAllowed())
        return Resources.fileChooserRequest;
      await guest.debugger.sendCommand(Resources.setFilesMethod, { ...field, [Resources.filesField]: [...paths] }, target);
      return null;
    }
    catch (error) {
      if (!Resources.goneFilePageErrors.some(t => String(error).includes(t)))
        this.log(Resources.formatWebViewFilesNotGiven(this.view, String(error)));
      return Resources.fileChooserRequest;
    }
    finally {
      this.isAsking = false;
    }
  }

  private async readFieldAsync(guest: IWebViewContents, frame: string, field: JsonObject, session: string | undefined, script: string): Promise<WebViewFileRequest | null> {
    const world = JsonReader.fromValue(await guest.debugger.sendCommand(Resources.createIsolatedWorldMethod,
      { [Resources.frameIdField]: frame, [Resources.worldNameField]: Resources.fileWorld }, session));
    const node = JsonReader.fromValue(await guest.debugger.sendCommand(Resources.resolveNodeMethod,
      { ...field, [Resources.executionContextIdField]: world.readNumber(Resources.executionContextIdField) }, session));
    const answer = JsonReader.fromValue(await guest.debugger.sendCommand(Resources.callFunctionMethod, {
      [Resources.objectIdField]: node.readObject(Resources.objectField).readString(Resources.objectIdField),
      [Resources.functionDeclarationField]: script,
      [Resources.returnByValueField]: true,
      [Resources.silentField]: true
    }, session)).readObject(Resources.resultField);
    return answer.hasField(Resources.valueField) ? WebViewFileRequest.read(answer.readObject(Resources.valueField)) : null;
  }
}
