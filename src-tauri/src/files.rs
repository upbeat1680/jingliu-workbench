use std::{
    fs::{self, File},
    io::{Read, Write},
    path::{Path, PathBuf},
};

const LIMIT: usize = 1024 * 1024;
type Result<T> = std::result::Result<T, &'static str>;

// No path parameter crosses IPC. Keep the native dialog and file operation together.
#[cfg(windows)]
fn choose(window: &tauri::Window, save: bool) -> Result<Option<PathBuf>> {
    native_dialog(
        window.hwnd().map_err(|_| "dialog")?.0,
        save,
        if save { "ScriptureFlow.sflow" } else { "" },
    )
}

#[cfg(windows)]
fn native_dialog(
    owner: windows_sys::Win32::Foundation::HWND,
    save: bool,
    suggested: &str,
) -> Result<Option<PathBuf>> {
    use std::{ffi::OsString, os::windows::ffi::OsStringExt};
    use windows_sys::Win32::UI::Controls::Dialogs::*;

    let mut name = vec![0u16; 32768];
    for (slot, unit) in name.iter_mut().take(32767).zip(suggested.encode_utf16()) {
        *slot = unit;
    }
    let filter: Vec<_> = "ScriptureFlow (*.sflow;*.json)\0*.sflow;*.json\0\0"
        .encode_utf16()
        .collect();
    let extension: Vec<_> = "sflow\0".encode_utf16().collect();
    let mut dialog = OPENFILENAMEW {
        lStructSize: size_of::<OPENFILENAMEW>() as u32,
        hwndOwner: owner,
        lpstrFilter: filter.as_ptr(),
        lpstrDefExt: extension.as_ptr(),
        lpstrFile: name.as_mut_ptr(),
        nMaxFile: name.len() as u32,
        Flags: OFN_EXPLORER
            | OFN_NOCHANGEDIR
            | OFN_PATHMUSTEXIST
            | OFN_NONETWORKBUTTON
            | OFN_DONTADDTORECENT
            | OFN_NODEREFERENCELINKS
            | if save {
                OFN_OVERWRITEPROMPT | OFN_NOTESTFILECREATE
            } else {
                OFN_FILEMUSTEXIST
            },
        ..Default::default()
    };
    // SAFETY: owner is the invoking window or null. Buffers live across the synchronous
    // dialog call, with lengths in UTF-16 units and a double-NUL filter.
    unsafe {
        let ok = if save {
            GetSaveFileNameW(&mut dialog)
        } else {
            GetOpenFileNameW(&mut dialog)
        };
        if ok == 0 {
            return if CommDlgExtendedError() == 0 {
                Ok(None)
            } else {
                Err("dialog")
            };
        }
    }
    let end = name.iter().position(|&c| c == 0).ok_or("dialog")?;
    let path = PathBuf::from(OsString::from_wide(&name[..end]));
    validate_path(&path)?;
    Ok(Some(path))
}

#[cfg(not(windows))]
fn choose(_: &tauri::Window, _: bool) -> Result<Option<PathBuf>> {
    Err("unsupported")
}

#[cfg(windows)]
fn validate_path(path: &Path) -> Result<()> {
    // The existing windows-sys features cover dialogs, not storage APIs.
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetDriveTypeW(root: *const u16) -> u32;
    }

    validate_project_name(path)?;
    validate_drive(path, |root| {
        // SAFETY: root is a live, NUL-terminated UTF-16 drive root (X:\).
        unsafe { GetDriveTypeW(root.as_ptr()) }
    })?;
    // Never query file metadata on a rejected drive.
    if path.symlink_metadata().is_ok_and(|m| !m.is_file()) {
        return Err("path");
    }
    Ok(())
}

