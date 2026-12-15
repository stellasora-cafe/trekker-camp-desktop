// SPDX-License-Identifier: Apache-2.0
// Read just X11 CLIPBOARD as UTF8_STRING from this container's private Xvfb.
#include <X11/Xlib.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

int main(void) {
    const char *auth = getenv("XAUTHORITY");
    const char *display = getenv("DISPLAY");
    if (access("/.dockerenv", F_OK) || !auth || strncmp(auth, "/tmp/xvfb-run.", 14) ||
        !display || display[0] != ':' || !display[1] || strspn(display + 1, "0123456789") != strlen(display + 1)) return 1;
    Display *d = XOpenDisplay(NULL);
    if (!d) return 2;
    Atom selection = XInternAtom(d, "CLIPBOARD", False);
    if (XGetSelectionOwner(d, selection) == None) return 0;
    Window w = XCreateSimpleWindow(d, DefaultRootWindow(d), 0, 0, 1, 1, 0, 0, 0);
    Atom text = XInternAtom(d, "UTF8_STRING", False);
    Atom key = XInternAtom(d, "PHOENIX_SELECTION_TEST", False);
    XConvertSelection(d, selection, text, key, w, CurrentTime);
    XEvent event;
    do {
        XNextEvent(d, &event);
    } while (event.type != SelectionNotify || event.xselection.requestor != w);
    if (event.xselection.property != key) return 3;
    Atom type;
    int format;
    unsigned long length, left;
    unsigned char *content;
    if (XGetWindowProperty(d, w, key, 0, 4096, True, text, &type, &format,
                           &length, &left, &content) != Success || type != text || format != 8 || left) return 4;
    fwrite(content, 1, length, stdout);
    XFree(content);
    XCloseDisplay(d);
    return 0;
}
