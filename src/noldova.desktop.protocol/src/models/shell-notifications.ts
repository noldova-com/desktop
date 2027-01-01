/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../resources.js";
import { QualifiedName } from "./qualified-name.js";

export class ShellNotifications {
  public static readonly saveFailed: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.saveFailedMember);
  public static readonly saveUnfinished: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.saveUnfinishedMember);
  public static readonly updateReady: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.updateReadyMember);
  public static readonly support: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.supportMember);
  public static readonly databaseDamaged: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.databaseDamagedMember);
  public static readonly databaseNotRestored: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.databaseNotRestoredMember);
  public static readonly permissionNotSaved: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.permissionNotSavedMember);
  public static readonly settingNotSaved: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.settingNotSavedMember);
  public static readonly otherTerminals: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.otherTerminalsMember);
  public static readonly olderTerminals: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.olderTerminalsMember);
  public static readonly terminalsUnavailable: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.terminalsUnavailableMember);
  public static readonly all: readonly QualifiedName[] = [ShellNotifications.saveFailed, ShellNotifications.saveUnfinished, ShellNotifications.updateReady, ShellNotifications.support,
    ShellNotifications.databaseDamaged, ShellNotifications.databaseNotRestored, ShellNotifications.permissionNotSaved, ShellNotifications.settingNotSaved, ShellNotifications.otherTerminals,
    ShellNotifications.olderTerminals, ShellNotifications.terminalsUnavailable];
}
