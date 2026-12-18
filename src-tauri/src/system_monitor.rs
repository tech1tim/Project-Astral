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

fn is_protected_pid(pid: u32, current_pid: u32) -> bool {
    pid == 0 || pid == current_pid
}

fn rank_processes(mut processes: Vec<NativeProcess>) -> Vec<NativeProcess> {
    processes.sort_by(|a, b| {
        b.cpu_percent
            .total_cmp(&a.cpu_percent)
            .then_with(|| b.memory_bytes.cmp(&a.memory_bytes))
    });
    processes.truncate(40);
    processes
}

#[tauri::command]
pub fn get_native_system_snapshot() -> Result<NativeSystemSnapshot, String> {
    let mut system = System::new_all()
        .map_err(|error| format!("Could not initialize system telemetry: {error}"))?;
    system.refresh_all();
    thread::sleep(Duration::from_millis(180));
    system.refresh_cpu_usage();
    system.refresh_processes(ProcessesToUpdate::All, true);

    let processes = rank_processes(
        system
            .processes()
            .iter()
            .map(|(pid, process)| NativeProcess {
                pid: pid.as_u32(),
                name: process.name().to_string_lossy().into_owned(),
                cpu_percent: process.cpu_usage(),
                memory_bytes: process.memory(),
                status: format!("{:?}", process.status()),
            })
            .collect(),
    );

    let disks = Disks::new_with_refreshed_list()
        .map(|items| {
            items
                .iter()
                .map(|disk| NativeDisk {
                    name: disk.name().to_string_lossy().into_owned(),
                    mount_point: disk.mount_point().to_string_lossy().into_owned(),
                    file_system: disk.file_system().to_string_lossy().into_owned(),
                    total_bytes: disk.total_space(),
                    available_bytes: disk.available_space(),
                })
                .collect()
        })
        .unwrap_or_default();

    let temperatures = Components::new_with_refreshed_list()
        .map(|items| {
            items
                .iter()
                .map(|component| NativeTemperature {
                    label: component.label().to_owned(),
                    celsius: component.temperature(),
                })
                .collect()
        })
        .unwrap_or_default();

    Ok(NativeSystemSnapshot {
        platform: std::env::consts::OS.to_owned(),
        os_name: System::name().ok(),
        os_version: System::os_version().ok(),
        kernel_version: System::kernel_version().ok(),
        host_name: System::host_name().ok(),
        uptime_seconds: System::uptime().unwrap_or_default(),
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
    })
}

#[tauri::command]
pub fn terminate_native_process(pid: u32) -> Result<bool, String> {
    if is_protected_pid(pid, std::process::id()) {
        return Err("Refusing to terminate an invalid PID or Project Astral itself.".to_owned());
    }
    let target = Pid::from_u32(pid);
    let mut system = System::new()
        .map_err(|error| format!("Could not initialize process inspection: {error}"))?;
    system.refresh_processes(ProcessesToUpdate::Some(&[target]), true);
    let process = system
        .process(target)
        .ok_or_else(|| format!("Process {pid} no longer exists."))?;
    if !process.kill() {
        return Err(format!(
            "The operating system refused to terminate process {pid}."
        ));
    }
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::{is_protected_pid, rank_processes, NativeProcess};

    fn sample_process(pid: u32, cpu_percent: f32, memory_bytes: u64) -> NativeProcess {
        NativeProcess {
            pid,
            name: format!("process-{pid}"),
            cpu_percent,
            memory_bytes,
            status: "Run".to_owned(),
        }
    }

    #[test]
    fn rejects_zero_pid() {
        assert!(is_protected_pid(0, 42));
    }

    #[test]
    fn rejects_current_application_pid() {
        assert!(is_protected_pid(42, 42));
    }

    #[test]
    fn allows_other_nonzero_pids() {
        assert!(!is_protected_pid(43, 42));
    }

    #[test]
    fn ranks_by_cpu_then_memory() {
        let ranked = rank_processes(vec![
            sample_process(1, 12.0, 100),
            sample_process(2, 45.0, 50),
            sample_process(3, 12.0, 200),
        ]);
        assert_eq!(ranked[0].pid, 2);
        assert_eq!(ranked[1].pid, 3);
        assert_eq!(ranked[2].pid, 1);
    }

    #[test]
    fn caps_process_list_at_forty_entries() {
        let processes = (1..=45)
            .map(|pid| sample_process(pid, 1.0, u64::from(pid)))
            .collect();
        let ranked = rank_processes(processes);
        assert_eq!(ranked.len(), 40);
        assert_eq!(ranked[0].pid, 45);
        assert_eq!(ranked[39].pid, 6);
    }
}
