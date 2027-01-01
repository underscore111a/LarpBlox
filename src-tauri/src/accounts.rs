use serde::Serialize;
use serde_json::Value;
use std::process::Command;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::AppHandle;

const USER_AGENT: &str = "Larpblox/0.3.0 (Windows)";

#[derive(Clone, Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AccountInfo {
    pub user_id: u64,
    pub name: String,
    pub display_name: String,
    pub avatar_url: String,
}

#[derive(Clone, Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FriendInfo {
    pub id: u64,
    pub name: String,
    pub display_name: String,
    pub avatar_url: String,
}

#[derive(Clone, Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct PlaceInfo {
    pub place_id: String,
    pub universe_id: Option<u64>,
    pub name: String,
    pub creator: Option<String>,
    pub icon_url: Option<String>,
}

fn http() -> ureq::Agent {
    ureq::AgentBuilder::new()
        .timeout(Duration::from_secs(12))
        .user_agent(USER_AGENT)
        .build()
}

pub fn clean_cookie(cookie: &str) -> String {
    let trimmed = cookie.trim();
    trimmed
        .strip_prefix(".ROBLOSECURITY=")
        .unwrap_or(trimmed)
        .trim()
        .to_string()
}

fn avatar_url(user_id: u64) -> String {
    format!(
        "https://www.roblox.com/headshot-thumbnail/image?userId={user_id}&width=150&height=150&format=png"
    )
}

fn parse_digits(value: &str) -> Option<u64> {
    let trimmed = value.trim();
    if trimmed.chars().all(|c| c.is_ascii_digit()) && !trimmed.is_empty() {
        return trimmed.parse().ok();
    }
    for marker in ["/games/", "/place/", "placeId=", "placeid=", "/experiences/"] {
        if let Some(pos) = trimmed.find(marker) {
            let rest = &trimmed[pos + marker.len()..];
            let digits: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
            if !digits.is_empty() {
                return digits.parse().ok();
            }
        }
    }
    None
}

/// Validates a `.ROBLOSECURITY` cookie against Roblox and returns the account identity.
#[tauri::command]
pub fn validate_roblox_account(cookie: String) -> Result<AccountInfo, String> {
    let cookie = clean_cookie(&cookie);
    if cookie.is_empty() {
        return Err("Paste a .ROBLOSECURITY cookie first.".to_string());
    }
    let response = http()
        .get("https://users.roblox.com/v1/users/authenticated")
        .set("Cookie", &format!(".ROBLOSECURITY={cookie}"))
        .call();
    let value: Value = match response {
        Ok(resp) => resp
            .into_json()
            .map_err(|e| format!("Invalid Roblox response: {e}"))?,
        Err(ureq::Error::Status(401, _)) => {
            return Err("Cookie rejected by Roblox (expired or invalid).".to_string())
        }
        Err(ureq::Error::Status(code, _)) => {
            return Err(format!("Roblox returned HTTP {code} while checking the cookie."))
        }
        Err(e) => return Err(format!("Could not reach Roblox: {e}")),
    };
    let user_id = value
        .get("id")
        .and_then(Value::as_u64)
        .ok_or("Roblox did not return an account id.")?;
    let name = value
        .get("name")
        .and_then(Value::as_str)
        .unwrap_or("Roblox")
        .to_string();
    let display_name = value
        .get("displayName")
        .and_then(Value::as_str)
        .unwrap_or(&name)
        .to_string();
    Ok(AccountInfo {
        user_id,
        name,
        display_name,
        avatar_url: avatar_url(user_id),
    })
}

