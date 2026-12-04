// Fork（almanac ALMNC-121）：連到這台電腦上已在執行的 Artifact Server（預設 http://127.0.0.1:8792）。
// - 位址與 API 金鑰都存在專案的安全儲存（self_hosted_security：macOS 是 app 私有、排除備份的 credentials.dat，
//   Windows／Linux 是系統 keyring）；不寫進 store.json，也不回傳給 webview，前端只拿得到「有沒有金鑰」。
// - HTTP 請求只在這裡發：避開 webview 的 CORS，也讓金鑰不經過 webview。只送 GET，不跟隨轉址。
// - 錯誤只回固定的種類（kind）與 HTTP 狀態碼，不帶回應內容、系統錯誤訊息或金鑰，也不寫 log。
// - 審閱頁用獨立視窗頂層開（Artifact Server 設了 frame-ancestors 'none'，不能放 iframe）；
//   這個視窗不在任何 capability 的 webviews 名單裡，載入的是遠端網址，碰不到 App 的 IPC。
use std::time::Duration;

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindowBuilder};

use crate::self_hosted_security::{secure_delete, secure_get, secure_set};

const BASE_URL_KEY: &str = "artifact-server.base-url";
const API_KEY_KEY: &str = "artifact-server.api-key";
/// 「最近有新版本」看幾天；對應 insights 的 window 參數。
const REVIEW_WINDOW: &str = "7d";
const REQUEST_TIMEOUT: Duration = Duration::from_secs(5);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(3);
/// insights 回應的上限；超過視為看不懂的回應。
const MAX_RESPONSE_BYTES: usize = 4 * 1024 * 1024;

/// 送回前端的錯誤：只有種類與狀態碼。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ArtifactServerFailure {
    pub kind: &'static str,
    pub status: Option<u16>,
}

impl ArtifactServerFailure {
    fn of(kind: &'static str) -> Self {
        Self { kind, status: None }
    }
    fn http(kind: &'static str, status: u16) -> Self {
        Self { kind, status: Some(status) }
    }
}

type CommandResult<T> = Result<T, ArtifactServerFailure>;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtifactServerConfig {
    /// None 代表還沒設定。
    pub base_url: Option<String>,
    pub has_key: bool,
}

/// 使用者填的位址轉成標準形式（去掉結尾斜線）；不是 http(s)、沒有主機、帶帳密、query 或 hash 的一律不收。
pub fn normalize_base_url(input: &str) -> Option<String> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return None;
    }
    let url = Url::parse(trimmed).ok()?;
    if !matches!(url.scheme(), "http" | "https") || url.host_str().is_none() {
        return None;
    }
    if !url.username().is_empty() || url.password().is_some() || url.query().is_some() || url.fragment().is_some() {
        return None;
    }
    let origin = url.origin().ascii_serialization();
    let path = url.path().trim_end_matches('/');
    Some(format!("{origin}{path}"))
}

/// Artifact Server 只收 `Bearer [A-Za-z0-9._~-]+`。
pub fn is_valid_api_key(key: &str) -> bool {
    !key.is_empty() && key.len() <= 512 && key.bytes().all(|value| value.is_ascii_alphanumeric() || matches!(value, b'.' | b'_' | b'~' | b'-'))
}

/// HTTP 狀態碼對應到錯誤種類；2xx 回 None。
pub fn classify_status(status: u16) -> Option<ArtifactServerFailure> {
    match status {
        200..=299 => None,
        401 => Some(ArtifactServerFailure::http("unauthorized", status)),
        403 => Some(ArtifactServerFailure::http("forbidden", status)),
        404 => Some(ArtifactServerFailure::http("notFound", status)),
        _ => Some(ArtifactServerFailure::http("server", status)),
    }
}

pub fn insights_url(base_url: &str) -> String {
    format!("{base_url}/api/v1/insights?window={REVIEW_WINDOW}")
}

