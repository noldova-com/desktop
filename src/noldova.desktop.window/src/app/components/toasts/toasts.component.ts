/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, DestroyRef, ElementRef, ErrorHandler, type Signal, afterRenderEffect, inject } from "@angular/core";

import "@noldova/context.core";
import { ButtonComponent, ButtonVariant, IconButtonComponent, type IOverlayLayerHold, ProgressComponent, TooltipDirective } from "@noldova/ui.components.angular";
import { type CommandRun, type Notification, NotificationPost, type NotificationSeverity } from "@noldova/desktop.protocol";

import { WholePressDirective } from "../../directives/whole-press.directive.js";
import { ModuleStatusService } from "../../services/module-status.service.js";
import { NotificationService } from "../../services/notification.service.js";
import { OverlayLayerService } from "../../services/overlay-layer.service.js";
import { TimeFormatService } from "../../services/time-format.service.js";
import { ToastService } from "../../services/toast.service.js";
import { Resources } from "../../../resources.js";

@Component({
  selector: "nol-toasts",
  imports: [ButtonComponent, IconButtonComponent, ProgressComponent, TooltipDirective, WholePressDirective],
  templateUrl: "./toasts.component.html",
  styleUrl: "./toasts.component.css"
})
export class ToastsComponent {
  private readonly notifications: NotificationService = inject(NotificationService);
  private readonly service: ToastService = inject(ToastService);
  private readonly errors: ErrorHandler = inject(ErrorHandler);
  private readonly statuses: ModuleStatusService = inject(ModuleStatusService);
  private readonly times: TimeFormatService = inject(TimeFormatService);
  private readonly layer: OverlayLayerService = inject(OverlayLayerService);
  private readonly host: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly sizes: ResizeObserver = new ResizeObserver(() => this.follow());
  private home: Element | null = null;
  private hold: IOverlayLayerHold | null = null;

  protected readonly resources: typeof Resources = Resources;
  protected readonly secondary: ButtonVariant = ButtonVariant.Secondary;
  protected readonly toasts: Signal<readonly Notification[]> = this.service.toasts;

  public constructor() {
    this.sizes.observe(this.host);
    inject(DestroyRef).onDestroy(() => {
      this.sizes.disconnect();
      this.leave();
    });
    afterRenderEffect({
      mixedReadWrite: () => {
        const isCovered = this.layer.areas().length > 0;
        if (isCovered && this.toasts().length > 0)
          this.enter();
        else
          this.leave();
      }
    });
  }

  protected glyph(severity: NotificationSeverity): string {
    return Resources.severityGlyphs[severity];
  }

  protected severityName(severity: NotificationSeverity): string {
    return Resources.severityNames[severity];
  }

  protected moduleName(notification: Notification): string {
    return this.statuses.nameOf(notification.post.kind.owner);
  }

  protected timeOf(notification: Notification): string {
    return this.times.time(notification.postedAt);
  }

  protected progressOf(notification: Notification): number | null {
    return Object.isNumber(notification.post.progress) ? notification.post.progress : null;
  }

  protected isIndeterminate(notification: Notification): boolean {
    return notification.post.progress === NotificationPost.indeterminate;
  }

  protected isAvailable(command: CommandRun): boolean {
    return this.notifications.isAvailable(command);
  }

  protected meaningOf(command: CommandRun): string {
    return JSON.stringify(command.toJson());
  }

  protected postOf(notification: Notification): string {
    return String(notification.sequence);
  }

  protected run(notification: Notification, command: CommandRun): void {
    this.notifications.runAsync(command).catch((error: unknown) => this.errors.handleError(error));
    this.service.close(notification.id);
  }

  private enter(): void {
    if (!Object.isNull(this.hold))
      return;
    const hold = this.layer.show(this.host.getBoundingClientRect(), false);
    if (Object.isNull(hold))
      return;
    this.hold = hold;
    this.home = this.host.parentElement;
    this.host.style.position = Resources.absolutePosition;
    hold.root.append(this.host);
  }

  private leave(): void {
    const hold = this.hold;
    if (Object.isNull(hold))
      return;
    this.hold = null;
    this.host.style.removeProperty(Resources.positionProperty);
    this.home?.append(this.host);
    hold.close();
  }

  private follow(): void {
    const { hold } = this;
    if (Object.isNull(hold)) {
      if (this.layer.areas().length > 0 && this.toasts().length > 0)
        this.enter();
      return;
    }
    const box = this.host.getBoundingClientRect();
    const window = hold.root.getBoundingClientRect();
    hold.move(new DOMRectReadOnly(box.left - window.left, box.top - window.top, box.width, box.height));
  }

  protected close(notification: Notification): void {
    this.service.close(notification.id);
  }

  protected pause(notification: Notification): void {
    this.service.pause(notification.id);
  }

  protected resume(notification: Notification, toast: HTMLElement): void {
    if (!toast.matches(Resources.hoverSelector) && !toast.contains(toast.ownerDocument.activeElement))
      this.service.resume(notification.id);
  }
}
