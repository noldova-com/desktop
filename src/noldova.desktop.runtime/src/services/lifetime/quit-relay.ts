/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate as yieldTurn } from "node:timers/promises";

import "@noldova/context.core";
import { Failure, FailureCode, QuitAnswer, type QuitAnswered, QuitReport, QuitResult, ShellClients } from "@noldova/desktop.protocol";

import { MethodFailureException } from "../../exceptions/method-failure.exception.js";
import type { EventChannel } from "../../models/event-channel.js";
import { ProductInfo } from "../../models/product-info.js";
import type { RequestContext } from "../../models/request-context.js";
import { Resources } from "../../resources.js";
import type { RuntimeServer } from "../endpoint/runtime-server.js";

export class QuitRelay {
  private readonly server: RuntimeServer;
  private readonly quitting: EventChannel;
  private readonly waits: Map<RequestContext, PromiseWithResolvers<QuitReport>> = new Map();
  private readonly quittingMainProcesses: Set<number> = new Set();
  private mainProcesses: ReadonlySet<number> = new Set();
  private hasQuitValue: boolean = false;

  public constructor(server: RuntimeServer, quitting: EventChannel) {
    this.server = server;
    this.quitting = quitting;
  }

  public get hasQuit(): boolean {
    return this.hasQuitValue;
  }

  public countWaiting(context: RequestContext): number {
    return new Set([...this.waits.keys()].map(t => t.connection).filter(t => t !== context.connection)).size;
  }

  public quitAsync(context: RequestContext): Promise<QuitReport> {
    const isJoining = this.waits.size > 0;
    if (!isJoining) {
      const mainProcesses = this.server.clients.filter(t => t.client === ShellClients.mainProcess && t.connection !== context.connection).map(t => t.connection);
      if (mainProcesses.length === 0)
        return Promise.resolve(new QuitReport(QuitResult.NoMainProcess));
      this.mainProcesses = new Set(mainProcesses);
    }
    const wait = Promise.withResolvers<QuitReport>();
    this.waits.set(context, wait);
    context.signal.addEventListener(Resources.abortEvent, () => this.cancel(context), { once: true });
    if (!isJoining)
      this.quitting.publish(null);
    return wait.promise;
  }

  public recordAnswer(connection: number, answered: QuitAnswered): void {
    if (!this.mainProcesses.has(connection))
      return;
    this.fail(QuitRelay.failureOf(answered.answer));
  }

  public recordStop(connection: number, quitsAll: boolean): void {
    if (!this.server.clients.some(t => t.connection === connection && t.client === ShellClients.mainProcess))
      return;
    this.quittingMainProcesses.add(connection);
    if (quitsAll)
      this.hasQuitValue = true;
  }

  public check(): void {
    if (this.waits.size === 0 && this.server.clients.some(t => t.client === ShellClients.mainProcess && !this.quittingMainProcesses.has(t.connection)))
      this.hasQuitValue = false;
    if (this.waits.size > 0 && !this.server.clients.some(t => this.mainProcesses.has(t.connection)))
      this.finish(Resources.formatQuitUnanswered(ProductInfo.current.name));
    for (const connection of this.quittingMainProcesses) {
      if (!this.server.clients.some(t => t.connection === connection))
        this.quittingMainProcesses.delete(connection);
    }
  }

  public async endAsync(): Promise<void> {
    if (this.waits.size === 0)
      return;
    this.finish(Resources.formatQuitInterrupted(ProductInfo.current.name));
    await yieldTurn();
  }

  private static failureOf(answer: QuitAnswer): Failure {
    const productName = ProductInfo.current.name;
    if (answer === QuitAnswer.Stayed)
      return new Failure(FailureCode.Cancelled, Resources.formatQuitKept(productName));
    if (answer === QuitAnswer.KeptOpen)
      return new Failure(FailureCode.Cancelled, Resources.formatQuitKeptByDocument(productName));
    if (answer === QuitAnswer.KeptUnsavedText)
      return new Failure(FailureCode.Cancelled, Resources.formatQuitKeptForUnsavedText(productName));
    return new Failure(FailureCode.Conflict, Resources.formatQuitSaveFailed(productName));
  }

  private finish(unanswered: string): void {
    if (![...this.mainProcesses].some(t => this.quittingMainProcesses.has(t))) {
      this.fail(new Failure(FailureCode.Unavailable, unanswered));
      return;
    }
    this.hasQuitValue = true;
    for (const wait of this.takeWaits())
      wait.resolve(new QuitReport(QuitResult.Quit));
  }

  private fail(failure: Failure): void {
    for (const wait of this.takeWaits())
      wait.reject(new MethodFailureException(failure));
  }

  private cancel(context: RequestContext): void {
    this.waits.delete(context);
    if (this.waits.size === 0)
      this.mainProcesses = new Set();
  }

  private takeWaits(): PromiseWithResolvers<QuitReport>[] {
    const waits = [...this.waits.values()];
    this.waits.clear();
    this.mainProcesses = new Set();
    return waits;
  }
}