pub fn artifact_url(base_url: &str, project_id: &str, artifact_id: &str) -> String {
    format!(
        "{base_url}/api/v1/artifacts/{}?projectId={}",
        urlencoding::encode(artifact_id),
        urlencoding::encode(project_id),
    )
}

/// 從 artifact 詳細資料取出目前版本的審閱頁（current.links.review），改用設定的位址開：
/// Artifact Server 用自己的 applicationUrl 組網址，可能是 localhost 而設定的是 127.0.0.1；
/// 只取路徑與 query，而且路徑一定要是 <設定的路徑>/review，免得被回應導去別的地方。
pub fn review_url_from_artifact(base_url: &str, body: &Value) -> Option<String> {
    let review = body.pointer("/current/links/review")?.as_str()?;
    let review = Url::parse(review).ok()?;
    let base = Url::parse(base_url).ok()?;
    let prefix = format!("{}/review", base.path().trim_end_matches('/'));
    let path = review.path();
    if path != prefix && !path.starts_with(&format!("{prefix}/")) {
        return None;
    }
    let mut target = base;
    target.set_path(path);
    target.set_query(review.query());
    target.set_fragment(None);
    Some(target.to_string())
}

/// 審閱視窗的 label：每個 Artifact 一個；Tauri 的 label 只收英數字與 - / : _。
pub fn review_window_label(project_id: &str, artifact_id: &str) -> String {
    let safe = |value: &str| -> String {
        value.chars().map(|c| if c.is_ascii_alphanumeric() || c == '_' || c == '-' { c } else { '_' }).take(80).collect()
    };
    format!("artifact-review-{}-{}", safe(project_id), safe(artifact_id))
}

fn is_loopback(base_url: &str) -> bool {
    Url::parse(base_url).ok().and_then(|url| url.host_str().map(|host| {
        host == "localhost" || host.parse::<std::net::IpAddr>().map(|ip| ip.is_loopback()).unwrap_or(false)
            || host.trim_matches(['[', ']']).parse::<std::net::IpAddr>().map(|ip| ip.is_loopback()).unwrap_or(false)
    })).unwrap_or(false)
}

/// 安全儲存失敗時只回 storage，不帶系統錯誤訊息。
fn storage<T>(result: Result<T, String>) -> CommandResult<T> {
    result.map_err(|_| ArtifactServerFailure::of("storage"))
}

async fn read_config(app: &AppHandle) -> CommandResult<ArtifactServerConfig> {
    let base_url = storage(secure_get(app.clone(), BASE_URL_KEY.to_string()).await)?
        .and_then(|value| normalize_base_url(&value));
    // 沒設定位址就不碰金鑰
    if base_url.is_none() {
        return Ok(ArtifactServerConfig { base_url, has_key: false });
    }
    let has_key = storage(secure_get(app.clone(), API_KEY_KEY.to_string()).await)?
        .is_some_and(|value| !value.is_empty());
    Ok(ArtifactServerConfig { base_url, has_key })
}

/// 讀出位址與金鑰；沒設定時回 notConfigured／invalidKey。
async fn connection(app: &AppHandle) -> CommandResult<(String, String)> {
    let base_url = storage(secure_get(app.clone(), BASE_URL_KEY.to_string()).await)?
        .and_then(|value| normalize_base_url(&value))
        .ok_or(ArtifactServerFailure::of("notConfigured"))?;
    let api_key = storage(secure_get(app.clone(), API_KEY_KEY.to_string()).await)?
        .filter(|value| is_valid_api_key(value))
        .ok_or(ArtifactServerFailure::of("invalidKey"))?;
    Ok((base_url, api_key))
}

