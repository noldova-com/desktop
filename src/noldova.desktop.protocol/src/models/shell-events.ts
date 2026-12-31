/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../resources.js";
import { QualifiedName } from "./qualified-name.js";

export class ShellEvents {
  public static readonly notifications: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.notificationsMember);
  public static readonly settingsChanged: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.settingsChangedMember);
  public static readonly work: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.workMember);
  public static readonly awake: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.awakeMember);
  public static readonly launcherEntries: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.launcherEntriesMember);
  public static readonly updating: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.updatingMember);
  public static readonly updateEnded: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.updateEndedMember);
  public static readonly quitting: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.quittingMember);
  public static readonly commandsChanged: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.commandsChangedMember);
  public static readonly modulesChanged: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.modulesChangedMember);
  public static readonly programsChanged: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.programsChangedMember);
  public static readonly recentCommandsChanged: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.recentCommandsChangedMember);
  public static readonly webViewCommand: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.webViewCommandMember);
  public static readonly secretCommand: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.secretCommandMember);
  public static readonly trashCommand: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.trashCommandMember);
  public static readonly agentControlChanged: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.agentControlChangedMember);
  public static readonly webViewBlockedPorts: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.webViewBlockedPortsMember);
  public static readonly microphoneReceiverLost: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.microphoneReceiverLostMember);
}
