// SPDX-License-Identifier: Apache-2.0
// Linked only into the verification copy. All HWND/IMM calls stay on the UI thread.
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <commctrl.h>
#include <imm.h>
#include <msctf.h>
#include <cstdio>
#include <cwchar>
#include <string_view>
#include <chrono>
#include <thread>
#include <winrt/Windows.Data.Text.h>
#include <winrt/Windows.Foundation.Collections.h>

#pragma comment(lib, "comctl32")
#pragma comment(lib, "imm32")
#pragma comment(lib, "ole32")
#pragma comment(lib, "user32")
#pragma comment(lib, "uuid")
#pragma comment(lib, "windowsapp")

namespace {
using Step = std::string_view;

template<class T> struct Local {
    T* p = nullptr;
    ~Local() { if (p) p->Release(); }
};

struct Candidate {
    unsigned count = 0, position = 0;
    WCHAR selected = 0;
    HRESULT status = E_FAIL;
};

// Obtain an actual, non-first candidate for the active composition. Keep
// unselected words out of the trace, as Windows dictionaries can be personalized.
Candidate generate(HIMC input) {
    Candidate choice;
    WCHAR reading[3]{};
    if (ImmGetCompositionStringW(input, GCS_COMPSTR, reading, sizeof(reading)) != 4 ||
        std::wstring_view(reading) != L"ni") return choice;
    try {
        std::thread worker([&] {
            try {
                winrt::init_apartment();
            } catch (...) {
                choice.status = winrt::to_hresult();
                return;
            }
            try {
                winrt::Windows::Data::Text::TextConversionGenerator provider(L"zh-Hans-CN");
                auto query = provider.GetCandidatesAsync(reading, 8);
                if (query.wait_for(std::chrono::seconds(5)) == winrt::Windows::Foundation::AsyncStatus::Completed) {
                    auto candidates = query.GetResults();
                    choice.count = candidates.Size();
                    for (unsigned i = 1; i < choice.count; ++i) {
                        auto text = candidates.GetAt(i);
                        if (text != L"尼") continue;
                        choice.position = i + 1;
                        choice.selected = text.c_str()[0];
                        choice.status = S_OK;
                        break;
                    }
                } else {
                    query.Cancel();
                    choice.status = HRESULT_FROM_WIN32(ERROR_TIMEOUT);
                }
            } catch (...) {
                choice.status = winrt::to_hresult();
            }
            winrt::uninit_apartment();
        });
        worker.join();
    } catch (...) {
        choice.status = E_UNEXPECTED;
    }
    return choice;
}

struct Session {
    Candidate candidate;
    HWND window = nullptr;
    HIMC initial = nullptr;
    HIMC input = nullptr;
    ITfDocumentMgr* previous = nullptr;
    unsigned starts = 0, updates = 0, results = 0, ends = 0, lists = 0;
};

Session session;

// Observe the test window's composition lifecycle, never the text of other windows.
LRESULT CALLBACK observe(HWND hwnd, UINT msg, WPARAM w, LPARAM l, UINT_PTR, DWORD_PTR) {
    if (msg == WM_IME_STARTCOMPOSITION) ++session.starts;
    if (msg == WM_IME_COMPOSITION && (l & GCS_COMPSTR)) ++session.updates;
    if (msg == WM_IME_COMPOSITION && (l & GCS_RESULTSTR)) ++session.results;
    if (msg == WM_IME_ENDCOMPOSITION) ++session.ends;
    if (msg == WM_IME_NOTIFY && w == IMN_OPENCANDIDATE) ++session.lists;
    return DefSubclassProc(hwnd, msg, w, l);
}

bool ownWindow(HWND hwnd) {
    DWORD pid = 0;
    WCHAR name[80]{};
    return hwnd && GetForegroundWindow() != hwnd && GetFocus() == hwnd &&
        GetWindowThreadProcessId(hwnd, &pid) == GetCurrentThreadId() && pid == GetCurrentProcessId() &&
        GetClassNameW(hwnd, name, 80) && wcscmp(name, L"NshWindow") == 0 &&
        GetWindowTextW(hwnd, name, 80) && wcscmp(name, L"旅人营地 Phoenix") == 0;
}

bool associated(HWND hwnd, HIMC expected) {
    HIMC current = ImmGetContext(hwnd);
    if (current) ImmReleaseContext(hwnd, current);
    return current == expected;
}

bool openPrivate(HWND hwnd) {
    if (session.window) return false;
    session = {};
    session.input = ImmCreateContext();
    if (!session.input) return false;
    session.window = hwnd;
    session.initial = ImmAssociateContext(hwnd, session.input);
    if (!associated(hwnd, session.input)) {
        ImmDestroyContext(session.input);
        session = {};
        return false;
    }
    if (!SetWindowSubclass(hwnd, observe, 1, 0)) {
        ImmAssociateContext(hwnd, session.initial);
        ImmDestroyContext(session.input);
        session = {};
        return false;
    }
    // Never change the thread's default context or switch the active keyboard profile.
    ImmSetOpenStatus(session.input, TRUE);
    DWORD mode = 0, sentence = 0;
    if (ImmGetConversionStatus(session.input, &mode, &sentence)) {
        ImmSetConversionStatus(session.input, mode | IME_CMODE_NATIVE, sentence);
    }
    return true;
}

HWND documentWindow(ITfDocumentMgr* doc) {
    Local<ITfContext> context;
    Local<ITfContextView> view;
    HWND hwnd = nullptr;
    if (doc && SUCCEEDED(doc->GetTop(&context.p)) && context.p &&
        SUCCEEDED(context.p->GetActiveView(&view.p)) && view.p) view.p->GetWnd(&hwnd);
    return hwnd;
}

// Only the existing thread manager may handle keys, and only after TestKeyDown agrees.
int offer(ITfKeystrokeMgr* manager, WPARAM code) {
    LPARAM flags = 1 | (MapVirtualKeyW(static_cast<UINT>(code), MAPVK_VK_TO_VSC) << 16);
    BOOL eat = FALSE;
    if (manager->TestKeyDown(code, flags, &eat) != S_OK || !eat) return 0;
    if (manager->KeyDown(code, flags, &eat) != S_OK || !eat) return -1;
    flags |= 0xc0000000;
    if (manager->TestKeyUp(code, flags, &eat) == S_OK && eat) manager->KeyUp(code, flags, &eat);
    return 1;
}

void services(Step step, char* out, unsigned len) {
    HMODULE mod = GetModuleHandleW(L"msctf.dll");
    using Manager = HRESULT(WINAPI*)(ITfThreadMgr**);
    auto get = mod ? reinterpret_cast<Manager>(GetProcAddress(mod, "TF_GetThreadMgr")) : nullptr;
    Local<ITfThreadMgr> manager;
    if (!get || FAILED(get(&manager.p)) || !manager.p) {
        std::snprintf(out, len, "manager=0");
        return;
    }
    auto hwnd = session.window;
    if (step == "restore" && session.previous) {
        auto status = manager.p->SetFocus(session.previous);
        session.previous->Release();
        session.previous = nullptr;
        std::snprintf(out, len, "restored=%d", SUCCEEDED(status));
        return;
    }
    int matches = 0;
    int focused = -1;
    if (step == "first" || step == "second") {
        Local<IEnumTfDocumentMgrs> docs;
        manager.p->EnumDocumentMgrs(&docs.p);
        ULONG n = 0;
        while (docs.p) {
            Local<ITfDocumentMgr> doc;
            if (docs.p->Next(1, &doc.p, &n) != S_OK || !n || !doc.p) break;
            if (documentWindow(doc.p) != hwnd) continue;
            ++matches;
            if (matches == (step == "first" ? 1 : 2) && !session.previous &&
                SUCCEEDED(manager.p->GetFocus(&session.previous)) && session.previous) {
                focused = manager.p->SetFocus(doc.p) == S_OK;
            }
        }
    }
    Local<ITfDocumentMgr> doc;
    manager.p->GetFocus(&doc.p);
    const bool own = documentWindow(doc.p) == hwnd && ownWindow(hwnd);
    Local<ITfKeystrokeMgr> keys;
    GUID tip{};
    int handled = -2;
    if (SUCCEEDED(manager.p->QueryInterface(IID_PPV_ARGS(&keys.p))) && keys.p) {
        keys.p->GetForeground(&tip);
        if (own && (step == "n" || step == "i" || step == "space")) {
            handled = offer(keys.p, step == "n" ? 'N' : step == "i" ? 'I' : VK_SPACE);
        }
    }
    Local<ITfUIElementMgr> ui;
    UINT choices = 0;
    if (own && SUCCEEDED(manager.p->QueryInterface(IID_PPV_ARGS(&ui.p))) && ui.p) {
        Local<IEnumTfUIElements> elements;
        ui.p->EnumUIElements(&elements.p);
        ULONG n = 0;
        while (elements.p) {
            Local<ITfUIElement> item;
            if (elements.p->Next(1, &item.p, &n) != S_OK || !n || !item.p) break;
            Local<ITfCandidateListUIElement> list;
            if (SUCCEEDED(item.p->QueryInterface(IID_PPV_ARGS(&list.p))) && list.p) {
                Local<ITfDocumentMgr> owner;
                list.p->GetDocumentMgr(&owner.p);
                if (documentWindow(owner.p) == hwnd) list.p->GetCount(&choices);
            }
        }
    }
    std::snprintf(out, len, "tip=%08lx matchingDocuments=%d focused=%d ownDocument=%d handled=%d tsfCandidates=%u",
        tip.Data1, matches, focused, own, handled, choices);
}

bool releasePrivate() {
    if (!session.window) return false;
    char unused[40];
    if (session.previous) services("restore", unused, sizeof(unused));
    auto hwnd = session.window;
    RemoveWindowSubclass(hwnd, observe, 1);
    auto previous = ImmAssociateContext(hwnd, session.initial);
    bool restored = associated(hwnd, session.initial);
    bool destroyed = previous == session.input && ImmDestroyContext(session.input);
    session = {};
    return restored && destroyed;
}
} // namespace

