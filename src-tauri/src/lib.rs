mod files;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            files::open_project,
            files::save_project
        ])
        .run(tauri::generate_context!())
        .expect("error while running ScriptureFlow");
}
