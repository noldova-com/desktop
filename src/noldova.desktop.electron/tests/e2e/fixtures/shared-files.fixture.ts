/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Page } from "@playwright/test";

import type { MainProcessFixture } from "./main-process.fixture.ts";
import { PageBridgeFixture } from "./page-bridge.fixture.ts";

export class SharedFilesFixture {
  private static readonly PARTITION: string = "persist:pages.main";

  public static shareAsync(window: Page): Promise<unknown> {
    return PageBridgeFixture.payloadAsync(window, "notes.sharePhoto", null);
  }

  public static shareTextAsync(window: Page): Promise<unknown> {
    return PageBridgeFixture.payloadAsync(window, "notes.shareText", null);
  }

  public static loadAsync(window: Page, address: string): Promise<unknown> {
    return window.evaluate(t => new Promise(resolve => {
      const image = new Image();
      image.onload = () => resolve([image.naturalWidth, image.naturalHeight]);
      image.onerror = () => resolve("refused");
      image.src = t;
    }), address);
  }

  public static fetchAsync(window: Page, address: string, method: string): Promise<unknown> {
    return window.evaluate(async ([target, verb]) => {
      try {
        const response = await fetch(target, { method: verb });
        return response.ok ? [response.status, await response.text()] : response.status;
      }
      catch {
        return "refused";
      }
    }, [address, method] as const);
  }

  public static frameAsync(window: Page, address: string): Promise<unknown> {
    return window.evaluate(t => new Promise(resolve => {
      const frame = document.createElement("iframe");
      const refused = (event: SecurityPolicyViolationEvent): void => {
        if (t.startsWith(event.blockedURI)) {
          document.removeEventListener("securitypolicyviolation", refused);
          frame.remove();
          resolve(event.effectiveDirective);
        }
      };
      document.addEventListener("securitypolicyviolation", refused);
      frame.src = t;
      document.body.append(frame);
    }), address);
  }

  public static fetchInPartitionAsync(mainProcess: MainProcessFixture, address: string): Promise<unknown> {
    return mainProcess.application.evaluate(async ({ WebContentsView, session }, [shared, partition]) => {
      const view = new WebContentsView({ webPreferences: { session: session.fromPartition(partition), sandbox: true, contextIsolation: true } });
      try {
        await view.webContents.loadURL("data:text/html,<!doctype html><title>Check</title>");
        return await view.webContents.executeJavaScript(`fetch(${JSON.stringify(shared)}).then(response => response.status, () => "refused")`);
      }
      finally {
        view.webContents.close();
      }
    }, [address, SharedFilesFixture.PARTITION] as const);
  }

  public static fetchFromOtherOriginAsync(mainProcess: MainProcessFixture, address: string): Promise<unknown> {
    return mainProcess.application.evaluate(async ({ WebContentsView, session }, shared) => {
      const view = new WebContentsView({ webPreferences: { session: session.defaultSession, sandbox: true, contextIsolation: true } });
      try {
        await view.webContents.loadURL("data:text/html,<!doctype html><title>Check</title>");
        return await view.webContents.executeJavaScript(`Promise.all([
          fetch(${JSON.stringify(shared)}).then(response => response.status, () => "refused"),
          fetch(${JSON.stringify(shared)}, { mode: "no-cors" }).then(response => [response.type, response.status], () => "refused")
        ])`);
      }
      finally {
        view.webContents.close();
      }
    }, address);
  }

  public static loadInSessionsAsync(mainProcess: MainProcessFixture, address: string): Promise<unknown> {
    return mainProcess.application.evaluate(async ({ WebContentsView, session }, [shared, partition]) => {
      const results: unknown[] = [];
      for (const target of [session.defaultSession, session.fromPartition(partition)]) {
        const view = new WebContentsView({ webPreferences: { session: target, sandbox: true, contextIsolation: true } });
        try {
          await view.webContents.loadURL("data:text/html,<!doctype html><title>Check</title>");
          results.push(await view.webContents.executeJavaScript(`new Promise(resolve => { const image = new Image(); image.onload = () => resolve("loaded"); image.onerror = () => resolve("refused"); image.src = ${JSON.stringify(shared)}; })`));
        }
        finally {
          view.webContents.close();
        }
      }
      return results;
    }, [address, SharedFilesFixture.PARTITION] as const);
  }

  public static sessionPagesAsync(mainProcess: MainProcessFixture): Promise<unknown> {
    return mainProcess.application.evaluate(({ session, webContents }) =>
      webContents.getAllWebContents().filter(t => t.session === session.defaultSession).map(t => t.getURL()));
  }
}
