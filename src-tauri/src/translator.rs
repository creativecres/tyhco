use serde::Serialize;
use serde_json::json;
use std::process::Command;
use std::time::Duration;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TranslatorStatus {
    pub available: bool,
    pub provider: String,
    pub endpoint: String,
    pub languages: Vec<String>,
    pub message: String,
}

fn short_agent() -> ureq::Agent {
    ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_millis(1600)))
        .build()
        .new_agent()
}

fn translate_agent() -> ureq::Agent {
    ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(20)))
        .build()
        .new_agent()
}

fn normalize_base(endpoint: &str) -> String {
    endpoint.trim().trim_end_matches('/').to_string()
}

pub fn check_status(provider: &str, endpoint: &str) -> TranslatorStatus {
    let clean_provider = provider.trim().to_ascii_lowercase();
    let base = normalize_base(endpoint);

    if clean_provider == "argos-cli" {
        match Command::new("argos-translate").arg("--help").output() {
            Ok(out) if out.status.success() => TranslatorStatus {
                available: true,
                provider: provider.to_string(),
                endpoint: "argos-translate CLI".to_string(),
                languages: vec!["es".into(), "en".into()],
                message: "Argos Translate CLI detectado en el sistema.".into(),
            },
            _ => TranslatorStatus {
                available: false,
                provider: provider.to_string(),
                endpoint: "argos-translate CLI".to_string(),
                languages: Vec::new(),
                message: "argos-translate no está instalado en PATH. Instala `argostranslate` o inicia un servidor LibreTranslate/Opus-MT local.".into(),
            },
        }
    } else if clean_provider == "madlad-openai" {
        let models_url = format!("{base}/v1/models");
        match short_agent().get(&models_url).call() {
            Ok(mut resp) if resp.status().is_success() => {
                let _ = resp.body_mut().read_to_string();
                TranslatorStatus {
                    available: true,
                    provider: provider.to_string(),
                    endpoint: base,
                    languages: vec![
                        "es".into(),
                        "en".into(),
                        "fr".into(),
                        "pt".into(),
                        "de".into(),
                        "it".into(),
                    ],
                    message: "Endpoint local compatible (MADLAD-400 / OpenAI-compatible) activo."
                        .into(),
                }
            }
            Ok(resp) => TranslatorStatus {
                available: false,
                provider: provider.to_string(),
                endpoint: base,
                languages: Vec::new(),
                message: format!("El servicio local respondió con HTTP {}.", resp.status()),
            },
            Err(err) => TranslatorStatus {
                available: false,
                provider: provider.to_string(),
                endpoint: base,
                languages: Vec::new(),
                message: format!(
                    "Motor local inactivo ({err}). Puedes seguir editando con normalidad."
                ),
            },
        }
    } else {
        let langs_url = format!("{base}/languages");
        let agent = short_agent();
        if let Ok(mut resp) = agent.get(&langs_url).call()
            && resp.status().is_success()
            && let Ok(text) = resp.body_mut().read_to_string()
            && let Ok(val) = serde_json::from_str::<serde_json::Value>(&text)
            && let Some(arr) = val.as_array()
        {
            let languages: Vec<String> = arr
                .iter()
                .filter_map(|item| {
                    item.get("code")
                        .and_then(|c| c.as_str())
                        .map(str::to_string)
                })
                .collect();
            return TranslatorStatus {
                available: true,
                provider: provider.to_string(),
                endpoint: base,
                languages,
                message: "Motor local de traducción activo.".into(),
            };
        }

        let health_url = format!("{base}/health");
        if let Ok(resp) = agent.get(&health_url).call()
            && resp.status().is_success()
        {
            return TranslatorStatus {
                available: true,
                provider: provider.to_string(),
                endpoint: base,
                languages: Vec::new(),
                message: "Servicio local de traducción activo (/health OK).".into(),
            };
        }

        TranslatorStatus {
            available: false,
            provider: provider.to_string(),
            endpoint: base,
            languages: Vec::new(),
            message: "Motor local no detectado. Inicia LibreTranslate / Argos / Opus-MT en localhost para traducir offline.".into(),
        }
    }
}

pub fn translate_text(
    provider: &str,
    endpoint: &str,
    text: &str,
    source: &str,
    target: &str,
) -> Result<String, String> {
    if text.trim().is_empty() {
        return Ok(String::new());
    }
    let clean_provider = provider.trim().to_ascii_lowercase();
    let base = normalize_base(endpoint);

    if clean_provider == "argos-cli" {
        let out = Command::new("argos-translate")
            .arg("--from-lang")
            .arg(source)
            .arg("--to-lang")
            .arg(target)
            .arg(text)
            .output()
            .map_err(|e| format!("No se pudo ejecutar `argos-translate`: {e}"))?;
        if !out.status.success() {
            let stderr = String::from_utf8_lossy(&out.stderr);
            return Err(format!(
                "Argos Translate falló (verifica que el paquete {source}→{target} esté instalado): {stderr}"
            ));
        }
        return Ok(String::from_utf8_lossy(&out.stdout).trim().to_string());
    }

    if clean_provider == "madlad-openai" {
        let url = format!("{base}/v1/chat/completions");
        let payload = json!({
            "model": "madlad-400",
            "temperature": 0.1,
            "messages": [
                {
                    "role": "system",
                    "content": format!("Translate faithfully from {source} to {target}. Return only the translated text without commentary.")
                },
                {
                    "role": "user",
                    "content": text
                }
            ]
        });
        let body_str = serde_json::to_string(&payload).map_err(|e| e.to_string())?;
        let mut resp = translate_agent()
            .post(&url)
            .header("Content-Type", "application/json")
            .send(&body_str)
            .map_err(|e| format!("No se pudo conectar con MADLAD-400 local en {url}: {e}"))?;
        let raw = resp
            .body_mut()
            .read_to_string()
            .map_err(|e| e.to_string())?;
        let parsed: serde_json::Value = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
        let translated = parsed
            .pointer("/choices/0/message/content")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "Respuesta inesperada del servidor MADLAD-400 local.".to_string())?;
        return Ok(translated.trim().to_string());
    }

    let url = format!("{base}/translate");
    let payload = json!({
        "q": text,
        "source": source,
        "target": target,
        "format": "text"
    });
    let body_str = serde_json::to_string(&payload).map_err(|e| e.to_string())?;
    let mut resp = translate_agent()
        .post(&url)
        .header("Content-Type", "application/json")
        .send(&body_str)
        .map_err(|e| format!("No se pudo conectar con el traductor local en {url}: {e}"))?;
    let raw = resp
        .body_mut()
        .read_to_string()
        .map_err(|e| e.to_string())?;
    let parsed: serde_json::Value = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
    if let Some(err_msg) = parsed.get("error").and_then(|v| v.as_str()) {
        return Err(format!(
            "El motor local devolvió un error ({source}→{target}): {err_msg}"
        ));
    }
    let translated = parsed
        .get("translatedText")
        .or_else(|| parsed.get("translation"))
        .or_else(|| parsed.get("text"))
        .and_then(|v| v.as_str())
        .ok_or_else(|| "Respuesta sin campo `translatedText` del servidor local.".to_string())?;
    Ok(translated.to_string())
}