/// Fetches the friends list for an account using its cookie.
#[tauri::command]
pub fn fetch_roblox_friends(user_id: u64, cookie: String) -> Result<Vec<FriendInfo>, String> {
    let cookie = clean_cookie(&cookie);
    if cookie.is_empty() {
        return Err("This account has no saved cookie.".to_string());
    }
    let url = format!("https://friends.roblox.com/v1/users/{user_id}/friends?limit=200");
    let response = http()
        .get(&url)
        .set("Cookie", &format!(".ROBLOSECURITY={cookie}"))
        .call();
    let value: Value = match response {
        Ok(resp) => resp
            .into_json()
            .map_err(|e| format!("Invalid friends response: {e}"))?,
        Err(ureq::Error::Status(401, _)) => {
            return Err("Cookie rejected by Roblox (expired or invalid).".to_string())
        }
        Err(ureq::Error::Status(403, _)) => {
            return Err("Roblox refused the friends request (HTTP 403). The cookie may be expired or Roblox changed the endpoint.".to_string())
        }
        Err(ureq::Error::Status(code, _)) => {
            return Err(format!("Roblox returned HTTP {code} for the friends list."))
        }
        Err(e) => return Err(format!("Could not reach Roblox: {e}")),
    };
    let mut friends = Vec::new();
    let Some(items) = value.get("data").and_then(Value::as_array) else {
        return Ok(friends);
    };
    for item in items {
        let Some(id) = item.get("id").and_then(Value::as_u64) else {
            continue;
        };
        let name = item
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or("Roblox user")
            .to_string();
        let display_name = item
            .get("displayName")
            .and_then(Value::as_str)
            .unwrap_or(&name)
            .to_string();
        friends.push(FriendInfo {
            id,
            avatar_url: avatar_url(id),
            name,
            display_name,
        });
    }
    Ok(friends)
}

/// Resolves a place id (or Roblox URL) into the experience name, creator and icon.
#[tauri::command]
pub fn fetch_place_info(place_id: String) -> Result<PlaceInfo, String> {
    let place = parse_digits(&place_id).ok_or("Enter a numeric place id or a Roblox game URL.")?;
    let agent = http();
    let mut info = PlaceInfo {
        place_id: place.to_string(),
        ..Default::default()
    };
    let universe_resp = agent
        .get(&format!(
            "https://apis.roblox.com/universes/v1/places/{place}/universe"
        ))
        .call()
        .map_err(|e| format!("Could not resolve place {place}: {e}"))?;
    let universe_json: Value = universe_resp
        .into_json()
        .map_err(|e| format!("Invalid universe response: {e}"))?;
    let universe_id = universe_json.get("universeId").and_then(Value::as_u64);
    info.universe_id = universe_id;
    let Some(universe_id) = universe_id else {
        return Err("Roblox did not return a universe for that place.".to_string());
    };
    if let Ok(resp) = agent
        .get(&format!(
            "https://games.roblox.com/v1/games?universeIds={universe_id}"
        ))
        .call()
    {
        if let Ok(json) = resp.into_json::<Value>() {
            if let Some(game) = json.get("data").and_then(Value::as_array).and_then(|a| a.first()) {
                if let Some(name) = game.get("name").and_then(Value::as_str) {
                    info.name = name.to_string();
                }
                info.creator = game
                    .get("creator")
                    .and_then(|c| c.get("name"))
                    .and_then(Value::as_str)
                    .map(str::to_string);
            }
        }
    }
    if info.name.is_empty() {
        info.name = format!("Place {place}");
    }
    if let Ok(resp) = agent
        .get(&format!(
            "https://thumbnails.roblox.com/v1/games/icons?universeIds={universe_id}&returnPolicy=PlaceHolder&size=150x150&format=Png&isCircular=false"
        ))
        .call()
    {
        if let Ok(json) = resp.into_json::<Value>() {
            if let Some(url) = json
                .get("data")
                .and_then(Value::as_array)
                .and_then(|a| a.first())
                .and_then(|d| d.get("imageUrl"))
                .and_then(Value::as_str)
            {
                info.icon_url = Some(url.to_string());
            }
        }
    }
    Ok(info)
}

fn percent_encode(input: &str) -> String {
    let mut out = String::with_capacity(input.len() * 2);
    for byte in input.bytes() {
        let c = byte as char;
        if c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | '~') {
            out.push(c);
        } else {
            out.push_str(&format!("%{:02X}", byte));
        }
    }
    out
}

