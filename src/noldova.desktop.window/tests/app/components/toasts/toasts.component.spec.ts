/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Component, ErrorHandler, type WritableSignal, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";

import { DialogService, type IOverlayLayerHold } from "@noldova/ui.components.angular";
import type { JsonValue } from "@noldova/context.json";
import { CommandRun, Notification, NotificationAction, NotificationPost, NotificationSeverity, NotificationState, QualifiedName, ShellNotifications } from "@noldova/desktop.protocol";

import { ToastsComponent } from "../../../../src/app/components/toasts/toasts.component";
import { MomentaryNotificationService } from "../../../../src/app/services/momentary-notification.service";
import { NotificationService } from "../../../../src/app/services/notification.service";
import { OverlayLayerService } from "../../../../src/app/services/overlay-layer.service";
import { ToastService } from "../../../../src/app/services/toast.service";
import { AppearanceFixture } from "@noldova/ui.components.angular/testing";
import { ModuleStatusFixture } from "../../../fixtures/module-status.fixture";
import { TooltipFixture } from "../../../fixtures/tooltip.fixture";
import { DomFixture } from "../../../fixtures/dom.fixture";
import { TimeFormatsFixture } from "../../../fixtures/time-formats.fixture";

class FakeNotificationService {
  public readonly calls: string[] = [];
  public readonly stateValue: WritableSignal<NotificationState> = signal(new NotificationState([], false, [], 0));
  public readonly state = this.stateValue.asReadonly();
  public readonly firstRead = signal(new NotificationState([], false, [], 0)).asReadonly();
  public failure: Error | null = null;

  public isAvailable(command: CommandRun): boolean {
    return command.name.text !== "clock.reset";
  }

  public runAsync(command: CommandRun): Promise<JsonValue> {
    this.calls.push(`run ${command.name.text}`);
    return Object.isNull(this.failure) ? Promise.resolve(null) : Promise.reject(this.failure);
  }
}

class FakeOverlayLayerService {
  public readonly areas: WritableSignal<readonly DOMRectReadOnly[]> = signal<readonly DOMRectReadOnly[]>([]);
  public readonly places: (readonly number[])[] = [];
  public readonly root: HTMLElement = document.createElement("div");
  public isReady: boolean = true;

  public show(place: DOMRectReadOnly): IOverlayLayerHold | null {
    if (!this.isReady)
      return null;
    this.places.push([place.width, place.height]);
    document.body.append(this.root);
    return {
      root: this.root,
      move: moved => this.places.push([moved.width, moved.height]),
      close: () => this.root.remove()
    };
  }
}

@Component({
  template: `<button type="button" class="inside">Keep working</button>`
})
class OpenDialogComponent {
}

function announced(): HTMLElement | null {
  return document.querySelector<HTMLElement>(".cdk-live-announcer-element");
}

