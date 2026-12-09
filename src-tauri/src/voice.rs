use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use directories::ProjectDirs;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::Duration;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WhisperModelEntry {
    pub id: String,
    pub label: String,
    pub size_mb: u32,
    pub installed: bool,
    pub path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceStatus {
    pub has_mic: bool,
    pub mic_name: Option<String>,
    pub models_dir: String,
    pub native_whisper_compiled: bool,
    pub whisper_cli_found: bool,
    pub whisper_cli_path: Option<String>,
    pub recording: bool,
    pub models: Vec<WhisperModelEntry>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceTranscriptResult {
    pub text: String,
    pub engine: String,
    pub wav_path: Option<String>,
    pub duration_ms: u64,
    pub needs_model: bool,
    pub needs_binary: bool,
}

struct ActiveRecording {
    stop_flag: Arc<AtomicBool>,
    samples: Arc<Mutex<Vec<f32>>>,
    sample_rate: Arc<Mutex<u32>>,
    error: Arc<Mutex<Option<String>>>,
    handle: JoinHandle<()>,
}

pub struct VoiceRecorderState {
    active: Mutex<Option<ActiveRecording>>,
}

impl Default for VoiceRecorderState {
    fn default() -> Self {
        Self {
            active: Mutex::new(None),
        }
    }
}

fn models_dir() -> Result<PathBuf, String> {
    let dir = ProjectDirs::from("es", "CreativeCR", "Tyhco")
        .map(|d| d.data_local_dir().join("models").join("whisper"))
        .unwrap_or_else(|| std::env::temp_dir().join("tyhco-whisper-models"));
    fs::create_dir_all(&dir)
        .map_err(|e| format!("No se pudo preparar directorio de modelos: {e}"))?;
    Ok(dir)
}

fn known_models() -> [(&'static str, &'static str, &'static str, u32, &'static str); 3] {
    [
        (
            "tiny",
            "Whisper Tiny (rápido · ~75 MB)",
            "ggml-tiny.bin",
            75,
            "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin",
        ),
        (
            "base",
            "Whisper Base (equilibrado · ~142 MB)",
            "ggml-base.bin",
            142,
            "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin",
        ),
        (
            "small",
            "Whisper Small (alta precisión · ~466 MB)",
            "ggml-small.bin",
            466,
            "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin",
        ),
    ]
}

fn find_whisper_cli(dir: &Path) -> Option<PathBuf> {
    let candidates = [
        dir.join("whisper-cli.exe"),
        dir.join("whisper-cli"),
        dir.join("main.exe"),
        dir.join("whisper.exe"),
    ];
    for c in candidates {
        if c.is_file() {
            return Some(c);
        }
    }
    for bin in ["whisper-cli", "whisper-cli.exe"] {
        if Command::new(bin).arg("--help").output().is_ok() {
            return Some(PathBuf::from(bin));
        }
    }
    None
}

pub fn list_models(state: &VoiceRecorderState) -> Result<VoiceStatus, String> {
    let dir = models_dir()?;
    let host = cpal::default_host();
    let mic = host.default_input_device();
    let mic_name = mic.as_ref().and_then(|d| d.name().ok());
    let has_mic = mic.is_some();
    let cli = find_whisper_cli(&dir);
    let recording = state.active.lock().map(|g| g.is_some()).unwrap_or(false);

    let models = known_models()
        .iter()
        .map(|(id, label, filename, size_mb, _url)| {
            let path = dir.join(filename);
            WhisperModelEntry {
                id: (*id).to_string(),
                label: (*label).to_string(),
                size_mb: *size_mb,
                installed: path.is_file()
                    && path
                        .metadata()
                        .map(|m| m.len() > 1_000_000)
                        .unwrap_or(false),
                path: path.to_string_lossy().to_string(),
            }
        })
        .collect();

    Ok(VoiceStatus {
        has_mic,
        mic_name,
        models_dir: dir.to_string_lossy().to_string(),
        native_whisper_compiled: cfg!(feature = "native-whisper"),
        whisper_cli_found: cli.is_some(),
        whisper_cli_path: cli.map(|p| p.to_string_lossy().to_string()),
        recording,
        models,
    })
}

pub fn download_model(model_id: &str) -> Result<String, String> {
    let (_, _, filename, _, url) = known_models()
        .into_iter()
        .find(|(id, ..)| *id == model_id)
        .ok_or_else(|| format!("Modelo Whisper desconocido: {model_id}"))?;

    let dir = models_dir()?;
    let target = dir.join(filename);
    if target.is_file()
        && target
            .metadata()
            .map(|m| m.len() > 1_000_000)
            .unwrap_or(false)
    {
        return Ok(target.to_string_lossy().to_string());
    }

    let part = dir.join(format!("{filename}.part"));
    let agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(600)))
        .build()
        .new_agent();
    let mut resp = agent
        .get(url)
        .call()
        .map_err(|e| format!("No se pudo descargar el modelo {model_id}: {e}"))?;

    let mut reader = resp.body_mut().as_reader();
    let mut file =
        fs::File::create(&part).map_err(|e| format!("No se pudo crear archivo de modelo: {e}"))?;
    std::io::copy(&mut reader, &mut file)
        .map_err(|e| format!("Error guardando el modelo {model_id}: {e}"))?;
    drop(file);

    if target.exists() {
        let _ = fs::remove_file(&target);
    }
    fs::rename(&part, &target)
        .map_err(|e| format!("No se pudo finalizar descarga del modelo: {e}"))?;

    Ok(target.to_string_lossy().to_string())
}

