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
pub struct SmartDeviceHealth {
    pub device: String,
    pub status: String,
    pub detail: String,
    pub temperature_celsius: Option<f32>,
    pub power_on_hours: Option<u64>,
    pub percentage_used: Option<f32>,
    pub available_spare_percent: Option<f32>,
    pub reallocated_sectors: Option<u64>,
    pub ssd_life_remaining_percent: Option<f32>,
    pub data_units_written: Option<u64>,
}

#[derive(Serialize)]
pub struct StorageBatterySnapshot {
    pub battery: BatteryHealth,
    pub smart_devices: Vec<SmartDeviceHealth>,
    pub smartctl_available: bool,
    pub smart_detail: String,
}

fn unknown_battery(source: &str, detail: &str) -> BatteryHealth {
    BatteryHealth {
        present: false,
        status: None,
        charge_percent: None,
        health_percent: None,
        cycle_count: None,
        source: source.to_owned(),
        detail: detail.to_owned(),
    }
}

fn read_number(path: &Path) -> Option<f32> {
    fs::read_to_string(path)
        .ok()?
        .trim()
        .parse::<f32>()
        .ok()
        .filter(|value| value.is_finite() && *value >= 0.0)
}

fn read_text(path: &Path) -> Option<String> {
    fs::read_to_string(path)
        .ok()
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty())
}

fn ratio_percent(current: Option<f32>, design: Option<f32>) -> Option<f32> {
    let (current, design) = (current?, design?);
    if design <= 0.0 {
        return None;
    }
    Some((current / design * 100.0).clamp(0.0, 150.0))
}

#[cfg(target_os = "linux")]
fn read_battery() -> BatteryHealth {
    let root = Path::new("/sys/class/power_supply");
    let entries = match fs::read_dir(root) {
        Ok(entries) => entries,
        Err(_) => {
            return unknown_battery(
                "Linux power_supply",
                "No battery information was exposed by sysfs.",
            );
        }
    };

    for entry in entries.flatten() {
        let path = entry.path();
        if read_text(&path.join("type")).as_deref() != Some("Battery") {
            continue;
        }

        let charge_percent = read_number(&path.join("capacity"));
        let status = read_text(&path.join("status"));
        let energy = (
            read_number(&path.join("energy_full")),
            read_number(&path.join("energy_full_design")),
        );
        let charge_capacity = (
            read_number(&path.join("charge_full")),
            read_number(&path.join("charge_full_design")),
        );
        let health = if energy.0.is_some() && energy.1.is_some() {
            ratio_percent(energy.0, energy.1)
        } else {
            ratio_percent(charge_capacity.0, charge_capacity.1)
        };
        let cycles = read_number(&path.join("cycle_count")).map(|value| value as u32);

        return BatteryHealth {
            present: true,
            status,
            charge_percent: charge_percent.filter(|value| *value <= 100.0),
            health_percent: health,
            cycle_count: cycles,
            source: "Linux power_supply".to_owned(),
            detail: "Read from kernel power_supply sysfs; health and cycle counters depend on firmware exposure."
                .to_owned(),
        };
    }

    unknown_battery(
        "Linux power_supply",
        "No battery device was detected. This is normal on desktop computers.",
    )
}

#[cfg(target_os = "macos")]
fn read_battery() -> BatteryHealth {
    let pmset = Command::new("pmset").args(["-g", "batt"]).output();
    let Ok(output) = pmset else {
        return unknown_battery("pmset / IOKit", "Could not query macOS battery status.");
    };
    let text = String::from_utf8_lossy(&output.stdout);
    if text.contains("No battery") {
        return unknown_battery("pmset / IOKit", "No battery detected by macOS.");
    }

    let charge = parse_percent(&text);
    let status = if text.to_lowercase().contains("charging") {
        Some("Charging".to_owned())
    } else if text.to_lowercase().contains("discharging") {
        Some("Discharging".to_owned())
    } else if charge.is_some() {
        Some("Connected / idle".to_owned())
    } else {
        None
    };
    let ioreg = Command::new("ioreg")
        .args(["-r", "-c", "AppleSmartBattery"])
        .output()
        .ok()
        .map(|value| String::from_utf8_lossy(&value.stdout).into_owned())
        .unwrap_or_default();
    let cycles = parse_key_number(&ioreg, "CycleCount").map(|value| value as u32);
    let health = ratio_percent(
        parse_key_number(&ioreg, "MaxCapacity"),
        parse_key_number(&ioreg, "DesignCapacity"),
    );

    BatteryHealth {
        present: charge.is_some() || status.is_some() || !ioreg.is_empty(),
        status,
        charge_percent: charge,
        health_percent: health,
        cycle_count: cycles,
        source: "macOS pmset / IOKit".to_owned(),
        detail: "Battery metrics depend on what macOS and the device firmware expose.".to_owned(),
    }
}