describe("ToastsComponent", () => {
  const run = (name: string): CommandRun => new CommandRun(QualifiedName.parse(name), null);
  let notifications: FakeNotificationService;
  let errors: unknown[];
  let formats: TimeFormatsFixture;
  let layer: FakeOverlayLayerService;

  const toast = (id: number, options: Partial<{ severity: NotificationSeverity; open: string; actions: readonly string[]; progress: number | typeof NotificationPost.indeterminate; text: string }> = {}): Notification =>
    new Notification(String(id), id, new NotificationPost(
      QualifiedName.parse(`notes.kind${id}`), null, `Title ${id}`, options.text ?? null, options.severity ?? NotificationSeverity.Warning,
      Object.isUndefined(options.open) ? null : run(options.open), (options.actions ?? []).map(t => new NotificationAction(`Run ${t}`, run(t))), options.progress ?? null),
    "2026-10-03T08:00:00.000Z", false);

  async function renderAsync(...list: Notification[]): Promise<ComponentFixture<ToastsComponent>> {
    const fixture = TestBed.createComponent(ToastsComponent);
    await fixture.whenStable();
    notifications.stateValue.set(new NotificationState(list, false, [], Math.max(0, ...list.map(t => t.sequence))));
    await fixture.whenStable();
    return fixture;
  }

  function toasts(fixture: ComponentFixture<ToastsComponent>): HTMLElement[] {
    return [...DomFixture.host(fixture).querySelectorAll<HTMLElement>(".nol-toast")];
  }

  beforeEach(() => {
    notifications = new FakeNotificationService();
    formats = new TimeFormatsFixture();
    layer = new FakeOverlayLayerService();
    errors = [];
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    TestBed.configureTestingModule({
      providers: [
        { provide: NotificationService, useValue: notifications },
        { provide: OverlayLayerService, useValue: layer },
        { provide: ErrorHandler, useValue: { handleError: (error: unknown) => errors.push(error) } },
        formats.provider
      ]
    });
    ModuleStatusFixture.report(ModuleStatusFixture.create("notes", "Notes"));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    AppearanceFixture.reset();
  });

  it("shows each toast's severity, title, text, progress, actions and close, and announces it", async () => {
    const fixture = await renderAsync(
      toast(2, { severity: NotificationSeverity.Error, text: "The disk is full.", open: "notes.open", actions: ["notes.retry", "clock.reset"] }),
      toast(1, { progress: NotificationPost.indeterminate }));
    const [second, first] = toasts(fixture);

    expect(toasts(fixture).map(t => t.dataset["notification"])).toEqual(["1", "2"]);
    expect(first?.querySelector(".nol-toast-severity")?.getAttribute("aria-label")).toBe("Error");
    expect(first?.querySelector<HTMLButtonElement>("button.nol-toast-open")?.textContent?.trim()).toBe("Title 2");
    expect(first?.querySelector(".nol-toast-text")?.textContent).toBe("The disk is full.");
    expect([...first?.querySelectorAll<HTMLButtonElement>(".nol-toast-action") ?? []].map(t => t.disabled)).toEqual([false, true]);
    expect(second?.querySelector("span.nol-toast-title")?.textContent).toBe("Title 1");
    expect(second?.querySelector("nol-progress")?.hasAttribute("aria-valuenow")).toBe(false);
    expect(second?.querySelector(".nol-toast-close")?.getAttribute("aria-label")).toBe("Close");
    await TooltipFixture.expectTooltipAsync(DomFixture.one(DomFixture.present(second), ".nol-toast-close"), "Close");
    await vi.waitFor(() => expect([announced()?.getAttribute("aria-live"), announced()?.textContent]).toEqual(["assertive", "Title 1. Title 2. The disk is full."]));
  });

  it("keeps one toast with the new text when the reason that no terminal opens changes at once, and none after one opens", async () => {
    const unavailable = (sequence: number, text: string): Notification => new Notification("1", sequence,
      new NotificationPost(ShellNotifications.terminalsUnavailable, "runtime", "Terminals can't be opened", text, NotificationSeverity.Warning, null, [], null),
      "2026-10-03T08:00:00.000Z", false);
    const fixture = await renderAsync(unavailable(1, "It doesn't answer."));
    const shown = (): (string | null | undefined)[] => toasts(fixture).map(t => t.querySelector(".nol-toast-text")?.textContent);
    const first = shown();

    notifications.stateValue.set(new NotificationState([unavailable(2, "Move this file away.")], false, [], 2));
    await fixture.whenStable();
    const changed = shown();
    notifications.stateValue.set(new NotificationState([], false, [], 2));
    await fixture.whenStable();

    expect([first, changed, shown()]).toEqual([["It doesn't answer."], ["Move this file away."], []]);
  });

  it("shows its toasts in the layer above a native view while one covers the page, follows their size there, and brings them back after it", async () => {
    const fixture = await renderAsync(toast(1));
    const host = DomFixture.host(fixture);
    const home = host.parentElement;
    const size = (): readonly number[] => [host.getBoundingClientRect().width, host.getBoundingClientRect().height];
    layer.areas.set([new DOMRectReadOnly(0, 0, 100, 100)]);
    await fixture.whenStable();
    const inLayer = host.parentElement === layer.root;
    notifications.stateValue.set(new NotificationState([toast(1), toast(2, { text: "The disk is full." })], false, [], 2));
    await fixture.whenStable();
    await vi.waitFor(() => expect(layer.places.at(-1)).toEqual(size()));
    const places = layer.places.length;
    layer.areas.set([]);
    await fixture.whenStable();

    expect([inLayer, places > 1]).toEqual([true, true]);
    expect([host.parentElement === home, host.style.position, layer.root.isConnected]).toEqual([true, "", false]);
  });

  it("stays in the page while there is no toast or the layer isn't ready, tries again when a toast changes its size, and leaves the layer when it ends", async () => {
    const fixture = await renderAsync();
    const host = DomFixture.host(fixture);
    layer.isReady = false;
    layer.areas.set([new DOMRectReadOnly(0, 0, 100, 100)]);
    await fixture.whenStable();
    notifications.stateValue.set(new NotificationState([toast(1)], false, [], 1));
    await fixture.whenStable();
    const before = [host.parentElement === layer.root, layer.places.length];
    layer.isReady = true;
    DomFixture.one(host, ".nol-toast").style.height = "20rem";
    await vi.waitFor(() => expect(host.parentElement).toBe(layer.root));
    fixture.destroy();

    expect(before).toEqual([false, 0]);
    expect(layer.root.isConnected).toBe(false);
  });

  it("announces a toast from outside the window, so a screen reader still hears it while a dialog holds the window inert", async () => {
    const fixture = TestBed.createComponent(ToastsComponent);
    await fixture.whenStable();
    const dialog = TestBed.inject(DialogService).open(OpenDialogComponent, ".inside");
    await vi.waitFor(() => expect(document.activeElement?.classList.contains("inside")).toBe(true));

    notifications.stateValue.set(new NotificationState([toast(1, { text: "The clock ticked." })], false, [], 1));
    await fixture.whenStable();
    await vi.waitFor(() => expect(announced()?.textContent).toBe("Title 1. The clock ticked."));
    const isWindowInert = !Object.isNull(DomFixture.host(fixture).closest("[inert]"));
    const isRegionLive = Object.isNull(announced()?.closest("[inert], [aria-hidden=true]"));
    dialog.close();

    expect(toasts(fixture).length).toBe(1);
    expect([isWindowInert, isRegionLive, announced()?.getAttribute("aria-live")]).toEqual([true, true, "polite"]);
  });

  it("writes a toast's time in the time format, and rewrites it when the format changes", async () => {
    const alarm = new Notification("2", 2, new NotificationPost(QualifiedName.parse("clock.alarm"), null, "Alarm", null, NotificationSeverity.Info, null, [], null),
      new Date(2026, 9, 3, 13, 5).toISOString(), false);
    const fixture = await renderAsync(alarm);
    const time = (): string | undefined => toasts(fixture)[0]?.querySelector(".nol-toast-meta")?.textContent?.split(" · ")[1]?.trim();
    const before = time();
    formats.use("HH:mm", "d MMM yyyy, HH:mm");
    await fixture.whenStable();

    expect([before, time()]).toEqual(["1:05 PM", "13:05"]);
  });

  it("names each toast's module, by the display name the runtime reports for it, and the time it was posted", async () => {
    const clock = new Notification("2", 2, new NotificationPost(QualifiedName.parse("clock.alarm"), null, "Alarm", null, NotificationSeverity.Info, null, [], null),
      "2026-10-03T08:05:00.000Z", false);
    const fixture = await renderAsync(clock, toast(1));

    expect(toasts(fixture).map(t => t.querySelector(".nol-toast-meta")?.textContent?.split(" · ")[0])).toEqual(["Notes", "clock"]);
    expect(toasts(fixture)[1]?.querySelector(".nol-toast-meta")?.textContent).toMatch(/ · \d{1,2}:05/);
  });

  it("runs an action or the open command and closes the toast, closes one on Close and reports an action that fails", async () => {
    const fixture = await renderAsync(toast(3, { open: "notes.open" }), toast(2, { actions: ["notes.retry"], progress: 0.5 }), toast(1));
    notifications.failure = new Error("Retry failed.");

    toasts(fixture)[1]?.querySelector<HTMLButtonElement>(".nol-toast-action")?.click();
    await fixture.whenStable();
    toasts(fixture)[1]?.querySelector<HTMLButtonElement>("button.nol-toast-open")?.click();
    await fixture.whenStable();
    toasts(fixture)[0]?.querySelector<HTMLButtonElement>(".nol-toast-close")?.click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(errors.length).toBe(2));

    expect(toasts(fixture)).toEqual([]);
    expect(notifications.calls).toEqual(["run notes.retry", "run notes.open"]);
  });

  it("runs nothing when the notification changes under a held action, title or Close, keeps the toast, and does what the button means now at the next press", async () => {
    const show = (sequence: number, command: string): Notification => new Notification("1", sequence, toast(1, { open: command, actions: [command] }).post, "2026-10-03T08:00:00.000Z", false);
    const fixture = await renderAsync(show(1, "notes.retry"));
    const buttons = ["button.nol-toast-open", ".nol-toast-action", ".nol-toast-close"].map(t => DomFixture.oneOf(DomFixture.present(toasts(fixture)[0]), t, HTMLButtonElement));

    for (const button of buttons)
      button.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1, bubbles: true }));
    notifications.stateValue.set(new NotificationState([show(2, "notes.discard")], false, [], 2));
    await fixture.whenStable();
    for (const button of buttons)
      button.dispatchEvent(new PointerEvent("click", { pointerId: 1, detail: 1, bubbles: true }));
    await fixture.whenStable();
    const afterHeld = [buttons.every(t => t.isConnected), toasts(fixture).length, notifications.calls.length];
    buttons.slice(0, 2).forEach(t => t.click());

    expect([afterHeld, notifications.calls]).toEqual([[true, 1, 0], ["run notes.discard", "run notes.discard"]]);
  });

  it("keeps a notification shown only for the moment that took another's place under a held Close, until the next press", async () => {
    const fixture = await renderAsync();
    const momentary = TestBed.inject(MomentaryNotificationService);
    const show = async (title: string): Promise<HTMLButtonElement> => {
      momentary.show(new NotificationPost(QualifiedName.parse("notes.archived"), "archived", title, null, NotificationSeverity.Info, null, [], null));
      await fixture.whenStable();
      return DomFixture.oneOf(DomFixture.present(toasts(fixture)[0]), ".nol-toast-close", HTMLButtonElement);
    };
    const button = await show("Archived");

    button.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1, bubbles: true }));
    const later = await show("Restored");
    button.dispatchEvent(new PointerEvent("click", { pointerId: 1, detail: 1, bubbles: true }));
    await fixture.whenStable();
    const afterHeld = toasts(fixture).map(t => t.querySelector(".nol-toast-title")?.textContent);
    button.click();
    await fixture.whenStable();

    expect([later === button, afterHeld, toasts(fixture), momentary.notifications()]).toEqual([true, ["Restored"], [], []]);
  });

  it("runs the button of a notification shown only for the moment and closes it, in the look of the others", async () => {
    const fixture = await renderAsync(toast(1, { actions: ["notes.retry"] }));
    const momentary = TestBed.inject(MomentaryNotificationService);
    momentary.show(new NotificationPost(QualifiedName.parse("notes.archived"), "archived", "Archived", null, NotificationSeverity.Warning, null,
      [new NotificationAction("Undo", run("notes.undoArchive"))], null));
    await fixture.whenStable();
    const [kept, shown] = toasts(fixture).map(t => [...t.querySelectorAll("*")].map(u => u.className));

    toasts(fixture)[1]?.querySelector<HTMLButtonElement>(".nol-toast-action")?.click();
    await fixture.whenStable();

    expect(shown).toEqual(kept);
    expect(notifications.calls).toEqual(["run notes.undoArchive"]);
    expect(toasts(fixture).map(t => t.dataset["notification"])).toEqual(["1"]);
    expect(momentary.notifications()).toEqual([]);
  });

  it("keeps the notification its button's command shows in its place", async () => {
    const fixture = await renderAsync();
    const momentary = TestBed.inject(MomentaryNotificationService);
    const archived = (title: string, actions: readonly NotificationAction[]): NotificationPost =>
      new NotificationPost(QualifiedName.parse("notes.archived"), "archived", title, null, NotificationSeverity.Info, null, actions, null);
    momentary.show(archived("Archived", [new NotificationAction("Undo", run("notes.undoArchive"))]));
    await fixture.whenStable();
    vi.spyOn(notifications, "runAsync").mockImplementation(() => {
      momentary.show(archived("Restored", []));
      return Promise.resolve(null);
    });

    toasts(fixture)[0]?.querySelector<HTMLButtonElement>(".nol-toast-action")?.click();
    await fixture.whenStable();

    expect(toasts(fixture).map(t => t.querySelector(".nol-toast-title")?.textContent)).toEqual(["Restored"]);
  });

  it("pauses a toast's timer while it is hovered or holds focus and resumes when both leave", async () => {
    const fixture = await renderAsync(toast(1, { severity: NotificationSeverity.Info }));
    const service = TestBed.inject(ToastService);
    const pause = vi.spyOn(service, "pause");
    const resume = vi.spyOn(service, "resume");
    const element = DomFixture.present(toasts(fixture)[0]);
    const close = DomFixture.oneOf(element, ".nol-toast-close", HTMLButtonElement);

    element.dispatchEvent(new MouseEvent("mouseenter"));
    close.focus();
    element.dispatchEvent(new MouseEvent("mouseleave"));
    const resumedWhileFocused = resume.mock.calls.length;
    close.blur();

    expect(pause).toHaveBeenCalledWith("1");
    expect(resumedWhileFocused).toBe(0);
    expect(resume).toHaveBeenCalledWith("1");
  });

  for (const theme of AppearanceFixture.themes)
    it(`takes its surface and width from the ${theme.id} theme`, async () => {
      AppearanceFixture.apply(theme);
      const fixture = await renderAsync(toast(1));
      const style = getComputedStyle(DomFixture.present(toasts(fixture)[0]));

      expect(style.backgroundColor).toBe(AppearanceFixture.readColor(theme, DomFixture.present(AppearanceFixture.modes[0]), "notification"));
      AppearanceFixture.expectLook(style.width, theme, "toast-width", "width");
    });
});