fn validate_drive(path: &Path, drive_type: impl FnOnce(&[u16; 4]) -> u32) -> Result<()> {
    const DRIVE_REMOVABLE: u32 = 2;
    const DRIVE_FIXED: u32 = 3;

    // Accept only absolute drive-letter paths, never UNC or device namespaces.
    let [letter, b':', b'\\' | b'/', ..] = path.as_os_str().as_encoded_bytes() else {
        return Err("path");
    };
    if !letter.is_ascii_alphabetic() {
        return Err("path");
    }
    let drive = u16::from(letter.to_ascii_uppercase());
    let root = [drive, b':' as u16, b'\\' as u16, 0];
    match drive_type(&root) {
        DRIVE_FIXED | DRIVE_REMOVABLE => Ok(()),
        _ => Err("path"),
    }
}

fn validate_project_name(path: &Path) -> Result<()> {
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or_default();
    if !(ext.eq_ignore_ascii_case("sflow") || ext.eq_ignore_ascii_case("json"))
        || path.to_string_lossy().starts_with(r"\\")
        || path
            .file_name()
            .is_some_and(|n| n.to_string_lossy().contains(':'))
    {
        return Err("path");
    }
    Ok(())
}

fn read(path: &Path) -> Result<String> {
    let mut bytes = Vec::new();
    File::open(path)
        .and_then(|file| file.take((LIMIT + 1) as u64).read_to_end(&mut bytes))
        .map_err(|_| "read")?;
    if bytes.len() > LIMIT {
        return Err("size");
    }
    String::from_utf8(bytes).map_err(|_| "encoding")
}

fn write(path: &Path, data: &str) -> Result<()> {
    if data.len() > LIMIT {
        return Err("size");
    }
    // A failed write must leave an existing project intact.
    let temp = path.with_file_name(format!(
        ".scriptureflow-{}-{}.tmp",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_err(|_| "write")?
            .as_nanos()
    ));
    let mut file = File::create_new(&temp).map_err(|_| "write")?;
    let written = file
        .write_all(data.as_bytes())
        .and_then(|_| file.sync_all());
    drop(file);
    if written.and_then(|_| fs::rename(&temp, path)).is_err() {
        let _ = fs::remove_file(temp);
        return Err("write");
    }
    Ok(())
}

#[tauri::command]
pub async fn open_project(window: tauri::Window) -> Result<Option<String>> {
    choose(&window, false)?.as_deref().map(read).transpose()
}

