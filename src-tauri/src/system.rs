use serde::Serialize;
use sysinfo::System;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    pub os_name: String,
    pub os_version: String,
    pub hostname: String,
    pub cpu_brand: String,
    pub total_memory_mb: u64,
    pub used_memory_mb: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RobloxInstallInfo {
    pub installed: bool,
    pub player_path: Option<String>,
    pub studio_path: Option<String>,
}

pub fn collect_system_info() -> SystemInfo {
    let mut sys = System::new_all();
    sys.refresh_all();

    let os_name = System::name().unwrap_or_else(|| "Windows".to_string());
    let os_version = System::os_version().unwrap_or_else(|| "Unknown".to_string());
    let hostname = System::host_name().unwrap_or_else(|| "Unknown".to_string());
    let cpu_brand = sys
        .cpus()
        .first()
        .map(|c| c.brand().trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Unknown CPU".to_string());
    let total_memory_mb = sys.total_memory() / 1024 / 1024;
    let used_memory_mb = sys.used_memory() / 1024 / 1024;

    SystemInfo {
        os_name,
        os_version,
        hostname,
        cpu_brand,
        total_memory_mb,
        used_memory_mb,
    }
}

pub fn detect_roblox_install() -> RobloxInstallInfo {
    let versions = crate::roblox::list_versions();
    let player = versions
        .iter()
        .find(|v| v.player_exe.is_some())
        .and_then(|v| v.player_exe.clone());
    let studio = versions
        .iter()
        .find(|v| v.studio_exe.is_some())
        .and_then(|v| v.studio_exe.clone());
    RobloxInstallInfo {
        installed: player.is_some() || studio.is_some(),
        player_path: player,
        studio_path: studio,
    }
}