async fn get_json(base_url: &str, url: &str, api_key: &str) -> CommandResult<Value> {
    let mut builder = reqwest::Client::builder()
        .timeout(REQUEST_TIMEOUT)
        .connect_timeout(CONNECT_TIMEOUT)
        .redirect(reqwest::redirect::Policy::none());
    // 本機服務不走系統 proxy
    if is_loopback(base_url) {
        builder = builder.no_proxy();
    }
    let client = builder.build().map_err(|_| ArtifactServerFailure::of("unreachable"))?;
    let response = client
        .get(url)
        .header(reqwest::header::ACCEPT, "application/json")
        .bearer_auth(api_key)
        .send()
        .await
        .map_err(|error| ArtifactServerFailure::of(if error.is_timeout() { "timeout" } else { "unreachable" }))?;
    if let Some(failure) = classify_status(response.status().as_u16()) {
        return Err(failure);
    }
    let bytes = response
        .bytes()
        .await
        .map_err(|error| ArtifactServerFailure::of(if error.is_timeout() { "timeout" } else { "invalidResponse" }))?;
    if bytes.len() > MAX_RESPONSE_BYTES {
        return Err(ArtifactServerFailure::of("invalidResponse"));
    }
    serde_json::from_slice(&bytes).map_err(|_| ArtifactServerFailure::of("invalidResponse"))
}

/// 目前的設定：位址與「有沒有金鑰」（金鑰本身不回傳）。
#[tauri::command]
pub async fn artifact_server_config(app: AppHandle) -> CommandResult<ArtifactServerConfig> {
    read_config(&app).await
}

/// 存位址（必填）與金鑰（有填才換）。
#[tauri::command]
pub async fn artifact_server_save(app: AppHandle, base_url: String, api_key: Option<String>) -> CommandResult<ArtifactServerConfig> {
    let base_url = normalize_base_url(&base_url).ok_or(ArtifactServerFailure::of("invalidUrl"))?;
    let api_key = api_key.map(|value| value.trim().to_string()).filter(|value| !value.is_empty());
    if let Some(key) = &api_key {
        if !is_valid_api_key(key) {
            return Err(ArtifactServerFailure::of("invalidKey"));
        }
        storage(secure_set(app.clone(), API_KEY_KEY.to_string(), key.clone()).await)?;
    }
    storage(secure_set(app.clone(), BASE_URL_KEY.to_string(), base_url).await)?;
    read_config(&app).await
}

/// 刪掉金鑰（位址留著）。
#[tauri::command]
pub async fn artifact_server_delete_key(app: AppHandle) -> CommandResult<ArtifactServerConfig> {
    storage(secure_delete(app.clone(), API_KEY_KEY.to_string()).await)?;
    read_config(&app).await
}

/// GET /api/v1/insights?window=7d：原樣回傳 Artifact Server 的回應，清單由前端整理（數字不另外計算）。
#[tauri::command]
pub async fn artifact_server_insights(app: AppHandle) -> CommandResult<Value> {
    let (base_url, api_key) = connection(&app).await?;
    get_json(&base_url, &insights_url(&base_url), &api_key).await
}

