/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { QualifiedName } from "@noldova/desktop.protocol";
import { type IMethodHandler, MethodRegisteredException, MethodRegistry } from "@noldova/desktop.runtime";

@TestClass
export class MethodRegistryTests {
  private static readonly NAME: QualifiedName = new QualifiedName("notes", "open");
  private static readonly FIRST: IMethodHandler = { handleAsync: () => Promise.resolve(1) };
  private static readonly SECOND: IMethodHandler = { handleAsync: () => Promise.resolve(2) };

  @TestMethod
  public findsARegisteredHandlerByName(): void {
    const registry = new MethodRegistry();

    registry.register(MethodRegistryTests.NAME, MethodRegistryTests.FIRST);

    Assert.areEqual(MethodRegistryTests.FIRST, registry.find(QualifiedName.parse("notes.open")));
    Assert.isUndefined(registry.find(new QualifiedName("notes", "close")));
  }

  @TestMethod
  public refusesASecondHandlerForOneName(): void {
    const registry = new MethodRegistry();
    registry.register(MethodRegistryTests.NAME, MethodRegistryTests.FIRST);

    const exception = Assert.throws(() => registry.register(MethodRegistryTests.NAME, MethodRegistryTests.SECOND), MethodRegisteredException);

    Assert.areEqual("The method notes.open is already registered.", exception.message);
    Assert.areEqual(MethodRegistryTests.FIRST, registry.find(MethodRegistryTests.NAME));
  }

  @TestMethod
  public disposingARegistrationRemovesOnlyItsOwnHandler(): void {
    const registry = new MethodRegistry();
    const first = registry.register(MethodRegistryTests.NAME, MethodRegistryTests.FIRST);

    first[Symbol.dispose]();
    Assert.isUndefined(registry.find(MethodRegistryTests.NAME));
    registry.register(MethodRegistryTests.NAME, MethodRegistryTests.SECOND);
    first[Symbol.dispose]();

    Assert.areEqual(MethodRegistryTests.SECOND, registry.find(MethodRegistryTests.NAME));
  }

  @TestMethod
  public tellsWhoeverListensOnceWhenAMethodIsWithdrawn(): void {
    const registry = new MethodRegistry();
    const heard: string[] = [];
    const first = registry.register(MethodRegistryTests.NAME, MethodRegistryTests.FIRST);
    const other = registry.register(new QualifiedName("notes", "close"), MethodRegistryTests.FIRST);
    registry.onWithdrawn(MethodRegistryTests.NAME, () => heard.push(`open ${Object.isUndefined(registry.find(MethodRegistryTests.NAME))}`));
    registry.onWithdrawn(MethodRegistryTests.NAME, () => heard.push("disposed"))[Symbol.dispose]();

    other[Symbol.dispose]();
    Assert.areEqual(0, heard.length);
    first[Symbol.dispose]();
    const second = registry.register(MethodRegistryTests.NAME, MethodRegistryTests.SECOND);
    first[Symbol.dispose]();
    second[Symbol.dispose]();

    Assert.areEqual("open true", heard.join(","));
  }

  @TestMethod
  public keepsAHandlerRegisteredAgainWhenItsEarlierRegistrationIsDisposedAgain(): void {
    const registry = new MethodRegistry();
    const heard: string[] = [];
    const first = registry.register(MethodRegistryTests.NAME, MethodRegistryTests.FIRST);
    first[Symbol.dispose]();
    const second = registry.register(MethodRegistryTests.NAME, MethodRegistryTests.FIRST);
    registry.onWithdrawn(MethodRegistryTests.NAME, () => heard.push("withdrawn"));

    first[Symbol.dispose]();
    Assert.areEqual(MethodRegistryTests.FIRST, registry.find(MethodRegistryTests.NAME));
    Assert.areEqual(0, heard.length);
    second[Symbol.dispose]();

    Assert.areEqual("withdrawn", heard.join(","));
  }

  @TestMethod
  public tellsEveryListenerOfAWithdrawalThoughOneThrowsAndThenThrowsItsError(): void {
    const registry = new MethodRegistry();
    const heard: string[] = [];
    const first = registry.register(MethodRegistryTests.NAME, MethodRegistryTests.FIRST);
    registry.onWithdrawn(MethodRegistryTests.NAME, () => {
      throw new Error("The listener broke.");
    });
    registry.onWithdrawn(MethodRegistryTests.NAME, () => heard.push("first"));

    const failure = Assert.throws(() => first[Symbol.dispose](), Error);
    const second = registry.register(MethodRegistryTests.NAME, MethodRegistryTests.SECOND);
    registry.onWithdrawn(MethodRegistryTests.NAME, () => heard.push("second"));
    second[Symbol.dispose]();

    Assert.areEqual("The listener broke.", failure.message);
    Assert.areEqual("first,second", heard.join(","));
  }
}
