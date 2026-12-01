/* Ordna.exe: starts Ordna's own Python (in the folder "python" beside it) and runs Ordna in it, so Windows shows
   the program as Ordna, with its icon, in the taskbar, Task Manager and its notifications.
   Everything Ordna does is in the engine (engine\reda); this only finds it and hands over the command line. */
#define WIN32_LEAN_AND_MEAN
#ifndef UNICODE
#define UNICODE
#endif
#include <windows.h>
#include <shellapi.h>
#include <wchar.h>

typedef int (*py_main_fn)(int, wchar_t **);

static void fail(const wchar_t *what) {
    MessageBoxW(NULL, what, L"Ordna", MB_OK | MB_ICONERROR | MB_SETFOREGROUND);
}

int WINAPI wWinMain(HINSTANCE inst, HINSTANCE prev, PWSTR line, int show) {
    (void)inst; (void)prev; (void)line; (void)show;
    wchar_t exe[4096], dir[4096], py[4096], dll[4096];
    DWORD n = GetModuleFileNameW(NULL, exe, 4096);
    if (n == 0 || n >= 4096) { fail(L"Ordna could not find where it is."); return 1; }
    wcscpy(dir, exe);
    wchar_t *slash = wcsrchr(dir, L'\\');
    if (slash) *slash = 0;
    _snwprintf(py, 4096, L"%ls\\python", dir);
    _snwprintf(dll, 4096, L"%ls\\python312.dll", py);
    if (GetFileAttributesW(dll) == INVALID_FILE_ATTRIBUTES) {
        fail(L"This copy of Ordna is incomplete: the folder \"python\" is missing beside Ordna.exe.\n\n"
             L"Install Ordna with its installer, or unzip the whole folder and start Ordna.exe inside it.");
        return 1;
    }
    SetDllDirectoryW(py);                         /* python312.dll finds its own libraries beside it */
    HMODULE lib = LoadLibraryExW(dll, NULL, LOAD_WITH_ALTERED_SEARCH_PATH);
    if (!lib) { fail(L"Ordna's Python could not be started. Install Ordna again."); return 1; }
    py_main_fn py_main = (py_main_fn)(void *)GetProcAddress(lib, "Py_Main");
    if (!py_main) { fail(L"Ordna's Python is not complete. Install Ordna again."); return 1; }
    SetEnvironmentVariableW(L"REDA_APP_BUNDLE", dir);
    SetEnvironmentVariableW(L"PYTHONUTF8", L"1");
    SetEnvironmentVariableW(L"PYTHONHOME", NULL);
    SetEnvironmentVariableW(L"PYTHONPATH", NULL);

    int argc = 0;
    wchar_t **argv = CommandLineToArgvW(GetCommandLineW(), &argc);
    wchar_t **args = (wchar_t **)HeapAlloc(GetProcessHeap(), HEAP_ZERO_MEMORY, sizeof(wchar_t *) * (argc + 5));
    int k = 0;
    args[k++] = exe;
    args[k++] = L"-X";
    args[k++] = L"utf8";
    args[k++] = L"-m";
    args[k++] = L"reda.winapp";
    for (int i = 1; i < argc; i++) args[k++] = argv[i];
    return py_main(k, args);
}
