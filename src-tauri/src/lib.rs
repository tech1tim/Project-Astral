mod system_monitor;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            system_monitor::get_native_system_snapshot,
            system_monitor::terminate_native_process
        ])
        .run(tauri::generate_context!())
        .expect("error while running Project Astral");
}