#[cfg(target_os = "windows")]
fn read_battery() -> BatteryHealth {
    let script = "$b=Get-CimInstance -ClassName Win32_Battery; if($b){$x=$b[0]; Write-Output (\"PRESENT=1;PERCENT=\"+$x.EstimatedChargeRemaining+\";STATUS=\"+$x.BatteryStatus)} else {Write-Output \"PRESENT=0\"}";
    let output = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .output();
    let Ok(output) = output else {
        return unknown_battery(
            "Windows CIM",
            "Could not query Windows battery information.",
        );
    };
    let text = String::from_utf8_lossy(&output.stdout);
    if text.contains("PRESENT=0") {
        return unknown_battery(
            "Windows CIM",
            "Windows did not report a battery. This is normal on desktop computers.",
        );
    }

    let charge = parse_field_number(&text, "PERCENT");
    let code = parse_field_number(&text, "STATUS").map(|value| value as u32);
    let status = code.map(|value| {
        match value {
            1 => "Other",
            2 => "Unknown",
            3 => "Fully charged",
            4 => "Low",
            5 => "Critical",
            6 => "Charging",
            7 => "Charging / high",
            8 => "Charging / low",
            9 => "Charging / critical",
            10 => "Undefined",
            11 => "Partially charged",
            _ => "Status unknown",
        }
        .to_owned()
    });

    BatteryHealth {
        present: charge.is_some() || status.is_some(),
        status,
        charge_percent: charge.filter(|value| *value <= 100.0),
        health_percent: None,
        cycle_count: None,
        source: "Windows CIM".to_owned(),
        detail: "Windows standard battery class does not expose design health or cycle count on every device."
            .to_owned(),
    }
}

#[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
fn read_battery() -> BatteryHealth {
    unknown_battery(
        "Unsupported platform",
        "Battery telemetry is not implemented for this platform.",
    )
}

fn parse_percent(text: &str) -> Option<f32> {
    let marker = text.find('%')?;
    let prefix = &text[..marker];
    let start = prefix
        .rfind(|character: char| !character.is_ascii_digit() && character != '.')
        .map(|index| index + 1)
        .unwrap_or(0);
    prefix[start..]
        .parse::<f32>()
        .ok()
        .filter(|value| value.is_finite() && *value <= 100.0)
}

fn parse_key_number(text: &str, key: &str) -> Option<f32> {
    text.lines()
        .find(|line| line.contains(&format!("\"{key}\"")))
        .and_then(|line| line.split('=').nth(1))
        .and_then(|value| value.trim().trim_matches(',').parse::<f32>().ok())
        .filter(|value| value.is_finite() && *value >= 0.0)
}

fn parse_field_number(text: &str, key: &str) -> Option<f32> {
    text.split(';')
        .find_map(|field| {
            field
                .trim()
                .strip_prefix(&format!("{key}="))?
                .trim()
                .parse::<f32>()
                .ok()
        })
        .filter(|value| value.is_finite() && *value >= 0.0)
}

fn smart_status(output: &str, success: bool) -> (String, String) {
    let upper = output.to_ascii_uppercase();
    if upper.contains("PASSED") {
        (
            "PASSED".to_owned(),
            "SMART reports that the device health check passed.".to_owned(),
        )
    } else if upper.contains("FAILED") || upper.contains("FAILING") {
        (
            "FAILED".to_owned(),
            "SMART reports a failing health status. Back up important data and investigate the drive."
                .to_owned(),
        )
    } else if !success {
        (
            "UNAVAILABLE".to_owned(),
            "The SMART command did not complete successfully; permissions or device support may be required."
                .to_owned(),
        )
    } else {
        (
            "UNKNOWN".to_owned(),
            "The device did not provide a recognised SMART health result.".to_owned(),
        )
    }
}

fn parse_first_number(value: &str) -> Option<f32> {
    value
        .split_whitespace()
        .next()?
        .trim_end_matches('%')
        .replace(',', "")
        .parse::<f32>()
        .ok()
        .filter(|number| number.is_finite() && *number >= 0.0)
}