/// 查該 Artifact 目前版本的審閱頁（links.review），用獨立視窗打開；已開著就換到最新網址並叫到前面。
#[tauri::command]
pub async fn artifact_server_open_review(
    app: AppHandle,
    project_id: String,
    artifact_id: String,
    title: String,
) -> CommandResult<()> {
    if project_id.is_empty() || artifact_id.is_empty() {
        return Err(ArtifactServerFailure::of("invalidResponse"));
    }
    let (base_url, api_key) = connection(&app).await?;
    let body = get_json(&base_url, &artifact_url(&base_url, &project_id, &artifact_id), &api_key).await?;
    let review = review_url_from_artifact(&base_url, &body).ok_or(ArtifactServerFailure::of("invalidResponse"))?;
    let review = Url::parse(&review).map_err(|_| ArtifactServerFailure::of("invalidResponse"))?;
    let label = review_window_label(&project_id, &artifact_id);
    let title: String = title.chars().take(200).collect();
    let window_failed = |_| ArtifactServerFailure::of("window");
    if let Some(existing) = app.get_webview_window(&label) {
        existing.navigate(review).map_err(window_failed)?;
        let _ = existing.set_title(&title);
        let _ = existing.unminimize();
        existing.set_focus().map_err(window_failed)?;
        return Ok(());
    }
    WebviewWindowBuilder::new(&app, label, WebviewUrl::External(review))
        .title(title)
        .inner_size(1200.0, 860.0)
        .center()
        .focused(true)
        .build()
        .map_err(window_failed)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const DEFAULT_BASE_URL: &str = "http://127.0.0.1:8792";

    #[test]
    fn normalizes_base_url() {
        assert_eq!(normalize_base_url(" http://127.0.0.1:8792/ ").as_deref(), Some("http://127.0.0.1:8792"));
        assert_eq!(normalize_base_url("https://example.com/as/").as_deref(), Some("https://example.com/as"));
        assert_eq!(normalize_base_url(DEFAULT_BASE_URL).as_deref(), Some(DEFAULT_BASE_URL));
        for invalid in ["", "ftp://x", "http://u:p@host", "http://host/?a=1", "http://host/#x", "not a url"] {
            assert_eq!(normalize_base_url(invalid), None, "{invalid}");
        }
    }

    #[test]
    fn validates_api_key() {
        assert!(is_valid_api_key("as_live.abc-DEF_~123"));
        assert!(!is_valid_api_key(""));
        assert!(!is_valid_api_key("has space"));
        assert!(!is_valid_api_key(&"a".repeat(513)));
    }

    #[test]
    fn classifies_status() {
        assert_eq!(classify_status(200), None);
        assert_eq!(classify_status(401), Some(ArtifactServerFailure::http("unauthorized", 401)));
        assert_eq!(classify_status(403), Some(ArtifactServerFailure::http("forbidden", 403)));
        assert_eq!(classify_status(404), Some(ArtifactServerFailure::http("notFound", 404)));
        assert_eq!(classify_status(302), Some(ArtifactServerFailure::http("server", 302)));
        assert_eq!(classify_status(503), Some(ArtifactServerFailure::http("server", 503)));
    }

    #[test]
    fn builds_request_urls() {
        assert_eq!(insights_url(DEFAULT_BASE_URL), "http://127.0.0.1:8792/api/v1/insights?window=7d");
        assert_eq!(
            artifact_url(DEFAULT_BASE_URL, "prj a", "art/1"),
            "http://127.0.0.1:8792/api/v1/artifacts/art%2F1?projectId=prj%20a",
        );
    }

    #[test]
    fn rebases_review_url_onto_configured_origin() {
        let body = json!({ "current": { "links": { "review": "http://localhost:8792/review?artifact=a&project=p&version=v&view=focus" } } });
        assert_eq!(
            review_url_from_artifact(DEFAULT_BASE_URL, &body).as_deref(),
            Some("http://127.0.0.1:8792/review?artifact=a&project=p&version=v&view=focus"),
        );
    }

    #[test]
    fn rejects_review_url_outside_review_path() {
        let body = json!({ "current": { "links": { "review": "http://127.0.0.1:8792/api/v1/keys" } } });
        assert_eq!(review_url_from_artifact(DEFAULT_BASE_URL, &body), None);
        let body = json!({ "current": { "links": { "review": "http://127.0.0.1:8792/reviewer" } } });
        assert_eq!(review_url_from_artifact(DEFAULT_BASE_URL, &body), None);
        assert_eq!(review_url_from_artifact(DEFAULT_BASE_URL, &json!({ "current": {} })), None);
    }

    #[test]
    fn sanitizes_window_label() {
        assert_eq!(review_window_label("prj.a", "art/1"), "artifact-review-prj_a-art_1");
    }

    #[test]
    fn detects_loopback() {
        assert!(is_loopback("http://127.0.0.1:8792"));
        assert!(is_loopback("http://localhost:8792"));
        assert!(is_loopback("http://[::1]:8792"));
        assert!(!is_loopback("https://example.com"));
    }

    #[tokio::test]
    async fn closed_port_is_unreachable() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        drop(listener);
        let failure = get_json(&base, &insights_url(&base), "key").await.unwrap_err();
        assert_eq!(failure, ArtifactServerFailure::of("unreachable"));
    }
}
