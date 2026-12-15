// SPDX-License-Identifier: Apache-2.0
// The offline image has GTK's AT-SPI provider but no registry daemon.
// Accept its Socket.Embed on this disposable session bus. No application
// nodes, roles, names or text are served here; those come from the app PID.
#include <gio/gio.h>
#include <unistd.h>

static const char xml[] =
    "<node><interface name='org.a11y.atspi.Socket'>"
    "<method name='Embed'><arg direction='in' type='(so)'/><arg direction='out' type='(so)'/></method>"
    "<method name='Unembed'><arg direction='in' type='(so)'/></method>"
    "</interface></node>";

static void handle(GDBusConnection *bus, const char *sender, const char *path,
                   const char *interface, const char *method, GVariant *arguments,
                   GDBusMethodInvocation *call, gpointer data) {
    (void)sender;
    (void)interface;
    (void)arguments;
    (void)data;
    GVariant *reply = g_str_equal(method, "Embed") ?
        g_variant_new("((so))", g_dbus_connection_get_unique_name(bus), path) : NULL;
    g_dbus_method_invocation_return_value(call, reply);
}

static void ready(GDBusConnection *bus, const char *name, gpointer data) {
    (void)bus;
    (void)name;
    (void)data;
    g_file_set_contents("/tmp/selection-atspi-ready", "1", -1, NULL);
}

int main(void) {
    if (access("/.dockerenv", F_OK) || getuid() == 0 || !g_getenv("AT_SPI_BUS_ADDRESS") ||
        g_strcmp0(g_getenv("DBUS_SESSION_BUS_ADDRESS"), g_getenv("AT_SPI_BUS_ADDRESS"))) return 1;
    GDBusConnection *bus = g_bus_get_sync(G_BUS_TYPE_SESSION, NULL, NULL);
    GDBusNodeInfo *node = g_dbus_node_info_new_for_xml(xml, NULL);
    static const GDBusInterfaceVTable vtable = { .method_call = handle };
    if (!bus || !node || !g_dbus_connection_register_object(bus, "/org/a11y/atspi/accessible/root",
            node->interfaces[0], &vtable, NULL, NULL, NULL)) return 2;
    g_bus_own_name_on_connection(bus, "org.a11y.atspi.Registry", G_BUS_NAME_OWNER_FLAGS_DO_NOT_QUEUE,
                                ready, NULL, NULL, NULL);
    g_main_loop_run(g_main_loop_new(NULL, FALSE));
    return 0;
}