fn parse_labeled_number(output: &str, label: &str) -> Option<f32> {
    output
        .lines()
        .find(|line| {
            line.trim_start()
                .to_ascii_lowercase()
                .starts_with(&label.to_ascii_lowercase())
        })
        .and_then(|line| line.split_once(':').map(|(_, value)| value))
        .and_then(parse_first_number)
}

fn parse_ata_raw_value(output: &str, id: &str) -> Option<f32> {
    output.lines().find_map(|line| {
        let mut tokens = line.split_whitespace();
        if tokens.next()? != id {
            return None;
        }
        let values: Vec<&str> = tokens.collect();
        let raw_index = values
            .iter()
            .position(|token| *token == "-")
            .map(|index| index + 1)
            .unwrap_or(values.len().saturating_sub(1));
        values
            .get(raw_index)
            .and_then(|value| parse_first_number(value))
    })
}

fn parse_ata_named_raw_value(output: &str, id: &str, name: &str) -> Option<f32> {
    output
        .lines()
        .find(|line| line.split_whitespace().next() == Some(id) && line.contains(name))
        .and_then(|line| parse_ata_raw_value(line, id))
}

#[derive(Default)]
struct SmartMetrics {
    temperature_celsius: Option<f32>,
    power_on_hours: Option<u64>,
    percentage_used: Option<f32>,
    available_spare_percent: Option<f32>,
    reallocated_sectors: Option<u64>,
    ssd_life_remaining_percent: Option<f32>,
    data_units_written: Option<u64>,
}

fn parse_smart_metrics(output: &str) -> SmartMetrics {
    let temperature = parse_labeled_number(output, "Temperature:")
        .or_else(|| parse_ata_raw_value(output, "194"))
        .or_else(|| parse_ata_raw_value(output, "190"));
    let power_hours = parse_labeled_number(output, "Power On Hours:")
        .or_else(|| parse_ata_raw_value(output, "9"))
        .map(|value| value as u64);
    let percentage_used = parse_labeled_number(output, "Percentage Used:");
    let spare = parse_labeled_number(output, "Available Spare:");
    let reallocated = parse_ata_raw_value(output, "5").map(|value| value as u64);
    let life_remaining = parse_ata_named_raw_value(output, "202", "Percent_Lifetime_Remain")
        .or_else(|| parse_ata_named_raw_value(output, "231", "SSD_Life_Left"))
        .or_else(|| parse_ata_named_raw_value(output, "233", "Media_Wearout_Indicator"))
        .map(|value| value.clamp(0.0, 100.0))
        .or_else(|| percentage_used.map(|value| (100.0 - value).clamp(0.0, 100.0)));
    let data_written =
        parse_labeled_number(output, "Data Units Written:").map(|value| value as u64);

    SmartMetrics {
        temperature_celsius: temperature.filter(|value| *value <= 150.0),
        power_on_hours: power_hours,
        percentage_used: percentage_used.filter(|value| *value <= 1000.0),
        available_spare_percent: spare.filter(|value| *value <= 100.0),
        reallocated_sectors: reallocated,
        ssd_life_remaining_percent: life_remaining,
        data_units_written: data_written,
    }
}

fn scan_smart_devices() -> (bool, String, Vec<SmartDeviceHealth>) {
    let scan = match Command::new("smartctl").arg("--scan").output() {
        Ok(output) if output.status.success() => output,
        Ok(_) => {
            return (
                true,
                "smartctl is installed, but device discovery failed. Try running Astral with appropriate storage permissions."
                    .to_owned(),
                Vec::new(),
            );
        }
        Err(_) => {
            return (
                false,
                "smartctl is not installed or is not available on PATH. SMART checks are optional and require smartmontools."
                    .to_owned(),
                Vec::new(),
            );
        }
    };

    let text = String::from_utf8_lossy(&scan.stdout);
    let devices: Vec<String> = text
        .lines()
        .filter_map(|line| line.split_whitespace().next())
        .filter(|device| !device.starts_with('#') && !device.is_empty())
        .map(str::to_owned)
        .collect();
    let mut results = Vec::new();

    for device in devices.iter().take(16) {
        let output = Command::new("smartctl").args(["-a", device]).output();
        let (status, detail, metrics) = match output {
            Ok(output) => {
                let text = format!(
                    "{}{}",
                    String::from_utf8_lossy(&output.stdout),
                    String::from_utf8_lossy(&output.stderr)
                );
                let result = smart_status(&text, output.status.success());
                (result.0, result.1, parse_smart_metrics(&text))
            }
            Err(error) => (
                "UNAVAILABLE".to_owned(),
                format!("Could not run SMART health check: {error}"),
                SmartMetrics::default(),
            ),
        };
        results.push(SmartDeviceHealth {
            device: device.clone(),
            status,
            detail,
            temperature_celsius: metrics.temperature_celsius,
            power_on_hours: metrics.power_on_hours,
            percentage_used: metrics.percentage_used,
            available_spare_percent: metrics.available_spare_percent,
            reallocated_sectors: metrics.reallocated_sectors,
            ssd_life_remaining_percent: metrics.ssd_life_remaining_percent,
            data_units_written: metrics.data_units_written,
        });
    }

    let detail = if devices.is_empty() {
        "smartctl found no supported SMART devices.".to_owned()
    } else {
        format!(
            "Checked {} device(s); output depends on drive, controller and operating-system permissions.",
            results.len()
        )
    };
    (true, detail, results)
}

