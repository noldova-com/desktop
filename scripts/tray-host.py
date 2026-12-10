# @license
# Copyright (c) Noldova.
#
# This source code is licensed under the license found in the
# LICENSE file in the root directory of this source tree.

import sys

import gi

gi.require_version("Gio", "2.0")
from gi.repository import Gio, GLib

WATCHER = "org.kde.StatusNotifierWatcher"
WATCHER_PATH = "/StatusNotifierWatcher"
NOTIFICATIONS = "org.freedesktop.Notifications"
NOTIFICATIONS_PATH = "/org/freedesktop/Notifications"
NODE = Gio.DBusNodeInfo.new_for_xml("""<node>
<interface name="org.kde.StatusNotifierWatcher">
<method name="RegisterStatusNotifierItem"><arg name="service" type="s" direction="in"/></method>
<method name="RegisterStatusNotifierHost"><arg name="service" type="s" direction="in"/></method>
<property name="RegisteredStatusNotifierItems" type="as" access="read"/>
<property name="IsStatusNotifierHostRegistered" type="b" access="read"/>
<property name="ProtocolVersion" type="i" access="read"/>
<signal name="StatusNotifierItemRegistered"><arg type="s"/></signal>
<signal name="StatusNotifierItemUnregistered"><arg type="s"/></signal>
<signal name="StatusNotifierHostRegistered"/>
<signal name="StatusNotifierHostUnregistered"/>
</interface>
<interface name="org.freedesktop.Notifications">
<method name="Notify">
<arg name="app_name" type="s" direction="in"/><arg name="replaces_id" type="u" direction="in"/><arg name="app_icon" type="s" direction="in"/>
<arg name="summary" type="s" direction="in"/><arg name="body" type="s" direction="in"/><arg name="actions" type="as" direction="in"/>
<arg name="hints" type="a{sv}" direction="in"/><arg name="expire_timeout" type="i" direction="in"/><arg name="id" type="u" direction="out"/>
</method>
<method name="CloseNotification"><arg name="id" type="u" direction="in"/></method>
<method name="GetCapabilities"><arg name="capabilities" type="as" direction="out"/></method>
<method name="GetServerInformation">
<arg name="name" type="s" direction="out"/><arg name="vendor" type="s" direction="out"/>
<arg name="version" type="s" direction="out"/><arg name="spec_version" type="s" direction="out"/>
</method>
<signal name="NotificationClosed"><arg name="id" type="u"/><arg name="reason" type="u"/></signal>
<signal name="ActionInvoked"><arg name="id" type="u"/><arg name="action_key" type="s"/></signal>
</interface>
</node>""")
items = []
shown = [0]
loop = GLib.MainLoop()


def watch(connection, sender, path, interface, method, parameters, invocation):
    service = parameters.unpack()[0]
    if method == "RegisterStatusNotifierItem":
        item = sender + service if service.startswith("/") else service
        if item not in items:
            items.append(item)
            connection.emit_signal(None, WATCHER_PATH, WATCHER, "StatusNotifierItemRegistered", GLib.Variant("(s)", (item,)))
    invocation.return_value(None)


def read(connection, sender, path, interface, name):
    if name == "RegisteredStatusNotifierItems":
        return GLib.Variant("as", items)
    if name == "IsStatusNotifierHostRegistered":
        return GLib.Variant("b", True)
    return GLib.Variant("i", 0)


def notify(connection, sender, path, interface, method, parameters, invocation):
    if method == "Notify":
        replaces = parameters.unpack()[1]
        if replaces == 0:
            shown[0] += 1
        invocation.return_value(GLib.Variant("(u)", (replaces or shown[0],)))
    elif method == "CloseNotification":
        connection.emit_signal(None, NOTIFICATIONS_PATH, NOTIFICATIONS, "NotificationClosed", GLib.Variant("(uu)", (parameters.unpack()[0], 3)))
        invocation.return_value(None)
    elif method == "GetCapabilities":
        invocation.return_value(GLib.Variant("(as)", (["body", "actions"],)))
    else:
        invocation.return_value(GLib.Variant("(ssss)", ("noldova-test-session", "Noldova", "1.0", "1.2")))


def lose(connection, name):
    loop.quit()


bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
register = getattr(bus, "register_object_with_closures2", bus.register_object)
register(WATCHER_PATH, NODE.lookup_interface(WATCHER), watch, read, None)
register(NOTIFICATIONS_PATH, NODE.lookup_interface(NOTIFICATIONS), notify, None, None)
for name in (WATCHER, NOTIFICATIONS):
    Gio.bus_own_name_on_connection(bus, name, Gio.BusNameOwnerFlags.DO_NOT_QUEUE, None, lose)
loop.run()
sys.exit(1)
