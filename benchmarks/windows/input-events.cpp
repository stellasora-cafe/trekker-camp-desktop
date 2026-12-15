// SPDX-License-Identifier: Apache-2.0
// Read only kernel object categories from one isolated endurance client.
#define NOMINMAX
#include <windows.h>
#include <processsnapshot.h>
#include <filesystem>
#include <string>
#include <iostream>
namespace fs = std::filesystem;
int wmain(int argc, wchar_t** argv) {
    if (argc != 3) return 2;
    DWORD pid = std::stoul(argv[1]);
    auto root = fs::canonical(argv[2]);
    if (root.filename().wstring().find(L"endurance-") != 0 || !fs::is_regular_file(root / L"scenario.json")) return 3;
    auto expected = root / "out" / "Phoenix Endurance" / "Phoenix Endurance.exe";
    HANDLE client = OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_VM_READ | PROCESS_DUP_HANDLE, FALSE, pid);
    if (!client) return 4;
    wchar_t path[32768];
    DWORD length = ARRAYSIZE(path);
    if (!QueryFullProcessImageNameW(client, 0, path, &length) || !fs::equivalent(path, expected)) {
        CloseHandle(client);
        return 5;
    }
    PSS_CAPTURE_FLAGS flags = PSS_CAPTURE_HANDLES | PSS_CAPTURE_HANDLE_NAME_INFORMATION | PSS_CAPTURE_HANDLE_TYPE_SPECIFIC_INFORMATION;
    HPSS snap{};
    DWORD e = PssCaptureSnapshot(client, flags, 0, &snap);
    if (e != ERROR_SUCCESS) {
        std::cerr << "Capture failed " << e << "\n";
        CloseHandle(client);
        return 6;
    }
    HPSSWALK cursor{};
    size_t unnamedEvents = 0;
    e = PssWalkMarkerCreate(nullptr, &cursor);
    if (e == ERROR_SUCCESS) {
        PSS_HANDLE_ENTRY entry{};
        while ((e = PssWalkSnapshot(snap, PSS_WALK_HANDLES, cursor, &entry, sizeof(entry))) == ERROR_SUCCESS) {
            if (entry.ObjectType == PSS_OBJECT_TYPE_EVENT && entry.ObjectNameLength == 0) ++unnamedEvents;
        }
        PssWalkMarkerFree(cursor);
    }
    PssFreeSnapshot(GetCurrentProcess(), snap);
    CloseHandle(client);
    if (e != ERROR_NO_MORE_ITEMS) { std::cerr << "Walk failed " << e << "\n"; return 7; }
    std::cout << unnamedEvents << "\n";
}
