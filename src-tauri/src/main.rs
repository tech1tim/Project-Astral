#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if let Err(error) = project_astral::run() {
        eprintln!("Project Astral failed to start: {error}");
        std::process::exit(1);
    }
}
