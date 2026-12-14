//! Minimal OpenAI-compatible Chat Completions adapter (non-streaming).
//!
//! Does not touch SQLite, CredentialStore, or provider config services.
//! Callers supply `base_url`, `model`, `api_key`, and `messages`.

use std::io::Read;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::error::AppError;

/// Default end-to-end request budget (connect + write + read body).
pub const DEFAULT_REQUEST_TIMEOUT: Duration = Duration::from_secs(60);

/// Max bytes accepted from the response body after any decompression.
pub const MAX_RESPONSE_BODY_BYTES: usize = 2 * 1024 * 1024;

/// MVP code defaults — not persisted or exposed in Settings.
const DEFAULT_TEMPERATURE: f64 = 0.2;
const DEFAULT_MAX_TOKENS: u32 = 2048;
/// Agent tool turns often emit large JSON arguments (e.g. knowledge extracts).
/// 2048 commonly truncates mid-tool-call → invalid JSON → AI_PROTOCOL.
const AGENT_TURN_MAX_TOKENS: u32 = 8192;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ChatRole {
    System,
    User,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ChatMessage {
    pub role: ChatRole,
    pub content: String,
}

#[derive(Debug, Clone)]
pub struct ChatCompletionRequest {
    pub base_url: String,
    pub model: String,
    pub api_key: String,
    pub messages: Vec<ChatMessage>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChatCompletionResult {
    pub content: String,
    pub finish_reason: Option<String>,
}

/// Single Chat Completions turn that may include tools (Phase 7-D).
/// Does **not** execute tools or loop. Ask path continues to use [`ChatCompletionRequest`].
///
/// Tool-calling enablement is **not** a field here — it comes from the adapter's
/// trusted [`crate::ai::tool::ProviderToolCapability`] (default: unsupported).
#[derive(Debug, Clone)]
pub struct ChatCompletionTurnRequest {
    pub base_url: String,
    pub model: String,
    pub api_key: String,
    /// OpenAI-shaped message objects (system/user/assistant/tool).
    pub messages: Vec<Value>,
    /// OpenAI `tools` array from `declarations_to_openai_tools`, or None.
    /// Ignored (and rejected) when the adapter capability does not support tools.
    pub tools: Option<Value>,
    /// e.g. `"auto"` / `"none"`; ignored when tools are not sent.
    pub tool_choice: Option<String>,
}

/// Parsed single-turn response. `tool_calls` are requests only — not executed here.
#[derive(Debug, Clone, PartialEq)]
pub struct ChatCompletionTurnResult {
    pub content: Option<String>,
    pub tool_calls: Vec<crate::ai::tool::ToolCall>,
    pub finish_reason: Option<String>,
}

/// Builds `POST {base_url}/v1/chat/completions` without duplicating a trailing `/v1`.
///
/// `base_url` is expected to already satisfy B3-a `normalize_base_url` rules
/// (no trailing `/v1`, no `/chat/completions`, no userinfo). This helper only
/// strips a trailing slash before appending `/v1/chat/completions`.
pub fn chat_completions_url(base_url: &str) -> String {
    let trimmed = base_url.trim_end_matches('/');
    format!("{trimmed}/v1/chat/completions")
}

#[derive(Debug, Clone)]
pub struct ChatCompletionsAdapter {
    timeout: Duration,
    /// When true (default), disables ureq env-proxy probing even if the
    /// `proxy-from-env` feature were enabled later.
    disable_env_proxy: bool,
    /// Trusted tool capability. Default: unsupported. Not taken from request JSON.
    tool_capability: crate::ai::tool::ProviderToolCapability,
}

impl Default for ChatCompletionsAdapter {
    fn default() -> Self {
        Self {
            timeout: DEFAULT_REQUEST_TIMEOUT,
            disable_env_proxy: true,
            tool_capability: crate::ai::tool::ProviderToolCapability::UNSUPPORTED,
        }
    }
}

/// Minimal seam so AIService tests can replace HTTP without a plugin framework.
pub trait ChatCompletionsClient {
    fn complete(&self, request: &ChatCompletionRequest) -> Result<ChatCompletionResult, AppError>;
}

impl ChatCompletionsClient for ChatCompletionsAdapter {
    fn complete(&self, request: &ChatCompletionRequest) -> Result<ChatCompletionResult, AppError> {
        ChatCompletionsAdapter::complete(self, request)
    }
}

impl ChatCompletionsAdapter {
    pub fn new() -> Self {
        Self::default()
    }

    /// Override total request timeout (tests use a short budget).
    pub fn with_timeout(mut self, timeout: Duration) -> Self {
        self.timeout = timeout;
        self
    }

    /// Set trusted tool-calling capability (from Settings / internal wiring only).
    /// Does not infer from model names. Default remains unsupported.
    pub fn with_tool_capability(
        mut self,
        capability: crate::ai::tool::ProviderToolCapability,
    ) -> Self {
        self.tool_capability = capability;
        self
    }

    pub fn tool_capability(&self) -> crate::ai::tool::ProviderToolCapability {
        self.tool_capability
    }

    pub fn complete(
        &self,
        request: &ChatCompletionRequest,
    ) -> Result<ChatCompletionResult, AppError> {
        if request.api_key.trim().is_empty() {
            return Err(AppError::Validation("api_key is required".to_string()));
        }
        if request.model.trim().is_empty() {
            return Err(AppError::Validation("model is required".to_string()));
        }
        if request.messages.is_empty() {
            return Err(AppError::Validation(
                "messages must not be empty".to_string(),
            ));
        }

        let url = chat_completions_url(&request.base_url);
        // Defense: never allow credentials in the request URL.
        if url.contains('@') {
            return Err(AppError::Validation(
                "chat completions URL must not include userinfo".to_string(),
            ));
        }

        let body = json!({
            "model": request.model,
            "messages": request.messages,
            "stream": false,
            "temperature": DEFAULT_TEMPERATURE,
            "max_tokens": DEFAULT_MAX_TOKENS,
        });
        let body_bytes = serde_json::to_vec(&body)
            .map_err(|_| AppError::Internal("failed to serialize chat request".to_string()))?;

        let agent = self.build_agent()?;
        let auth_header = format!("Bearer {}", request.api_key);

        let response = match agent
            .post(&url)
            .set("Authorization", &auth_header)
            .set("Content-Type", "application/json")
            .set("Accept", "application/json")
            .send_bytes(&body_bytes)
        {
            Ok(response) => response,
            Err(ureq::Error::Status(status, response)) => {
                // Drain with the same size cap; never surface the body.
                let _ = read_body_capped(response);
                return Err(map_http_status(status));
            }
            Err(ureq::Error::Transport(transport)) => {
                return Err(map_transport_error(&transport));
            }
        };

        let status = response.status();
        if !(200..300).contains(&status) {
            let _ = read_body_capped(response);
            return Err(map_http_status(status));
        }

        let bytes = read_body_capped(response)?;
        let value: Value = serde_json::from_slice(&bytes).map_err(|_| AppError::AiProtocol)?;
        parse_chat_completion_value(&value)
    }

    /// Single structured turn with optional tools. Does not execute ToolCalls or loop.
    ///
    /// Tool enablement comes from [`Self::tool_capability`] (trusted), not the request.
    /// When tools are unsupported: refuses to send `tools`, and rejects non-empty
    /// response `tool_calls`. When supported: parses + validates calls via `registry`
    /// against the offered tool set (existence + schema). Never dispatches Services.
    pub fn complete_turn(
        &self,
        request: &ChatCompletionTurnRequest,
        registry: &crate::ai::tool::ToolRegistry,
    ) -> Result<ChatCompletionTurnResult, AppError> {
        if request.api_key.trim().is_empty() {
            return Err(AppError::Validation("api_key is required".to_string()));
        }
        if request.model.trim().is_empty() {
            return Err(AppError::Validation("model is required".to_string()));
        }
        if request.messages.is_empty() {
            return Err(AppError::Validation(
                "messages must not be empty".to_string(),
            ));
        }

        let tools_ok = self.tool_capability.supports_tools();
        if request.tools.is_some() && !tools_ok {
            return Err(AppError::Validation(
                "tools were supplied but provider tool capability is unsupported".to_string(),
            ));
        }

        let offered_ids = if tools_ok {
            match &request.tools {
                Some(tools) => crate::ai::tool::offered_tool_ids_from_openai_tools(tools)
                    .map_err(|_| AppError::Validation("invalid tools payload".to_string()))?,
                None => std::collections::HashSet::new(),
            }
        } else {
            std::collections::HashSet::new()
        };

        let url = chat_completions_url(&request.base_url);
        if url.contains('@') {
            return Err(AppError::Validation(
                "chat completions URL must not include userinfo".to_string(),
            ));
        }

        let mut body = json!({
            "model": request.model,
            "messages": request.messages,
            "stream": false,
            "temperature": DEFAULT_TEMPERATURE,
            "max_tokens": AGENT_TURN_MAX_TOKENS,
        });
        // Only attach tools when trusted capability allows it.
        if tools_ok {
            if let Some(tools) = &request.tools {
                body.as_object_mut()
                    .ok_or_else(|| AppError::Internal("chat body must be object".to_string()))?
                    .insert("tools".to_string(), tools.clone());
                if let Some(choice) = &request.tool_choice {
                    body.as_object_mut()
                        .unwrap()
                        .insert("tool_choice".to_string(), Value::String(choice.clone()));
                }
            }
        }

        let body_bytes = serde_json::to_vec(&body)
            .map_err(|_| AppError::Internal("failed to serialize chat turn request".to_string()))?;

        let agent = self.build_agent()?;
        let auth_header = format!("Bearer {}", request.api_key);

        let response = match agent
            .post(&url)
            .set("Authorization", &auth_header)
            .set("Content-Type", "application/json")
            .set("Accept", "application/json")
            .send_bytes(&body_bytes)
        {
            Ok(response) => response,
            Err(ureq::Error::Status(status, response)) => {
                let _ = read_body_capped(response);
                return Err(map_http_status(status));
            }
            Err(ureq::Error::Transport(transport)) => {
                return Err(map_transport_error(&transport));
            }
        };

        let status = response.status();
        if !(200..300).contains(&status) {
            let _ = read_body_capped(response);
            return Err(map_http_status(status));
        }

        let bytes = read_body_capped(response)?;
        let value: Value = serde_json::from_slice(&bytes).map_err(|_| AppError::AiProtocol)?;
        finish_chat_completion_turn(&value, tools_ok, registry, &offered_ids)
    }

    fn build_agent(&self) -> Result<ureq::Agent, AppError> {
        let mut builder = ureq::AgentBuilder::new()
            .timeout(self.timeout)
            .timeout_connect(self.timeout)
            .redirects(0);

        if self.disable_env_proxy {
            builder = builder.try_proxy_from_env(false);
        }

        Ok(builder.build())
    }
}

fn map_http_status(status: u16) -> AppError {
    // Never surface provider response bodies (may contain secrets).
    // Classify by status only so the UI can give actionable guidance.
    match status {
        401 | 403 => AppError::CredentialInvalid,
        400 | 404 => AppError::Validation(
            "AI provider rejected the request (check model id and base URL)".to_string(),
        ),
        429 => AppError::Validation("AI provider rate limit exceeded".to_string()),
        // 3xx with redirects disabled, 5xx, and other non-2xx → generic AI_HTTP.
        _ => AppError::AiHttp,
    }
}

fn map_transport_error(transport: &ureq::Transport) -> AppError {
    // Inspect Display only to classify timeout; never forward it to AppError messages.
    let message = transport.to_string().to_ascii_lowercase();
    if message.contains("timed out") || message.contains("timeout") || message.contains("time out")
    {
        return AppError::AiTimeout;
    }
    AppError::Io("AI network request failed".to_string())
}

/// Read at most `MAX_RESPONSE_BODY_BYTES + 1` bytes from the (possibly
/// decompressed) response reader. Exceeding the cap returns
/// [`AppError::AiResponseTooLarge`] without buffering the full body.
fn read_body_capped(response: ureq::Response) -> Result<Vec<u8>, AppError> {
    // Early reject when Content-Length is present and already over the cap.
    // Still not sufficient alone — chunked / missing length use the bounded read below.
    if let Some(content_length) = response.header("Content-Length") {
        if let Ok(len) = content_length.parse::<usize>() {
            if len > MAX_RESPONSE_BODY_BYTES {
                return Err(AppError::AiResponseTooLarge);
            }
        }
    }

    let mut reader = response
        .into_reader()
        .take((MAX_RESPONSE_BODY_BYTES as u64) + 1);
    let mut buf = Vec::new();
    reader
        .read_to_end(&mut buf)
        .map_err(|_| AppError::Io("AI network request failed".to_string()))?;

    if buf.len() > MAX_RESPONSE_BODY_BYTES {
        return Err(AppError::AiResponseTooLarge);
    }
    Ok(buf)
}

fn parse_chat_completion_value(value: &Value) -> Result<ChatCompletionResult, AppError> {
    let choices = value
        .get("choices")
        .and_then(|c| c.as_array())
        .ok_or(AppError::AiProtocol)?;
    let first = choices.first().ok_or(AppError::AiProtocol)?;
    let message = first.get("message").ok_or(AppError::AiProtocol)?;
    let content_value = message.get("content").ok_or(AppError::AiProtocol)?;
    let content = match content_value {
        Value::String(s) => s.clone(),
        _ => return Err(AppError::AiProtocol),
    };
    let finish_reason = first
        .get("finish_reason")
        .and_then(|v| v.as_str())
        .map(str::to_string);

    Ok(ChatCompletionResult {
        content,
        finish_reason,
    })
}

/// Accept OpenAI string content or text-part arrays used by some compatible providers.
fn message_content_text(content_value: &Value) -> Result<Option<String>, AppError> {
    match content_value {
        Value::Null => Ok(None),
        Value::String(s) if s.is_empty() => Ok(None),
        Value::String(s) => Ok(Some(s.clone())),
        Value::Array(parts) => {
            let mut out = String::new();
            for part in parts {
                match part {
                    Value::String(s) => out.push_str(s),
                    Value::Object(map) => {
                        if let Some(Value::String(s)) = map.get("text") {
                            out.push_str(s);
                        } else if let Some(Value::String(s)) = map.get("content") {
                            out.push_str(s);
                        }
                    }
                    _ => {}
                }
            }
            let trimmed = out.trim();
            if trimmed.is_empty() {
                Ok(None)
            } else {
                Ok(Some(out))
            }
        }
        _ => Err(AppError::AiProtocol),
    }
}

fn parse_chat_completion_turn_value(value: &Value) -> Result<ChatCompletionTurnResult, AppError> {
    let choices = value
        .get("choices")
        .and_then(|c| c.as_array())
        .ok_or(AppError::AiProtocol)?;
    let first = choices.first().ok_or(AppError::AiProtocol)?;
    let message = first.get("message").ok_or(AppError::AiProtocol)?;

    let content = match message.get("content") {
        None => None,
        Some(v) => message_content_text(v)?,
    };

    let tool_calls = crate::ai::tool::tool_calls_from_openai_message(message).map_err(|err| {
        // Keep code stable; surface our own safe ToolError text for the journal/UI.
        log::warn!(
            "agent tool_calls parse failed code={} message={}",
            err.code,
            err.message
        );
        AppError::Validation(format!("tool_calls_protocol:{}", err.message))
    })?;

    let finish_reason = first
        .get("finish_reason")
        .and_then(|v| v.as_str())
        .map(str::to_string);

    Ok(ChatCompletionTurnResult {
        content,
        tool_calls,
        finish_reason,
    })
}

/// Apply capability + registry protocol checks after raw turn parse. No tool execution.
fn finish_chat_completion_turn(
    value: &Value,
    tools_supported: bool,
    registry: &crate::ai::tool::ToolRegistry,
    offered_ids: &std::collections::HashSet<String>,
) -> Result<ChatCompletionTurnResult, AppError> {
    let turn = parse_chat_completion_turn_value(value)?;

    if !tools_supported {
        if !turn.tool_calls.is_empty() {
            // Stable protocol error — do not hand tool_calls to callers.
            return Err(AppError::AiProtocol);
        }
        return Ok(turn);
    }

    registry.validate_turn_tool_calls(offered_ids, &turn.tool_calls).map_err(|err| {
        log::warn!(
            "agent tool_calls validation failed code={} message={}",
            err.code,
            err.message
        );
        AppError::Validation(format!("tool_calls_protocol:{}", err.message))
    })?;

    Ok(turn)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::{Shutdown, TcpListener, TcpStream};
    use std::sync::{Arc, Mutex};
    use std::thread;
    use std::time::Duration;

    const TEST_KEY: &str = "sk-test-secret-key-do-not-leak";

    #[derive(Debug, Default, Clone)]
    struct CapturedRequest {
        method_path: String,
        headers: Vec<(String, String)>,
        body: String,
    }

    struct MockServer {
        addr: String,
        hits: Arc<Mutex<Vec<CapturedRequest>>>,
        _join: Option<thread::JoinHandle<()>>,
    }

    impl MockServer {
        fn spawn<F>(handler: F) -> Self
        where
            F: Fn(CapturedRequest, &mut TcpStream) + Send + Sync + 'static,
        {
            let listener = TcpListener::bind("127.0.0.1:0").expect("bind");
            let addr = listener.local_addr().expect("local_addr");
            let hits = Arc::new(Mutex::new(Vec::new()));
            let hits_thread = Arc::clone(&hits);
            let handler = Arc::new(handler);

            let join = thread::spawn(move || {
                // Accept a small burst of connections for redirect / multi-hit tests.
                for _ in 0..8 {
                    listener.set_nonblocking(false).ok();
                    let Ok((mut stream, _)) = listener.accept() else {
                        break;
                    };
                    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                    let captured = read_http_request(&mut stream);
                    {
                        hits_thread.lock().expect("hits").push(captured.clone());
                    }
                    handler(captured, &mut stream);
                    let _ = stream.shutdown(Shutdown::Both);
                }
            });

            // Give the listener thread a moment.
            thread::sleep(Duration::from_millis(20));

            Self {
                addr: format!("http://{addr}"),
                hits,
                _join: Some(join),
            }
        }

        fn base_url(&self) -> String {
            self.addr.clone()
        }

        fn hit_count(&self) -> usize {
            self.hits.lock().expect("hits").len()
        }

        fn first_request(&self) -> CapturedRequest {
            self.hits.lock().expect("hits")[0].clone()
        }
    }

    fn read_http_request(stream: &mut TcpStream) -> CapturedRequest {
        let mut buf = Vec::new();
        let mut tmp = [0u8; 1024];
        loop {
            let n = match stream.read(&mut tmp) {
                Ok(0) => break,
                Ok(n) => n,
                Err(err)
                    if err.kind() == std::io::ErrorKind::WouldBlock
                        || err.kind() == std::io::ErrorKind::TimedOut =>
                {
                    break;
                }
                Err(_) => break,
            };
            buf.extend_from_slice(&tmp[..n]);
            if let Some(header_end) = find_header_end(&buf) {
                let headers_raw = String::from_utf8_lossy(&buf[..header_end]);
                let mut lines = headers_raw.split("\r\n");
                let method_path = lines.next().unwrap_or("").to_string();
                let mut content_length = 0usize;
                let mut headers = Vec::new();
                for line in lines {
                    if line.is_empty() {
                        continue;
                    }
                    if let Some((name, value)) = line.split_once(':') {
                        let name = name.trim().to_string();
                        let value = value.trim().to_string();
                        if name.eq_ignore_ascii_case("Content-Length") {
                            content_length = value.parse().unwrap_or(0);
                        }
                        headers.push((name, value));
                    }
                }
                let body_start = header_end + 4;
                while buf.len() < body_start + content_length {
                    let n = match stream.read(&mut tmp) {
                        Ok(0) => break,
                        Ok(n) => n,
                        Err(_) => break,
                    };
                    buf.extend_from_slice(&tmp[..n]);
                }
                let body = String::from_utf8_lossy(&buf[body_start..body_start + content_length])
                    .to_string();
                return CapturedRequest {
                    method_path,
                    headers,
                    body,
                };
            }
            if buf.len() > 64 * 1024 {
                break;
            }
        }
        CapturedRequest::default()
    }

    fn find_header_end(buf: &[u8]) -> Option<usize> {
        buf.windows(4).position(|w| w == b"\r\n\r\n")
    }

    fn write_response(stream: &mut TcpStream, status: &str, headers: &[(&str, &str)], body: &str) {
        let mut response = format!("HTTP/1.1 {status}\r\n");
        for (k, v) in headers {
            response.push_str(&format!("{k}: {v}\r\n"));
        }
        if !headers
            .iter()
            .any(|(k, _)| k.eq_ignore_ascii_case("Content-Length"))
        {
            response.push_str(&format!("Content-Length: {}\r\n", body.len()));
        }
        response.push_str("Connection: close\r\n\r\n");
        response.push_str(body);
        let _ = stream.write_all(response.as_bytes());
        let _ = stream.flush();
    }

    fn sample_request(base_url: &str) -> ChatCompletionRequest {
        ChatCompletionRequest {
            base_url: base_url.to_string(),
            model: "gpt-test".to_string(),
            api_key: TEST_KEY.to_string(),
            messages: vec![
                ChatMessage {
                    role: ChatRole::System,
                    content: "You are a test assistant.".to_string(),
                },
                ChatMessage {
                    role: ChatRole::User,
                    content: "Hello?".to_string(),
                },
            ],
        }
    }

    fn ok_json_body(content: &str, finish: &str) -> String {
        json!({
            "id": "chatcmpl-test",
            "choices": [{
                "index": 0,
                "message": { "role": "assistant", "content": content },
                "finish_reason": finish
            }]
        })
        .to_string()
    }

    #[test]
    fn chat_completions_url_strips_trailing_slash_and_appends_v1_path() {
        assert_eq!(
            chat_completions_url("https://api.openai.com"),
            "https://api.openai.com/v1/chat/completions"
        );
        assert_eq!(
            chat_completions_url("https://api.openai.com/"),
            "https://api.openai.com/v1/chat/completions"
        );
        assert_eq!(
            chat_completions_url("https://gateway.example.com/openai"),
            "https://gateway.example.com/openai/v1/chat/completions"
        );
        assert_eq!(
            chat_completions_url("http://127.0.0.1:8080/prefix/"),
            "http://127.0.0.1:8080/prefix/v1/chat/completions"
        );
    }

    #[test]
    fn complete_sends_expected_request_shape() {
        let server = MockServer::spawn(|_req, stream| {
            write_response(
                stream,
                "200 OK",
                &[("Content-Type", "application/json")],
                &ok_json_body("hi", "stop"),
            );
        });

        let result = ChatCompletionsAdapter::new()
            .with_timeout(Duration::from_secs(5))
            .complete(&sample_request(&server.base_url()))
            .expect("ok");

        assert_eq!(result.content, "hi");
        assert_eq!(result.finish_reason.as_deref(), Some("stop"));

        let captured = server.first_request();
        assert!(
            captured
                .method_path
                .starts_with("POST /v1/chat/completions"),
            "path was {}",
            captured.method_path
        );
        assert!(
            !captured.method_path.contains(TEST_KEY),
            "API key must not appear in request line"
        );

        let auth = captured
            .headers
            .iter()
            .find(|(k, _)| k.eq_ignore_ascii_case("Authorization"))
            .map(|(_, v)| v.as_str());
        assert_eq!(auth, Some(format!("Bearer {TEST_KEY}").as_str()));

        let body: Value = serde_json::from_str(&captured.body).expect("json body");
        assert_eq!(body["model"], "gpt-test");
        assert_eq!(body["stream"], false);
        assert_eq!(body["messages"][0]["role"], "system");
        assert_eq!(body["messages"][1]["role"], "user");
        assert!(body.get("temperature").is_some());
        assert!(body.get("max_tokens").is_some());
    }

    #[test]
    fn complete_with_path_prefix_base_url() {
        let server = MockServer::spawn(|req, stream| {
            assert!(
                req.method_path
                    .starts_with("POST /openai/v1/chat/completions"),
                "got {}",
                req.method_path
            );
            write_response(
                stream,
                "200 OK",
                &[("Content-Type", "application/json")],
                &ok_json_body("prefixed", "stop"),
            );
        });

        let base = format!("{}/openai", server.base_url());
        let result = ChatCompletionsAdapter::new()
            .with_timeout(Duration::from_secs(5))
            .complete(&sample_request(&base))
            .expect("ok");
        assert_eq!(result.content, "prefixed");
    }

    #[test]
    fn http_error_statuses_map_without_leaking_body_or_key() {
        let cases = [
            ("400 Bad Request", "VALIDATION"),
            ("401 Unauthorized", "CREDENTIAL_INVALID"),
            ("429 Too Many Requests", "VALIDATION"),
            ("500 Internal Server Error", "AI_HTTP"),
        ];
        for (status, expected_code) in cases {
            let leak_body = format!(
                r#"{{"error":{{"message":"secret {TEST_KEY} bearer leak","type":"invalid_request_error"}}}}"#
            );
            let server = MockServer::spawn(move |_req, stream| {
                write_response(
                    stream,
                    status,
                    &[("Content-Type", "application/json")],
                    &leak_body,
                );
            });

            let err = ChatCompletionsAdapter::new()
                .with_timeout(Duration::from_secs(5))
                .complete(&sample_request(&server.base_url()))
                .expect_err("http error");

            let message = err.to_string();
            assert!(!message.contains(TEST_KEY), "leaked key in {message}");
            assert!(
                !message.to_ascii_lowercase().contains("bearer"),
                "leaked bearer"
            );
            assert!(!message.contains("invalid_request_error"));
            assert_eq!(CommandError::from(err).code, expected_code);
        }
    }

    use crate::error::CommandError;

    #[test]
    fn protocol_errors_for_malformed_payloads() {
        let cases = [
            "not-json",
            r#"{"choices":[]}"#,
            r#"{"choices":[{}]}"#,
            r#"{"choices":[{"message":{}}]}"#,
            r#"{"choices":[{"message":{"content":null}}]}"#,
            r#"{"choices":[{"message":{"content":123}}]}"#,
        ];

        for body in cases {
            let body_owned = body.to_string();
            let server = MockServer::spawn(move |_req, stream| {
                write_response(
                    stream,
                    "200 OK",
                    &[("Content-Type", "application/json")],
                    &body_owned,
                );
            });
            let err = ChatCompletionsAdapter::new()
                .with_timeout(Duration::from_secs(5))
                .complete(&sample_request(&server.base_url()))
                .expect_err("protocol");
            assert!(
                matches!(err, AppError::AiProtocol),
                "body={body} err={err:?}"
            );
            assert_eq!(CommandError::from(err).code, "AI_PROTOCOL");
        }
    }

    #[test]
    fn redirects_are_not_followed_and_target_never_sees_auth() {
        for code in ["301", "302", "307", "308"] {
            let target_hits = Arc::new(Mutex::new(0u32));
            let target_hits_clone = Arc::clone(&target_hits);
            let target = MockServer::spawn(move |req, stream| {
                *target_hits_clone.lock().expect("lock") += 1;
                assert!(
                    !req.headers
                        .iter()
                        .any(|(k, v)| k.eq_ignore_ascii_case("Authorization")
                            || v.contains(TEST_KEY)),
                    "redirect target must not receive Authorization"
                );
                write_response(
                    stream,
                    "200 OK",
                    &[("Content-Type", "application/json")],
                    "{}",
                );
            });

            let location = format!("{}/v1/chat/completions", target.base_url());
            let code_owned = code.to_string();
            let primary = MockServer::spawn(move |_req, stream| {
                write_response(
                    stream,
                    &format!("{code_owned} Redirect"),
                    &[("Location", location.as_str())],
                    "",
                );
            });

            let err = ChatCompletionsAdapter::new()
                .with_timeout(Duration::from_secs(5))
                .complete(&sample_request(&primary.base_url()))
                .expect_err("redirect");
            assert!(matches!(err, AppError::AiHttp));
            assert_eq!(primary.hit_count(), 1);
            assert_eq!(
                *target_hits.lock().expect("lock"),
                0,
                "redirect target should receive zero requests for {code}"
            );
        }
    }

    #[test]
    fn content_length_over_limit_rejected() {
        let server = MockServer::spawn(|_req, stream| {
            let oversized = MAX_RESPONSE_BODY_BYTES + 16;
            let header = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {oversized}\r\nConnection: close\r\n\r\n"
            );
            let _ = stream.write_all(header.as_bytes());
            // Send a little data then stop — client should fail on Content-Length check
            // or bounded read without needing the full payload.
            let chunk = vec![b'a'; 1024];
            let _ = stream.write_all(&chunk);
        });

        let err = ChatCompletionsAdapter::new()
            .with_timeout(Duration::from_secs(5))
            .complete(&sample_request(&server.base_url()))
            .expect_err("too large");
        assert!(matches!(err, AppError::AiResponseTooLarge));
        assert_eq!(CommandError::from(err).code, "AI_RESPONSE_TOO_LARGE");
    }

    #[test]
    fn chunked_body_over_limit_without_content_length() {
        let server = MockServer::spawn(|_req, stream| {
            let header = "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n";
            let _ = stream.write_all(header.as_bytes());
            // Emit enough chunked data to exceed 2 MiB after decode.
            let chunk = vec![b'x'; 64 * 1024];
            let chunk_hex = format!("{:x}\r\n", chunk.len());
            for _ in 0..40 {
                // 40 * 64KiB = 2.5 MiB
                let _ = stream.write_all(chunk_hex.as_bytes());
                let _ = stream.write_all(&chunk);
                let _ = stream.write_all(b"\r\n");
            }
            let _ = stream.write_all(b"0\r\n\r\n");
        });

        let err = ChatCompletionsAdapter::new()
            .with_timeout(Duration::from_secs(10))
            .complete(&sample_request(&server.base_url()))
            .expect_err("chunked too large");
        assert!(matches!(err, AppError::AiResponseTooLarge), "got {err:?}");
    }

    #[test]
    fn slow_response_hits_total_timeout() {
        let server = MockServer::spawn(|_req, stream| {
            let header = "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 20\r\nConnection: close\r\n\r\n";
            let _ = stream.write_all(header.as_bytes());
            let _ = stream.flush();
            // Drip forever slower than the client budget.
            for _ in 0..30 {
                thread::sleep(Duration::from_millis(200));
                if stream.write_all(b"a").is_err() {
                    break;
                }
                let _ = stream.flush();
            }
        });

        let started = std::time::Instant::now();
        let err = ChatCompletionsAdapter::new()
            .with_timeout(Duration::from_millis(500))
            .complete(&sample_request(&server.base_url()))
            .expect_err("timeout");
        let elapsed = started.elapsed();

        assert!(
            matches!(err, AppError::AiTimeout | AppError::Io(_)),
            "expected timeout-ish error, got {err:?}"
        );
        // Must not wait anywhere near a wall-clock minute when budget is 500ms.
        assert!(
            elapsed < Duration::from_secs(5),
            "elapsed {elapsed:?} too long for 500ms budget"
        );

        let message = err.to_string();
        assert!(!message.contains(TEST_KEY));
        assert!(!message.to_ascii_lowercase().contains("bearer"));
    }

    #[test]
    fn error_codes_map_for_command_layer() {
        assert_eq!(CommandError::from(AppError::AiTimeout).code, "AI_TIMEOUT");
        assert_eq!(CommandError::from(AppError::AiHttp).code, "AI_HTTP");
        assert_eq!(CommandError::from(AppError::AiProtocol).code, "AI_PROTOCOL");
        assert_eq!(
            CommandError::from(AppError::AiResponseTooLarge).code,
            "AI_RESPONSE_TOO_LARGE"
        );
    }

    #[test]
    fn adapter_builds_agent_with_env_proxy_disabled() {
        // Construction must succeed; try_proxy_from_env(false) is applied in build_agent.
        // ureq's `proxy-from-env` Cargo feature is also left off in Cargo.toml.
        let agent = ChatCompletionsAdapter::new()
            .build_agent()
            .expect("agent builds");
        let _ = agent;
    }

    fn turn_request(base_url: &str, tools: Option<Value>) -> ChatCompletionTurnRequest {
        let tool_choice = tools.as_ref().map(|_| "auto".into());
        ChatCompletionTurnRequest {
            base_url: base_url.into(),
            model: "test-model".into(),
            api_key: TEST_KEY.into(),
            messages: vec![json!({"role":"user","content":"hi"})],
            tools,
            tool_choice,
        }
    }

    fn list_projects_tools() -> Value {
        let reg = crate::ai::tool::build_default_safe_registry();
        let decls: Vec<_> = reg
            .provider_callable_declarations()
            .into_iter()
            .filter(|d| d.id.as_str() == "list_projects")
            .collect();
        crate::ai::tool::declarations_to_openai_tools(&decls)
    }

    #[test]
    fn adapter_defaults_to_tools_unsupported() {
        assert!(!ChatCompletionsAdapter::new().tool_capability().supports_tools());
    }

    #[test]
    fn parse_turn_fixture_with_tool_calls_no_http() {
        let fixture = json!({
            "choices": [{
                "finish_reason": "tool_calls",
                "message": {
                    "role": "assistant",
                    "content": null,
                    "tool_calls": [{
                        "id": "call_abc",
                        "type": "function",
                        "function": {
                            "name": "list_projects",
                            "arguments": "{}"
                        }
                    }]
                }
            }]
        });
        let turn = parse_chat_completion_turn_value(&fixture).expect("turn");
        assert!(turn.content.is_none());
        assert_eq!(turn.tool_calls.len(), 1);
        assert_eq!(turn.tool_calls[0].tool_id.as_str(), "list_projects");
        assert_eq!(turn.finish_reason.as_deref(), Some("tool_calls"));
    }

    #[test]
    fn parse_turn_accepts_content_text_parts_array() {
        let fixture = json!({
            "choices": [{
                "finish_reason": "stop",
                "message": {
                    "role": "assistant",
                    "content": [
                        {"type": "text", "text": "Hello "},
                        {"type": "text", "text": "world"}
                    ]
                }
            }]
        });
        let turn = parse_chat_completion_turn_value(&fixture).expect("turn");
        assert_eq!(turn.content.as_deref(), Some("Hello world"));
        assert!(turn.tool_calls.is_empty());
    }

    #[test]
    fn complete_turn_rejects_tools_payload_when_capability_unsupported() {
        let reg = crate::ai::tool::build_default_safe_registry();
        // Default adapter: unsupported. Request cannot enable tools by itself.
        let err = ChatCompletionsAdapter::new()
            .complete_turn(&turn_request("https://example.invalid", Some(json!([]))), &reg)
            .expect_err("capability");
        assert!(matches!(err, AppError::Validation(_)));
    }

    #[test]
    fn complete_turn_unsupported_does_not_send_tools_field() {
        let reg = crate::ai::tool::build_default_safe_registry();
        let server = MockServer::spawn(|_req, stream| {
            write_response(
                stream,
                "200 OK",
                &[("Content-Type", "application/json")],
                r#"{"choices":[{"finish_reason":"stop","message":{"role":"assistant","content":"ok"}}]}"#,
            );
        });
        // tools: None — allowed when unsupported; body must omit tools.
        let result = ChatCompletionsAdapter::new()
            .complete_turn(&turn_request(&server.base_url(), None), &reg)
            .expect("turn");
        assert_eq!(result.content.as_deref(), Some("ok"));
        assert!(result.tool_calls.is_empty());
        assert_eq!(server.hit_count(), 1);
        let body: Value = serde_json::from_str(&server.first_request().body).expect("body json");
        assert!(body.get("tools").is_none());
    }

    #[test]
    fn complete_turn_unsupported_rejects_nonempty_tool_calls_response() {
        let reg = crate::ai::tool::build_default_safe_registry();
        let server = MockServer::spawn(|_req, stream| {
            write_response(
                stream,
                "200 OK",
                &[("Content-Type", "application/json")],
                r#"{"choices":[{"finish_reason":"tool_calls","message":{"role":"assistant","content":null,"tool_calls":[{"id":"c1","type":"function","function":{"name":"list_projects","arguments":"{}"}}]}}]}"#,
            );
        });
        let err = ChatCompletionsAdapter::new()
            .complete_turn(&turn_request(&server.base_url(), None), &reg)
            .expect_err("unexpected tool_calls");
        assert!(matches!(err, AppError::AiProtocol));
    }

    #[test]
    fn complete_turn_supported_parses_and_validates_tool_calls() {
        let reg = crate::ai::tool::build_default_safe_registry();
        let tools = list_projects_tools();
        let server = MockServer::spawn(|_req, stream| {
            write_response(
                stream,
                "200 OK",
                &[("Content-Type", "application/json")],
                r#"{"choices":[{"finish_reason":"tool_calls","message":{"role":"assistant","content":null,"tool_calls":[{"id":"c1","type":"function","function":{"name":"list_projects","arguments":"{}"}}]}}]}"#,
            );
        });
        let turn = ChatCompletionsAdapter::new()
            .with_tool_capability(crate::ai::tool::ProviderToolCapability::SUPPORTED)
            .complete_turn(&turn_request(&server.base_url(), Some(tools)), &reg)
            .expect("supported turn");
        assert_eq!(turn.tool_calls.len(), 1);
        assert_eq!(turn.tool_calls[0].tool_id.as_str(), "list_projects");
        let body: Value = serde_json::from_str(&server.first_request().body).expect("body");
        assert!(body.get("tools").is_some());
    }

    #[test]
    fn complete_turn_supported_rejects_unknown_tool_id() {
        let reg = crate::ai::tool::build_default_safe_registry();
        let tools = list_projects_tools();
        let server = MockServer::spawn(|_req, stream| {
            write_response(
                stream,
                "200 OK",
                &[("Content-Type", "application/json")],
                r#"{"choices":[{"finish_reason":"tool_calls","message":{"role":"assistant","content":null,"tool_calls":[{"id":"c1","type":"function","function":{"name":"not_a_real_tool","arguments":"{}"}}]}}]}"#,
            );
        });
        let err = ChatCompletionsAdapter::new()
            .with_tool_capability(crate::ai::tool::ProviderToolCapability::SUPPORTED)
            .complete_turn(&turn_request(&server.base_url(), Some(tools)), &reg)
            .expect_err("unknown tool");
        assert!(
            matches!(err, AppError::Validation(msg) if msg.starts_with("tool_calls_protocol:"))
        );
    }

    #[test]
    fn complete_turn_supported_rejects_schema_mismatch() {
        let reg = crate::ai::tool::build_default_safe_registry();
        let tools = list_projects_tools();
        let server = MockServer::spawn(|_req, stream| {
            write_response(
                stream,
                "200 OK",
                &[("Content-Type", "application/json")],
                r#"{"choices":[{"finish_reason":"tool_calls","message":{"role":"assistant","content":null,"tool_calls":[{"id":"c1","type":"function","function":{"name":"list_projects","arguments":"{\"include_archived\":\"nope\"}"}}]}}]}"#,
            );
        });
        let err = ChatCompletionsAdapter::new()
            .with_tool_capability(crate::ai::tool::ProviderToolCapability::SUPPORTED)
            .complete_turn(&turn_request(&server.base_url(), Some(tools)), &reg)
            .expect_err("schema");
        assert!(
            matches!(err, AppError::Validation(msg) if msg.starts_with("tool_calls_protocol:"))
        );
    }

    #[test]
    fn finish_turn_rejects_duplicate_call_id_via_parse() {
        let reg = crate::ai::tool::build_default_safe_registry();
        let fixture = json!({
            "choices": [{
                "finish_reason": "tool_calls",
                "message": {
                    "role": "assistant",
                    "content": null,
                    "tool_calls": [
                        {"id":"dup","type":"function","function":{"name":"list_projects","arguments":"{}"}},
                        {"id":"dup","type":"function","function":{"name":"list_projects","arguments":"{}"}}
                    ]
                }
            }]
        });
        let offered = std::collections::HashSet::from(["list_projects".to_string()]);
        let err = finish_chat_completion_turn(&fixture, true, &reg, &offered).expect_err("dup");
        assert!(
            matches!(err, AppError::Validation(msg) if msg.starts_with("tool_calls_protocol:"))
        );
    }
}