pub fn start_recording(state: &VoiceRecorderState) -> Result<(), String> {
    let mut guard = state
        .active
        .lock()
        .map_err(|_| "Estado de grabación bloqueado".to_string())?;
    if guard.is_some() {
        return Err("Ya hay un dictado en curso.".to_string());
    }

    let host = cpal::default_host();
    if host.default_input_device().is_none() {
        return Err("No se detectó ningún micrófono en el sistema.".to_string());
    }

    let stop_flag = Arc::new(AtomicBool::new(false));
    let samples = Arc::new(Mutex::new(Vec::<f32>::with_capacity(16000 * 15)));
    let sample_rate = Arc::new(Mutex::new(16000u32));
    let error = Arc::new(Mutex::new(None::<String>));

    let stop_c = Arc::clone(&stop_flag);
    let samples_c = Arc::clone(&samples);
    let rate_c = Arc::clone(&sample_rate);
    let err_c = Arc::clone(&error);

    let handle = std::thread::spawn(move || {
        let host = cpal::default_host();
        let Some(device) = host.default_input_device() else {
            if let Ok(mut e) = err_c.lock() {
                *e = Some("Sin micrófono disponible".into());
            }
            return;
        };
        let supported = match device.default_input_config() {
            Ok(cfg) => cfg,
            Err(e) => {
                if let Ok(mut err) = err_c.lock() {
                    *err = Some(format!("No se pudo leer configuración de audio: {e}"));
                }
                return;
            }
        };

        let channels = supported.channels().max(1) as usize;
        if let Ok(mut r) = rate_c.lock() {
            *r = supported.sample_rate().0;
        }
        let sample_format = supported.sample_format();
        let config: cpal::StreamConfig = supported.into();

        let err_cb = {
            let err_c = Arc::clone(&err_c);
            move |e: cpal::StreamError| {
                if let Ok(mut g) = err_c.lock() {
                    *g = Some(format!("Error en flujo de micrófono: {e}"));
                }
            }
        };

        let stream_res = match sample_format {
            cpal::SampleFormat::F32 => {
                let buf = Arc::clone(&samples_c);
                device.build_input_stream(
                    &config,
                    move |data: &[f32], _| {
                        if let Ok(mut out) = buf.lock() {
                            for frame in data.chunks(channels) {
                                let mono = frame.iter().copied().sum::<f32>() / channels as f32;
                                out.push(mono);
                            }
                        }
                    },
                    err_cb,
                    None,
                )
            }
            cpal::SampleFormat::I16 => {
                let buf = Arc::clone(&samples_c);
                device.build_input_stream(
                    &config,
                    move |data: &[i16], _| {
                        if let Ok(mut out) = buf.lock() {
                            for frame in data.chunks(channels) {
                                let mono = frame
                                    .iter()
                                    .map(|&s| f32::from(s) / f32::from(i16::MAX))
                                    .sum::<f32>()
                                    / channels as f32;
                                out.push(mono);
                            }
                        }
                    },
                    err_cb,
                    None,
                )
            }
            cpal::SampleFormat::U16 => {
                let buf = Arc::clone(&samples_c);
                device.build_input_stream(
                    &config,
                    move |data: &[u16], _| {
                        if let Ok(mut out) = buf.lock() {
                            for frame in data.chunks(channels) {
                                let mono = frame
                                    .iter()
                                    .map(|&s| (f32::from(s) - 32768.0) / 32768.0)
                                    .sum::<f32>()
                                    / channels as f32;
                                out.push(mono);
                            }
                        }
                    },
                    err_cb,
                    None,
                )
            }
            other => {
                if let Ok(mut err) = err_c.lock() {
                    *err = Some(format!("Formato de muestra no soportado: {other:?}"));
                }
                return;
            }
        };

        let stream = match stream_res {
            Ok(s) => s,
            Err(e) => {
                if let Ok(mut err) = err_c.lock() {
                    *err = Some(format!("No se pudo iniciar la captura de micrófono: {e}"));
                }
                return;
            }
        };

        if let Err(e) = stream.play() {
            if let Ok(mut err) = err_c.lock() {
                *err = Some(format!("Error iniciando stream de micrófono: {e}"));
            }
            return;
        }

        while !stop_c.load(Ordering::Relaxed) {
            std::thread::sleep(Duration::from_millis(35));
        }
        drop(stream);
    });

    *guard = Some(ActiveRecording {
        stop_flag,
        samples,
        sample_rate,
        error,
        handle,
    });
    Ok(())
}

