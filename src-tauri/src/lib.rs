mod storage_battery;
mod system_monitor;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() -> Result<(), tauri::Error> {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            system_monitor::get_native_system_snapshot,
            system_monitor::terminate_native_process,
            storage_battery::get_storage_battery_snapshot
        ])
        .run(tauri::generate_context!())
}
