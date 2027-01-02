/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { appendFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { JsonReader } from "@noldova/context.json";
import { QualifiedName, SettingScope } from "@noldova/desktop.protocol";
import type { IRuntimePart, IRuntimePartContext } from "@noldova/desktop.runtime";

import { Resources } from "./resources.js";

export class RuntimePart implements IRuntimePart {
  private readonly held: (() => void)[] = [];
  private readonly cancelStarted: PromiseWithResolvers<void> = Promise.withResolvers();
  private readonly cancelled: PromiseWithResolvers<void> = Promise.withResolvers();
  private isHolding: boolean = false;

  public async activateAsync(context: IRuntimePartContext): Promise<void> {
    const isMany = existsSync(path.join(context.moduleFolder, Resources.manyTabsMarker));
    const isLongCount = existsSync(path.join(context.moduleFolder, Resources.longCountMarker));
    const hasWelcome = existsSync(path.join(context.moduleFolder, Resources.welcomeMarker));
    const hasSessions = existsSync(path.join(context.moduleFolder, Resources.sessionsMarker));
    const hasFeed = existsSync(path.join(context.moduleFolder, Resources.feedMarker));
    const hasBoard = existsSync(path.join(context.moduleFolder, Resources.boardMarker));
    const hasMention = existsSync(path.join(context.moduleFolder, Resources.mentionMarker));
    const hasWide = existsSync(path.join(context.moduleFolder, Resources.wideMarker));
    const hasSections = existsSync(path.join(context.moduleFolder, Resources.sectionsMarker));
    const hasNoDocument = existsSync(path.join(context.moduleFolder, Resources.noDocumentMarker));
    const closesWindow = existsSync(path.join(context.moduleFolder, Resources.closeWindowMarker));
    const hasUndo = existsSync(path.join(context.moduleFolder, Resources.undoMarker));
    const hasTabRow = existsSync(path.join(context.moduleFolder, Resources.tabRowMarker));
    const hasCancel = existsSync(path.join(context.moduleFolder, Resources.cancelMarker));
    const hasQuestion = existsSync(path.join(context.moduleFolder, Resources.questionMarker));
    this.isHolding = existsSync(path.join(context.moduleFolder, Resources.holdFirstOptionsMarker));
    const runtime = randomUUID();
    const inbox = new SettingScope(QualifiedName.parse(Resources.folderScope), Resources.inbox);
    for (const note of Resources.inboxNotes)
      context.settings.setScopeParent(new SettingScope(QualifiedName.parse(Resources.noteScope), note), inbox);
    context.registerMethod(Resources.optionsMethod, {
      handleAsync: async () => {
        if (this.isHolding) {
          this.isHolding = false;
          await new Promise<void>(resolve => this.held.push(resolve));
        }
        return { isMany, isLongCount, hasWelcome, hasSessions, hasFeed, hasBoard, hasMention, hasWide, hasSections, hasNoDocument, closesWindow, hasUndo, hasTabRow, hasCancel, hasQuestion, runtime };
      }
    });
    context.registerMethod(Resources.holdOptionsMethod, {
      handleAsync: async () => {
        this.isHolding = true;
        return null;
      }
    });
    context.registerMethod(Resources.heldOptionsMethod, { handleAsync: async () => this.held.length });
    context.registerMethod(Resources.sharePhotoMethod, {
      handleAsync: async request => {
        const photo = path.join(context.moduleFolder, Resources.photoFile);
        await mkdir(context.moduleFolder, { recursive: true });
        await writeFile(photo, Buffer.from(Resources.photo, "base64"));
        return await context.files.shareAsync(photo, request, { mediaType: Resources.photoMediaType });
      }
    });
    context.registerMethod(Resources.shareTextMethod, {
      handleAsync: async request => {
        const text = path.join(context.moduleFolder, Resources.textFile);
        await mkdir(context.moduleFolder, { recursive: true });
        await writeFile(text, Array.from({ length: Resources.textLines }, (_, i) => `${Resources.textLine}${i}`).join("\n"));
        return await context.files.shareAsync(text, request, { mediaType: Resources.textMediaType });
      }
    });
    context.registerMethod(Resources.moveToTrashMethod, {
      handleAsync: async request => {
        const item = JsonReader.fromValue(request.payload);
        await context.trash.moveAsync(path.join(context.moduleFolder, item.readString(Resources.folderField)), item.readString(Resources.nameField));
        return null;
      }
    });
    context.registerMethod(Resources.waitForCancelMethod, {
      handleAsync: request => {
        request.signal.addEventListener(Resources.abortEvent, () => this.cancelled.resolve(), { once: true });
        this.cancelStarted.resolve();
        return new Promise(() => undefined);
      }
    });
    context.registerMethod(Resources.cancelStartedMethod, {
      handleAsync: async () => {
        await this.cancelStarted.promise;
        return null;
      }
    });
    context.registerMethod(Resources.cancelledMethod, {
      handleAsync: async () => {
        await this.cancelled.promise;
        return null;
      }
    });
    context.registerMethod(Resources.recordLastClosedMethod, {
      handleAsync: async request => {
        const closed = JsonReader.fromValue(request.payload).readString(Resources.lastClosedField);
        await appendFile(path.join(context.moduleFolder, Resources.lastClosedFile), `${closed}\n`);
        return null;
      }
    });
    context.registerMethod(Resources.releaseOptionsMethod, {
      handleAsync: async () => {
        this.held.splice(0).forEach(release => release());
        return null;
      }
    });
  }

  public async deactivateAsync(): Promise<void> {
  }
}