fn resample_linear(input: &[f32], from_rate: u32, to_rate: u32) -> Vec<f32> {
    if input.is_empty() || from_rate == to_rate || from_rate == 0 {
        return input.to_vec();
    }
    let ratio = f64::from(from_rate) / f64::from(to_rate);
    let out_len = ((input.len() as f64) / ratio).round().max(1.0) as usize;
    let mut out = Vec::with_capacity(out_len);
    for i in 0..out_len {
        let src_pos = (i as f64) * ratio;
        let idx = (src_pos.floor() as usize).min(input.len() - 1);
        let next = (idx + 1).min(input.len() - 1);
        let frac = (src_pos - idx as f64) as f32;
        out.push(input[idx] * (1.0 - frac) + input[next] * frac);
    }
    out
}

pub fn stop_and_transcribe(
    state: &VoiceRecorderState,
    language: &str,
    model_id: &str,
) -> Result<VoiceTranscriptResult, String> {
    let active = {
        let mut guard = state
            .active
            .lock()
            .map_err(|_| "Estado de grabación bloqueado".to_string())?;
        guard
            .take()
            .ok_or_else(|| "No hay ningún dictado activo para detener.".to_string())?
    };

    active.stop_flag.store(true, Ordering::Relaxed);
    let _ = active.handle.join();

    if let Ok(err) = active.error.lock()
        && let Some(msg) = err.as_ref()
    {
        return Err(msg.clone());
    }

    let raw_samples = active.samples.lock().map(|s| s.clone()).unwrap_or_default();
    let in_rate = active.sample_rate.lock().map(|r| *r).unwrap_or(16000);
    let mono_16k = resample_linear(&raw_samples, in_rate, 16000);
    let duration_ms = ((mono_16k.len() as f64 / 16000.0) * 1000.0).round() as u64;

    if mono_16k.len() < 1600 {
        return Ok(VoiceTranscriptResult {
            text: String::new(),
            engine: "cpal".into(),
            wav_path: None,
            duration_ms,
            needs_model: false,
            needs_binary: false,
        });
    }

    let wav_path = std::env::temp_dir().join("tyhco-dictation-last.wav");
    {
        let spec = hound::WavSpec {
            channels: 1,
            sample_rate: 16000,
            bits_per_sample: 16,
            sample_format: hound::SampleFormat::Int,
        };
        let mut writer = hound::WavWriter::create(&wav_path, spec)
            .map_err(|e| format!("No se pudo escribir el audio WAV: {e}"))?;
        for s in &mono_16k {
            let clamped = s.clamp(-1.0, 1.0);
            writer
                .write_sample((clamped * f32::from(i16::MAX)) as i16)
                .map_err(|e| format!("Error codificando muestra WAV: {e}"))?;
        }
        writer
            .finalize()
            .map_err(|e| format!("Error finalizando archivo WAV: {e}"))?;
    }

    let dir = models_dir()?;
    let model_filename = known_models()
        .into_iter()
        .find(|(id, ..)| *id == model_id)
        .map(|(_, _, f, ..)| f)
        .unwrap_or("ggml-tiny.bin");
    let model_path = dir.join(model_filename);
    let lang_short = language.split(['-', '_']).next().unwrap_or("es");

    #[cfg(feature = "native-whisper")]
    {
        if model_path.is_file() {
            let ctx = whisper_rs::WhisperContext::new_with_params(
                &model_path.to_string_lossy(),
                whisper_rs::WhisperContextParams::default(),
            )
            .map_err(|e| format!("Error cargando modelo Whisper local: {e}"))?;
            let mut st = ctx
                .create_state()
                .map_err(|e| format!("Error creando estado Whisper: {e}"))?;
            let mut params =
                whisper_rs::FullParams::new(whisper_rs::SamplingStrategy::Greedy { best_of: 1 });
            params.set_language(Some(lang_short));
            params.set_print_special(false);
            params.set_print_progress(false);
            params.set_print_realtime(false);
            params.set_print_timestamps(false);
            st.full(params, &mono_16k)
                .map_err(|e| format!("Error transcribiendo audio con Whisper: {e}"))?;
            let mut out_text = String::new();
            let count = st.full_n_segments().unwrap_or(0);
            for i in 0..count {
                if let Ok(seg) = st.full_get_segment_text(i) {
                    out_text.push_str(seg.trim());
                    out_text.push(' ');
                }
            }
            return Ok(VoiceTranscriptResult {
                text: out_text.trim().to_string(),
                engine: "whisper-rs".into(),
                wav_path: Some(wav_path.to_string_lossy().to_string()),
                duration_ms,
                needs_model: false,
                needs_binary: false,
            });
        }
    }

    if !model_path.is_file() {
        return Ok(VoiceTranscriptResult {
            text: String::new(),
            engine: "cpal".into(),
            wav_path: Some(wav_path.to_string_lossy().to_string()),
            duration_ms,
            needs_model: true,
            needs_binary: find_whisper_cli(&dir).is_none() && !cfg!(feature = "native-whisper"),
        });
    }

    if let Some(cli) = find_whisper_cli(&dir) {
        let out = Command::new(&cli)
            .arg("-m")
            .arg(&model_path)
            .arg("-l")
            .arg(lang_short)
            .arg("-nt")
            .arg("-np")
            .arg("-f")
            .arg(&wav_path)
            .output()
            .map_err(|e| format!("Error ejecutando whisper-cli local: {e}"))?;
        if !out.status.success() {
            let stderr = String::from_utf8_lossy(&out.stderr);
            return Err(format!("whisper-cli terminó con error: {stderr}"));
        }
        let text = String::from_utf8_lossy(&out.stdout)
            .lines()
            .map(str::trim)
            .filter(|l| !l.is_empty())
            .collect::<Vec<_>>()
            .join(" ");
        return Ok(VoiceTranscriptResult {
            text,
            engine: "whisper-cli".into(),
            wav_path: Some(wav_path.to_string_lossy().to_string()),
            duration_ms,
            needs_model: false,
            needs_binary: false,
        });
    }

    Ok(VoiceTranscriptResult {
        text: String::new(),
        engine: "cpal".into(),
        wav_path: Some(wav_path.to_string_lossy().to_string()),
        duration_ms,
        needs_model: false,
        needs_binary: true,
    })
}
