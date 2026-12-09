use super::Dialog;

/// Help ▸ About Hormiga · CreativeCR.
pub(super) fn about(ui: &mut egui::Ui, _d: &mut Dialog) {
    ui.heading("Hormiga · CreativeCR");
    ui.label(format!("Versión {}", crate::channel::version()));
    ui.add_space(6.0);
    ui.label("Hoja de cálculo local-first de CreativeCR Workspace.");
    ui.add_space(4.0);
    ui.hyperlink_to("creativecr.es", "https://creativecr.es");
    ui.add_space(6.0);
    ui.label(
        egui::RichText::new(
            "Licencia MIT OR Apache-2.0 · Consulta Licencias y Créditos en la barra principal de CreativeCR Workspace.",
        )
        .small(),
    );
}
