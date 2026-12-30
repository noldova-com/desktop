/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonObject, JsonValue } from "@noldova/context.json";
import { Failure, FailureCode, type QualifiedName, Response, ShellMethods, WindowStateWrite, WindowStateWrites } from "@noldova/desktop.protocol";
import { ConnectionClosedException } from "@noldova/desktop.runtime";

import { FakeRuntimeConnection } from "./fake-runtime-connection.fixture.js";

interface IHeldSave {
  readonly layouts: ReadonlyMap<string, JsonObject>;
  readonly answer: PromiseWithResolvers<Response> | null;
}

export class HeldLayoutConnection extends FakeRuntimeConnection {
  private readonly saves: IHeldSave[] = [];
  private readonly onSaved: () => void;
  private saved: IHeldSave | null = null;

  public readonly onDisk: Map<string, JsonObject> = new Map();

  public constructor(onSaved: () => void) {
    super();
    this.onSaved = onSaved;
  }

  public get steps(): readonly string[] {
    if (!Object.isNull(this.saved))
      return ["answer"];
    return this.saves.length > 0 ? ["save", "fail"] : [];
  }

  public override callAsync(method: QualifiedName, payload: JsonValue): Promise<Response> {
    if (method.text === ShellMethods.writeWindowLayout.text) {
      this.hold([WindowStateWrite.fromJson(payload)], null);
      return Promise.resolve(Response.success("r", null));
    }
    if (method.text !== ShellMethods.writeWindowLayouts.text)
      return super.callAsync(method, payload);
    const answer = Promise.withResolvers<Response>();
    this.hold(WindowStateWrites.fromJson(payload).writes, answer);
    return answer.promise;
  }

  public run(step: string): void {
    if (step === "answer")
      this.answer(Response.success("r", null));
    else if (step === "save")
      this.save();
    else if (step === "lose")
      this.lose();
    else
      this.fail();
  }

  public seed(device: string, window: string, layout: JsonObject): void {
    const name = HeldLayoutConnection.nameOf(device, window);
    this.states.set(name, layout);
    this.onDisk.set(name, layout);
  }

  public static nameOf(device: string, window: string): string {
    return `${ShellMethods.writeWindowLayout.member}:${device}:${window}`;
  }

  private hold(writes: readonly WindowStateWrite[], answer: PromiseWithResolvers<Response> | null): void {
    const layouts = new Map(writes.map(({ key, value }) => [HeldLayoutConnection.nameOf(key.device, key.window), value]));
    for (const [name, layout] of layouts)
      this.states.set(name, layout);
    this.saves.push({ layouts, answer });
  }

  private save(): void {
    const save = this.saves.shift();
    if (Object.isUndefined(save))
      return;
    for (const [name, layout] of save.layouts)
      this.onDisk.set(name, layout);
    if (!Object.isNull(save.answer))
      this.saved = save;
    this.onSaved();
  }

  private lose(): void {
    const save = this.saved ?? this.saves.shift();
    this.saved = null;
    save?.answer?.reject(new ConnectionClosedException());
  }

  private fail(): void {
    const save = this.saves.shift();
    if (Object.isUndefined(save))
      return;
    for (const name of save.layouts.keys()) {
      const latest = this.saves.findLast(t => t.layouts.has(name))?.layouts.get(name) ?? this.onDisk.get(name);
      if (Object.isUndefined(latest))
        this.states.delete(name);
      else
        this.states.set(name, latest);
    }
    save.answer?.resolve(Response.failure("r", new Failure(FailureCode.Internal, "The database is busy.")));
  }

  private answer(response: Response): void {
    const saved = this.saved;
    this.saved = null;
    saved?.answer?.resolve(response);
  }
}
