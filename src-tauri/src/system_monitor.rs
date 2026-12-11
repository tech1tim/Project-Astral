use serde::Serialize;
use std::{thread, time::Duration};
use sysinfo::{Components, Disks, Pid, ProcessesToUpdate, System};

#[derive(Serialize)]
pub struct NativeProcess {
    pid: u32,
    name: String,
    cpu_percent: f32,
    memory_bytes: u64,
    status: String,
}

#[derive(Serialize)]
pub struct NativeDisk {
    name: String,
    mount_point: String,
    file_system: String,
    total_bytes: u64,
    available_bytes: u64,
}

#[derive(Serialize)]
pub struct NativeTemperature {
    label: String,
    celsius: Option<f32>,
}

#[derive(Serialize)]
pub struct NativeSystemSnapshot {
    platform: String,
    os_name: Option<String>,
    os_version: Option<String>,
    kernel_version: Option<String>,
    host_name: Option<String>,
    uptime_seconds: u64,
    cpu_usage_percent: f32,
    logical_processors: usize,
    total_memory_bytes: u64,
    used_memory_bytes: u64,
    total_swap_bytes: u64,
    used_swap_bytes: u64,
    processes: Vec<NativeProcess>,
    disks: Vec<NativeDisk>,
    temperatures: Vec<NativeTemperature>,
    captured_at_unix_ms: u128,
}

#[tauri::command]
pub fn get_native_system_snapshot() -> NativeSystemSnapshot {
    let mut system = System::new_all();
    system.refresh_all();
    thread::sleep(Duration::from_millis(180));
    system.refresh_cpu_usage();
    system.refresh_processes(ProcessesToUpdate::All, true);

    let mut processes: Vec<NativeProcess> = system
        .processes()
        .iter()
        .map(|(pid, process)| NativeProcess {
            pid: pid.as_u32(),
            name: process.name().to_string_lossy().into_owned(),
            cpu_percent: process.cpu_usage(),
            memory_bytes: process.memory(),
            status: format!("{:?}", process.status()),
        })
        .collect();
    processes.sort_by(|a, b| {
        b.cpu_percent
            .partial_cmp(&a.cpu_percent)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| b.memory_bytes.cmp(&a.memory_bytes))
    });
    processes.truncate(40);

    let disks = Disks::new_with_refreshed_list()
        .iter()
        .map(|disk| NativeDisk {
            name: disk.name().to_string_lossy().into_owned(),
            mount_point: disk.mount_point().to_string_lossy().into_owned(),
            file_system: disk.file_system().to_string_lossy().into_owned(),
            total_bytes: disk.total_space(),
            available_bytes: disk.available_space(),
        })
        .collect();

    let temperatures = Components::new_with_refreshed_list()
        .iter()
        .map(|component| NativeTemperature {
            label: component.label().to_owned(),
            celsius: component.temperature(),
        })
        .collect();

    NativeSystemSnapshot {
        platform: std::env::consts::OS.to_owned(),
        os_name: System::name(),
        os_version: System::os_version(),
        kernel_version: System::kernel_version(),
        host_name: System::host_name(),
        uptime_seconds: System::uptime(),
        cpu_usage_percent: system.global_cpu_usage(),
        logical_processors: system.cpus().len(),
        total_memory_bytes: system.total_memory(),
        used_memory_bytes: system.used_memory(),
        total_swap_bytes: system.total_swap(),
        used_swap_bytes: system.used_swap(),
        processes,
        disks,
        temperatures,
        captured_at_unix_ms: std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis(),
    }
}

#[tauri::command]
pub fn terminate_native_process(pid: u32) -> Result<bool, String> {
    if pid == 0 || pid == std::process::id() {
        return Err("Refusing to terminate an invalid PID or Project Astral itself.".to_owned());
    }
    let target = Pid::from_u32(pid);
    let mut system = System::new();
    system.refresh_processes(ProcessesToUpdate::Some(&[target]), true);
    let process = system
        .process(target)
        .ok_or_else(|| format!("Process {pid} no longer exists."))?;
    Ok(process.kill())
}