fn authentication_ticket(agent: &ureq::Agent, cookie: &str) -> Result<String, String> {
    let url = "https://auth.roblox.com/v1/authentication-ticket";
    let cookie_header = format!(".ROBLOSECURITY={cookie}");
    let first = agent
        .post(url)
        .set("Cookie", &cookie_header)
        .set("Origin", "https://www.roblox.com")
        .set("Referer", "https://www.roblox.com/")
        .set("Content-Length", "0")
        .send_string("");
    let token = match first {
        Ok(_) => None,
        Err(ureq::Error::Status(403, response)) => {
            response.header("x-csrf-token").map(str::to_string)
        }
        Err(ureq::Error::Status(401, _)) => {
            return Err("Cookie rejected by Roblox while requesting an auth ticket.".to_string())
        }
        Err(e) => return Err(format!("Auth ticket request failed: {e}")),
    };
    let Some(token) = token else {
        return Err("Roblox did not return a CSRF challenge for the auth ticket.".to_string());
    };
    let second = agent
        .post(url)
        .set("Cookie", &cookie_header)
        .set("X-CSRF-TOKEN", &token)
        .set("Origin", "https://www.roblox.com")
        .set("Referer", "https://www.roblox.com/")
        .set("Content-Length", "0")
        .send_string("");
    let response = match second {
        Ok(resp) => resp,
        Err(ureq::Error::Status(401, _)) => {
            return Err("Cookie rejected by Roblox while issuing the auth ticket.".to_string())
        }
        Err(ureq::Error::Status(code, _)) => {
            return Err(format!("Roblox returned HTTP {code} for the auth ticket."))
        }
        Err(e) => return Err(format!("Auth ticket request failed: {e}")),
    };
    response
        .header("rbx-authentication-ticket")
        .map(str::to_string)
        .ok_or_else(|| "Roblox did not return an authentication ticket.".to_string())
}

fn now_millis() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

fn placeholder_launch_uri(ticket: &str) -> String {
    format!(
        "roblox-player:1+launchmode:play+gameinfo:{ticket}+launchtime:{}+placelauncherurl:{}",
        now_millis(),
        percent_encode("https://www.roblox.com/games")
    )
}

/// Launches Roblox signed in as the account that owns `cookie` by issuing a Roblox
/// authentication ticket and handing the browser-style launch URI to RobloxPlayerBeta.exe.
/// This does not touch Roblox's own saved login.
#[tauri::command]
pub async fn launch_roblox_as(
    app: AppHandle,
    cookie: String,
    place_id: Option<String>,
    job_id: Option<String>,
) -> Result<String, String> {
    let cookie = clean_cookie(&cookie);
    if cookie.is_empty() {
        return Err("Account has no cookie saved.".to_string());
    }
    let agent = http();
    let ticket = authentication_ticket(&agent, &cookie)?;

    let mut launch_uri = placeholder_launch_uri(&ticket);
    if let Some(raw_place) = place_id.as_deref().and_then(parse_digits) {
        let mut url = format!(
            "https://assetgame.roblox.com/game/PlaceLauncher.ashx?request=RequestGame&placeId={raw_place}&isPlayTogetherGame=false"
        );
        if let Some(job) = job_id.as_deref().map(str::trim).filter(|j| !j.is_empty()) {
            url = format!(
                "https://assetgame.roblox.com/game/PlaceLauncher.ashx?request=RequestGameJob&placeId={raw_place}&gameId={}&isPlayTogetherGame=false",
                percent_encode(job)
            );
        }
        launch_uri = format!(
            "roblox-player:1+launchmode:play+gameinfo:{ticket}+launchtime:{}+placelauncherurl:{}",
            now_millis(),
            percent_encode(&url)
        );
    }

    let settings = crate::read_settings_json(&app);
    let _ = crate::roblox::sync_flags(&app, &settings);

    let version = crate::roblox::latest_player_version()
        .ok_or("Roblox Player is not installed. Install Roblox first.")?;
    let exe = version
        .player_exe
        .clone()
        .ok_or("Roblox Player executable missing")?;
    let priority = settings
        .pointer("/launch/processPriority")
        .and_then(Value::as_str)
        .unwrap_or("normal")
        .to_string();
    let custom_args: Vec<String> = settings
        .pointer("/launch/customArgs")
        .and_then(Value::as_str)
        .map(crate::roblox::split_launch_args_public)
        .unwrap_or_default();

    Command::new(&exe)
        .current_dir(&version.path)
        .arg(&launch_uri)
        .args(&custom_args)
        .spawn()
        .map_err(|e| format!("Failed to launch Roblox Player: {e}"))?;
    if priority != "normal" {
        crate::roblox::apply_priority_after_start(priority);
    }
    let _ = app;
    Ok(if place_id.is_some() {
        "Launched Roblox as the selected account.".to_string()
    } else {
        "Launched Roblox as the selected account.".to_string()
    })
}