extern "C" int phoenix_ime_step(const char* name, unsigned size, char* out, unsigned len) {
    Step step(name, size);
    HWND hwnd = GetFocus();
    if (!ownWindow(hwnd)) return -1;
    if (step == "open" && !openPrivate(hwnd)) return -2;
    auto input = session.input;
    if (hwnd != session.window || !input || !associated(hwnd, input)) return -3;
    if (step == "release") return releasePrivate() ? std::snprintf(out, len, "contextRestored=1") : -4;

    char detail[256]{};
    if (step == "open") {
        std::snprintf(detail, sizeof(detail), "private=1 background=1 language=%04x open=%d",
            static_cast<unsigned>(reinterpret_cast<UINT_PTR>(GetKeyboardLayout(0)) & 65535), !!ImmGetOpenStatus(input));
    } else if (step == "pinyin" || step == "cjk") {
        WCHAR pinyin[] = L"ni";
        WCHAR cjk[] = L"你あ별";
        auto text = step == "pinyin" ? pinyin : cjk;
        auto bytes = static_cast<DWORD>(wcslen(text) * sizeof(WCHAR));
        BOOL set = ImmSetCompositionStringW(input, SCS_SETSTR, text, bytes, nullptr, 0);
        std::snprintf(detail, sizeof(detail), "set=%d", !!set);
    } else if (step == "generate") {
        session.candidate = generate(input);
        const auto& candidate = session.candidate;
        std::snprintf(detail, sizeof(detail), "winrtCount=%u position=%u status=%08lx",
            candidate.count, candidate.position, static_cast<unsigned long>(candidate.status));
    } else if (step == "choose") {
        WCHAR reading[3]{};
        if (!session.candidate.selected ||
            ImmGetCompositionStringW(input, GCS_COMPSTR, reading, sizeof(reading)) != 4 ||
            std::wstring_view(reading) != L"ni") return -5;
        auto& selected = session.candidate.selected;
        BOOL set = ImmSetCompositionStringW(input, SCS_SETSTR, &selected, sizeof(selected), nullptr, 0);
        std::snprintf(detail, sizeof(detail), "winrtApplied=%d scalar=%04x", !!set, unsigned(selected));
    } else if (step == "convert") {
        auto bytes = ImmGetConversionListW(GetKeyboardLayout(0), input, L"ni", nullptr, 0, GCL_CONVERSION);
        auto accepted = ImmNotifyIME(input, NI_COMPOSITIONSTR, CPS_CONVERT, 0);
        std::snprintf(detail, sizeof(detail), "convert=%d conversionBytes=%lu", !!accepted, bytes);
    } else if (step == "select") {
        auto bytes = ImmGetCandidateListW(input, 0, nullptr, 0);
        DWORD count = 0;
        if (bytes >= sizeof(CANDIDATELIST) && bytes <= 1024 * 1024) {
            auto list = static_cast<CANDIDATELIST*>(HeapAlloc(GetProcessHeap(), HEAP_ZERO_MEMORY, bytes));
            if (list) {
                if (ImmGetCandidateListW(input, 0, list, bytes)) count = list->dwCount;
                HeapFree(GetProcessHeap(), 0, list);
            }
        }
        bool selected = count && ImmNotifyIME(input, NI_SELECTCANDIDATESTR, 0, 0);
        ImmNotifyIME(input, NI_COMPOSITIONSTR, selected ? CPS_COMPLETE : CPS_CANCEL, 0);
        std::snprintf(detail, sizeof(detail), "candidates=%lu selected=%d", count, selected);
    } else if (step == "commit") {
        BOOL ok = ImmNotifyIME(input, NI_COMPOSITIONSTR, CPS_COMPLETE, 0);
        std::snprintf(detail, sizeof(detail), "complete=%d", !!ok);
    } else if (step != "observe") {
        services(step, detail, sizeof(detail));
    }

    auto bytes = ImmGetCompositionStringW(input, GCS_COMPSTR, nullptr, 0);
    return std::snprintf(out, len, "%s preeditBytes=%ld starts=%u updates=%u results=%u ends=%u lists=%u",
        detail, bytes, session.starts, session.updates, session.results, session.ends, session.lists);
}
