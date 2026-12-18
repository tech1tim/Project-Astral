use serde::Serialize;
use std::{fs, path::Path, process::Command};

#[derive(Serialize, Clone)]
pub struct BatteryHealth {
    pub present: bool,
    pub status: Option<String>,
    pub charge_percent: Option<f32>,
    pub health_percent: Option<f32>,
    pub cycle_count: Option<u32>,
    pub source: String,
    pub detail: String,
}
#[derive(Serialize, Clone)]
pub struct SmartDeviceHealth { pub device: String, pub status: String, pub detail: String }
#[derive(Serialize)]
pub struct StorageBatterySnapshot {
    pub battery: BatteryHealth,
    pub smart_devices: Vec<SmartDeviceHealth>,
    pub smartctl_available: bool,
    pub smart_detail: String,
}
fn unknown_battery(source: &str, detail: &str) -> BatteryHealth {
    BatteryHealth { present: false, status: None, charge_percent: None, health_percent: None, cycle_count: None, source: source.to_owned(), detail: detail.to_owned() }
}
fn read_number(path: &Path) -> Option<f32> { fs::read_to_string(path).ok()?.trim().parse::<f32>().ok().filter(|v| v.is_finite() && *v >= 0.0) }
fn read_text(path: &Path) -> Option<String> { fs::read_to_string(path).ok().map(|v| v.trim().to_owned()).filter(|v| !v.is_empty()) }
fn ratio_percent(current: Option<f32>, design: Option<f32>) -> Option<f32> {
    let (current, design) = (current?, design?);
    if design <= 0.0 { return None; }
    Some((current / design * 100.0).clamp(0.0, 150.0))
}
#[cfg(target_os = "linux")]
fn read_battery() -> BatteryHealth {
    let root = Path::new("/sys/class/power_supply");
    let entries = match fs::read_dir(root) { Ok(entries) => entries, Err(_) => return unknown_battery("Linux power_supply", "No battery information was exposed by sysfs.") };
    for entry in entries.flatten() {
        let path = entry.path();
        if read_text(&path.join("type")).as_deref() != Some("Battery") { continue; }
        let charge_percent = read_number(&path.join("capacity"));
        let status = read_text(&path.join("status"));
        let energy = (read_number(&path.join("energy_full")), read_number(&path.join("energy_full_design")));
        let charge_capacity = (read_number(&path.join("charge_full")), read_number(&path.join("charge_full_design")));
        let health = if energy.0.is_some() && energy.1.is_some() { ratio_percent(energy.0, energy.1) } else { ratio_percent(charge_capacity.0, charge_capacity.1) };
        let cycles = read_number(&path.join("cycle_count")).map(|v| v as u32);
        return BatteryHealth { present: true, status, charge_percent: charge_percent.filter(|v| *v <= 100.0), health_percent: health, cycle_count: cycles, source: "Linux power_supply".to_owned(), detail: "Read from kernel power_supply sysfs; health and cycle counters depend on firmware exposure.".to_owned() };
    }
    unknown_battery("Linux power_supply", "No battery device was detected. This is normal on desktop computers.")
}
#[cfg(target_os = "macos")]
fn read_battery() -> BatteryHealth {
    let pmset = Command::new("pmset").args(["-g", "batt"]).output();
    let Ok(output) = pmset else { return unknown_battery("pmset / IOKit", "Could not query macOS battery status.") };
    let text = String::from_utf8_lossy(&output.stdout);
    if text.contains("No battery") { return unknown_battery("pmset / IOKit", "No battery detected by macOS.") }
    let charge = parse_percent(&text);
    let status = if text.to_lowercase().contains("charging") { Some("Charging".to_owned()) } else if text.to_lowercase().contains("discharging") { Some("Discharging".to_owned()) } else if charge.is_some() { Some("Connected / idle".to_owned()) } else { None };
    let ioreg = Command::new("ioreg").args(["-r", "-c", "AppleSmartBattery"]).output().ok().map(|v| String::from_utf8_lossy(&v.stdout).into_owned()).unwrap_or_default();
    let cycles = parse_key_number(&ioreg, "CycleCount").map(|v| v as u32);
    let health = ratio_percent(parse_key_number(&ioreg, "MaxCapacity"), parse_key_number(&ioreg, "DesignCapacity"));
    BatteryHealth { present: charge.is_some() || status.is_some() || !ioreg.is_empty(), status, charge_percent: charge, health_percent: health, cycle_count: cycles, source: "macOS pmset / IOKit".to_owned(), detail: "Battery metrics depend on what macOS and the device firmware expose.".to_owned() }
}
#[cfg(target_os = "windows")]
fn read_battery() -> BatteryHealth {
    let script = "$b=Get-CimInstance -ClassName Win32_Battery; if($b){$x=$b[0]; Write-Output (\"PRESENT=1;PERCENT=\"+$x.EstimatedChargeRemaining+\";STATUS=\"+$x.BatteryStatus)} else {Write-Output \"PRESENT=0\"}";
    let output = Command::new("powershell").args(["-NoProfile", "-NonInteractive", "-Command", script]).output();
    let Ok(output) = output else { return unknown_battery("Windows CIM", "Could not query Windows battery information.") };
    let text = String::from_utf8_lossy(&output.stdout);
    if text.contains("PRESENT=0") { return unknown_battery("Windows CIM", "Windows did not report a battery. This is normal on desktop computers.") }
    let charge = parse_field_number(&text, "PERCENT");
    let code = parse_field_number(&text, "STATUS").map(|v| v as u32);
    let status = code.map(|v| match v { 1 => "Other", 2 => "Unknown", 3 => "Fully charged", 4 => "Low", 5 => "Critical", 6 => "Charging", 7 => "Charging / high", 8 => "Charging / low", 9 => "Charging / critical", 10 => "Undefined", 11 => "Partially charged", _ => "Status unknown" }.to_owned());
    BatteryHealth { present: charge.is_some() || status.is_some(), status, charge_percent: charge.filter(|v| *v <= 100.0), health_percent: None, cycle_count: None, source: "Windows CIM".to_owned(), detail: "Windows standard battery class does not expose design health or cycle count on every device.".to_owned() }
}
#[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
fn read_battery() -> BatteryHealth { unknown_battery("Unsupported platform", "Battery telemetry is not implemented for this platform.") }
fn parse_percent(text: &str) -> Option<f32> {
    let marker = text.find('%')?;
    let prefix = &text[..marker];
    let start = prefix.rfind(|c: char| !c.is_ascii_digit() && c != '.').map(|index| index + 1).unwrap_or(0);
    prefix[start..].parse::<f32>().ok().filter(|value| value.is_finite() && *value <= 100.0)
}
fn parse_key_number(text: &str, key: &str) -> Option<f32> {
    text.lines().find(|line| line.contains(&format!("\"{key}\""))).and_then(|line| line.split('=').nth(1)).and_then(|value| value.trim().trim_matches(',').parse::<f32>().ok()).filter(|v| v.is_finite() && *v >= 0.0)
}
fn parse_field_number(text: &str, key: &str) -> Option<f32> {
    text.split(';').find_map(|field| field.trim().strip_prefix(&format!("{key}="))?.trim().parse::<f32>().ok()).filter(|v| v.is_finite() && *v >= 0.0)
}
fn smart_status(output: &str, success: bool) -> (String, String) {
    let upper = output.to_ascii_uppercase();
    if upper.contains("PASSED") { ("PASSED".to_owned(), "SMART reports that the device health check passed.".to_owned()) }
    else if upper.contains("FAILED") || upper.contains("FAILING") { ("FAILED".to_owned(), "SMART reports a failing health status. Back up important data and investigate the drive.".to_owned()) }
    else if !success { ("UNAVAILABLE".to_owned(), "The SMART command did not complete successfully; permissions or device support may be required.".to_owned()) }
    else { ("UNKNOWN".to_owned(), "The device did not provide a recognised SMART health result.".to_owned()) }
}
fn scan_smart_devices() -> (bool, String, Vec<SmartDeviceHealth>) {
    let scan = match Command::new("smartctl").arg("--scan").output() {
        Ok(output) if output.status.success() => output,
        Ok(_) => return (true, "smartctl is installed, but device discovery failed. Try running Astral with appropriate storage permissions.".to_owned(), Vec::new()),
        Err(_) => return (false, "smartctl is not installed or is not available on PATH. SMART checks are optional and require smartmontools.".to_owned(), Vec::new()),
    };
    let text = String::from_utf8_lossy(&scan.stdout);
    let devices: Vec<String> = text.lines().filter_map(|line| line.split_whitespace().next()).filter(|device| !device.starts_with("#") && !device.is_empty()).map(str::to_owned).collect();
    let mut results = Vec::new();
    for device in devices.iter().take(16) {
        let output = Command::new("smartctl").args(["-H", device]).output();
        let (status, detail) = match output {
            Ok(output) => { let text = format!("{}{}", String::from_utf8_lossy(&output.stdout), String::from_utf8_lossy(&output.stderr)); smart_status(&text, output.status.success()) },
            Err(error) => ("UNAVAILABLE".to_owned(), format!("Could not run SMART health check: {error}")),
        };
        results.push(SmartDeviceHealth { device: device.clone(), status, detail });
    }
    let detail = if devices.is_empty() { "smartctl found no supported SMART devices.".to_owned() } else { format!("Checked {} device(s); output depends on drive, controller and operating-system permissions.", results.len()) };
    (true, detail, results)
}
#[tauri::command]
pub fn get_storage_battery_snapshot() -> StorageBatterySnapshot {
    let battery = read_battery();
    let (smartctl_available, smart_detail, smart_devices) = scan_smart_devices();
    StorageBatterySnapshot { battery, smart_devices, smartctl_available, smart_detail }
}

#[cfg(test)]
mod tests {
    use super::{parse_field_number, parse_key_number, parse_percent, ratio_percent, smart_status};
    #[test] fn parses_percent_from_pmset_output() { assert_eq!(parse_percent("Now drawing from Battery Power\n -InternalBattery-0 84%; discharging"), Some(84.0)); }
    #[test] fn parses_windows_cim_fields() { assert_eq!(parse_field_number("PRESENT=1;PERCENT=73;STATUS=6", "PERCENT"), Some(73.0)); }
    #[test] fn parses_iokit_numeric_fields() { assert_eq!(parse_key_number("\"CycleCount\" = 321", "CycleCount"), Some(321.0)); }
    #[test] fn computes_battery_health_safely() { assert_eq!(ratio_percent(Some(80.0), Some(100.0)), Some(80.0)); assert_eq!(ratio_percent(Some(80.0), Some(0.0)), None); }
    #[test] fn recognises_smart_pass_fail_and_unknown() { assert_eq!(smart_status("SMART overall-health self-assessment test result: PASSED", true).0, "PASSED"); assert_eq!(smart_status("SMART overall-health self-assessment test result: FAILED", false).0, "FAILED"); assert_eq!(smart_status("no health data", true).0, "UNKNOWN"); }
}