#[tauri::command]
pub fn get_storage_battery_snapshot() -> StorageBatterySnapshot {
    let battery = read_battery();
    let (smartctl_available, smart_detail, smart_devices) = scan_smart_devices();
    StorageBatterySnapshot {
        battery,
        smart_devices,
        smartctl_available,
        smart_detail,
    }
}

#[cfg(test)]
mod tests {
    use super::{
        parse_field_number, parse_key_number, parse_percent, parse_smart_metrics, ratio_percent,
        smart_status,
    };

    #[test]
    fn parses_percent_from_pmset_output() {
        assert_eq!(
            parse_percent("Now drawing from Battery Power\n -InternalBattery-0 84%; discharging"),
            Some(84.0)
        );
    }

    #[test]
    fn parses_windows_cim_fields() {
        assert_eq!(
            parse_field_number("PRESENT=1;PERCENT=73;STATUS=6", "PERCENT"),
            Some(73.0)
        );
    }

    #[test]
    fn parses_iokit_numeric_fields() {
        assert_eq!(
            parse_key_number("\"CycleCount\" = 321", "CycleCount"),
            Some(321.0)
        );
    }

    #[test]
    fn computes_battery_health_safely() {
        assert_eq!(ratio_percent(Some(80.0), Some(100.0)), Some(80.0));
        assert_eq!(ratio_percent(Some(80.0), Some(0.0)), None);
    }

    #[test]
    fn recognises_smart_pass_fail_and_unknown() {
        assert_eq!(
            smart_status(
                "SMART overall-health self-assessment test result: PASSED",
                true
            )
            .0,
            "PASSED"
        );
        assert_eq!(
            smart_status(
                "SMART overall-health self-assessment test result: FAILED",
                false
            )
            .0,
            "FAILED"
        );
        assert_eq!(smart_status("no health data", true).0, "UNKNOWN");
    }

    #[test]
    fn parses_nvme_smart_metrics() {
        let output = "Temperature: 34 Celsius\nAvailable Spare: 100%\nPercentage Used: 7%\nPower On Hours: 1234\nData Units Written: 5678";
        let metrics = parse_smart_metrics(output);
        assert_eq!(metrics.temperature_celsius, Some(34.0));
        assert_eq!(metrics.power_on_hours, Some(1234));
        assert_eq!(metrics.percentage_used, Some(7.0));
        assert_eq!(metrics.available_spare_percent, Some(100.0));
        assert_eq!(metrics.ssd_life_remaining_percent, Some(93.0));
        assert_eq!(metrics.data_units_written, Some(5678));
    }

    #[test]
    fn parses_ata_smart_attributes() {
        let output = "5 Reallocated_Sector_Ct 0x0033 100 100 010 Pre-fail Always - 2\n9 Power_On_Hours 0x0032 099 099 000 Old_age Always - 4567\n194 Temperature_Celsius 0x0022 066 066 000 Old_age Always - 38 (Min/Max 20/48)\n202 Percent_Lifetime_Remain 0x0030 099 099 001 Old_age Offline - 91";
        let metrics = parse_smart_metrics(output);
        assert_eq!(metrics.temperature_celsius, Some(38.0));
        assert_eq!(metrics.power_on_hours, Some(4567));
        assert_eq!(metrics.reallocated_sectors, Some(2));
        assert_eq!(metrics.ssd_life_remaining_percent, Some(91.0));
    }

    #[test]
    fn ignores_unrelated_raw_attribute_ids_for_ssd_life() {
        let output = "202 Some_Unrelated_Counter 0x0030 099 099 001 Old_age Offline - 91";
        assert_eq!(parse_smart_metrics(output).ssd_life_remaining_percent, None);
    }
}
