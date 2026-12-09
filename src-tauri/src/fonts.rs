use base64::Engine as _;
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemFontInfo {
    pub family: String,
    pub styles: Vec<String>,
    pub path: Option<String>,
}

const MAX_FONT_BYTES: usize = 16 * 1024 * 1024;

fn style_label(face: &fontdb::FaceInfo) -> String {
    let italic = match face.style {
        fontdb::Style::Normal => "",
        fontdb::Style::Italic => " Italic",
        fontdb::Style::Oblique => " Oblique",
    };
    format!("w{}{}", face.weight.0, italic)
}

fn source_path_string(source: &fontdb::Source) -> Option<String> {
    match source {
        fontdb::Source::File(p) => Some(p.to_string_lossy().to_string()),
        fontdb::Source::SharedFile(p, _) => Some(p.to_string_lossy().to_string()),
        fontdb::Source::Binary(_) => None,
    }
}

pub fn list_system_fonts() -> Vec<SystemFontInfo> {
    let mut db = fontdb::Database::new();
    db.load_system_fonts();

    let mut grouped: BTreeMap<String, (Vec<String>, Option<String>, u16)> = BTreeMap::new();
    for face in db.faces() {
        let label = style_label(face);
        let path = source_path_string(&face.source);
        let dist_to_regular = face.weight.0.abs_diff(400)
            + if matches!(face.style, fontdb::Style::Normal) {
                0
            } else {
                200
            };

        for (family, _) in &face.families {
            let trimmed = family.trim();
            if trimmed.is_empty() || trimmed.starts_with('@') {
                continue;
            }
            let entry = grouped
                .entry(trimmed.to_string())
                .or_insert_with(|| (Vec::new(), path.clone(), u16::MAX));
            if !entry.0.contains(&label) {
                entry.0.push(label.clone());
            }
            if dist_to_regular < entry.2 && path.is_some() {
                entry.1 = path.clone();
                entry.2 = dist_to_regular;
            }
        }
    }

    grouped
        .into_iter()
        .map(|(family, (mut styles, path, _))| {
            styles.sort();
            SystemFontInfo {
                family,
                styles,
                path,
            }
        })
        .collect()
}

pub fn read_system_font_bytes(family: &str) -> Result<String, String> {
    let mut db = fontdb::Database::new();
    db.load_system_fonts();

    let query_families = [fontdb::Family::Name(family)];
    let face_id = db
        .query(&fontdb::Query {
            families: &query_families,
            weight: fontdb::Weight::NORMAL,
            stretch: fontdb::Stretch::Normal,
            style: fontdb::Style::Normal,
        })
        .or_else(|| {
            db.faces()
                .find(|f| {
                    f.families
                        .iter()
                        .any(|(name, _)| name.eq_ignore_ascii_case(family))
                })
                .map(|f| f.id)
        })
        .ok_or_else(|| format!("Fuente del sistema no encontrada: {family}"))?;

    let bytes = db
        .with_face_data(face_id, |data, _| {
            if data.len() > MAX_FONT_BYTES {
                Err(format!(
                    "La fuente '{family}' supera el límite de {} MB para inyección en memoria.",
                    MAX_FONT_BYTES / (1024 * 1024)
                ))
            } else {
                Ok(data.to_vec())
            }
        })
        .ok_or_else(|| format!("No se pudo leer los datos binarios de la fuente '{family}'."))??;

    Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
}