#[tauri::command]
pub async fn save_project(window: tauri::Window, data: String) -> Result<bool> {
    if data.len() > LIMIT {
        return Err("size");
    }
    let value: serde_json::Value = serde_json::from_str(&data).map_err(|_| "format")?;
    if value["schemaVersion"] != 1 || !value["analyses"].is_array() || !value["sources"].is_array()
    {
        return Err("format");
    }
    let Some(path) = choose(&window, true)? else {
        return Ok(false);
    };
    write(&path, &data)?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(windows)]
    #[test]
    #[ignore = "opens two native dialogs on an interactive Windows desktop"]
    fn dialog_round_trip() {
        use std::{
            ptr::{null, null_mut},
            thread,
            time::Duration,
        };
        use windows_sys::Win32::UI::WindowsAndMessaging::*;
        let dir = std::env::current_dir()
            .unwrap()
            .join("target")
            .join(format!("dialog-{}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        let file = dir.join("经流.sflow");
        let data = r#"{"schemaVersion":1,"title":"经流 אֲ"}"#;
        for save in [true, false] {
            let done = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
            let finished = done.clone();
            let driver = thread::spawn(move || {
                let class: Vec<_> = "#32770".encode_utf16().chain([0]).collect();
                for tick in 0..60 {
                    thread::sleep(Duration::from_millis(150));
                    let mut dialog = null_mut();
                    // SAFETY: restrict interaction to this test process's dialog.
                    // The UTF-16 strings outlive the synchronous calls.
                    unsafe {
                        loop {
                            dialog = FindWindowExW(null_mut(), dialog, class.as_ptr(), null());
                            if dialog.is_null() {
                                break;
                            }
                            let mut pid = 0;
                            GetWindowThreadProcessId(dialog, &mut pid);
                            if pid != std::process::id() {
                                continue;
                            }
                            if tick > 50 {
                                PostMessageW(dialog, WM_CLOSE, 0, 0);
                                continue;
                            }
                            if tick >= 4 {
                                PostMessageW(dialog, WM_COMMAND, 1, 0);
                            }
                        }
                    }
                    if finished.load(std::sync::atomic::Ordering::Relaxed) {
                        return;
                    }
                }
            });
            let selected = native_dialog(null_mut(), save, file.to_str().unwrap());
            done.store(true, std::sync::atomic::Ordering::Relaxed);
            driver.join().unwrap();
            let selected = selected.unwrap().expect("dialog was cancelled");
            assert_eq!(selected, file);
            if save {
                write(&selected, data).unwrap();
            } else {
                assert_eq!(read(&selected).unwrap(), data);
            }
        }
        fs::remove_file(file).unwrap();
        fs::remove_dir(dir).unwrap();
    }

    #[test]
    fn local_project_only() {
        assert!(validate_project_name(Path::new("sample.SFLOW")).is_ok());
        for path in [r"\\server\test.json", "x.exe", "x.json:stream.json"] {
            assert!(validate_project_name(Path::new(path)).is_err());
        }
    }

    #[test]
    fn accepts_fixed_drive_and_queries_only_its_root() {
        let result = validate_drive(Path::new(r"c:\研究\经流.sflow"), |root| {
            assert_eq!(root, &[67, 58, 92, 0]); // C:\ plus NUL
            3
        });
        assert_eq!(result, Ok(()));
    }

    #[test]
    fn accepts_removable_drive() {
        assert_eq!(validate_drive(Path::new("E:/study.json"), |_| 2), Ok(()));
    }

    #[test]
    fn rejects_mapped_network_drive() {
        assert_eq!(
            validate_drive(Path::new(r"Z:\study.json"), |_| 4),
            Err("path")
        );
    }

    #[test]
    fn rejects_unc_and_ambiguous_roots_without_a_drive_query() {
        for path in [
            r"\\server\share\test.json",
            "//server/share/test.json",
            r"\\?\UNC\server\share\test.json",
            r"\\.\C:\test.json",
            r"C:test.json",
            r"1:\test.json",
            "test.json",
        ] {
            assert_eq!(
                validate_drive(Path::new(path), |_| panic!("unexpected drive query")),
                Err("path")
            );
        }
    }

    #[test]
    fn rejects_unknown_missing_and_unsupported_drive_types() {
        for kind in [0, 1, 5, 6, u32::MAX] {
            assert_eq!(
                validate_drive(Path::new(r"X:\study.sflow"), |_| kind),
                Err("path")
            );
        }
    }

    #[test]
    fn bounded_utf8_and_replace() {
        let dir = std::env::temp_dir().join(format!("scriptureflow-test-{}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        let path = dir.join("test.json");
        fs::write(&path, [0xff]).unwrap();
        assert_eq!(read(&path), Err("encoding"));
        let exact = "汉".repeat(LIMIT / 3) + &"x".repeat(LIMIT % 3);
        write(&path, &exact).unwrap();
        assert_eq!(read(&path).unwrap(), exact);
        assert_eq!(write(&path, &(exact.clone() + "x")), Err("size"));
        assert_eq!(read(&path).unwrap(), exact);
        fs::write(&path, "x".repeat(LIMIT + 1)).unwrap();
        assert_eq!(read(&path), Err("size"));
        write(&path, "经流 אֲ").unwrap();
        assert_eq!(read(&path).unwrap(), "经流 אֲ");
        assert_eq!(write(&dir.join("missing/test.json"), "{}"), Err("write"));
        fs::remove_file(path).unwrap();
        fs::remove_dir(dir).unwrap();
    }
}
