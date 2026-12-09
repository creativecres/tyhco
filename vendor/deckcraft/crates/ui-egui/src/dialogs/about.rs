use super::{Color32, CornerRadius, Rect, Sense, SlideApp, Stroke, Tokens, Ui, pos2, theme, vec2};

/// Room the About credits need for their table; the About tab keeps its compact size.
pub(super) const CREDITS_SIZE: egui::Vec2 = vec2(820.0, 380.0);

/// The Contributors / Models body in a block of its own fixed size, below the tab row. Sizing the
/// dialog's `ui` instead (`set_min_size` / `set_max_height`) squeezed the tab row and the first
/// credits row together, so the text was garbled and the tabs stopped answering (#843).
/// Unused inside CreativeCR Workspace: unified attribution lives in LicensesModal.
#[allow(dead_code)]
pub(super) fn credits_block(ui: &mut Ui, models: bool) -> Rect {
    ui.allocate_ui(CREDITS_SIZE, |ui| {
        ui.set_min_size(CREDITS_SIZE);
        if models { crate::credits::models_ui(ui) } else { crate::credits::contributors_ui(ui) }
    })
    .response
    .rect
}

pub fn about(_app: &mut SlideApp, ui: &mut Ui) {
    let t = Tokens::get(ui.ctx());
    ui.vertical_centered(|ui| {
        let (r, _) = ui.allocate_exact_size(vec2(64.0, 64.0), Sense::hover());
        paint_logo(ui.painter(), r);
        ui.label(egui::RichText::new("Tucán · Nido (CreativeCR)").font(theme::bold(22.0)));
        ui.label(egui::RichText::new(version_line()).color(t.text_dim));
        ui.add_space(6.0);
        ui.label("Presentaciones vectoriales local-first de la suite Nido (creativecr.es).");
        ui.add_space(6.0);
        ui.hyperlink_to("creativecr.es", deckcraft_engine::links::WEBSITE);
        ui.add_space(6.0);
        ui.label(egui::RichText::new("Licencia MIT OR Apache-2.0 · Consulta Licencias y Créditos en Nido (CreativeCR).").size(11.0).color(t.text_faint));
    });
}

/// "Version X.Y.Z" plus, for release builds, the short commit and build date. The version comes
/// from `[workspace.package] version` (the single source of truth, `cargo xtask version`); the
/// release workflow sets `DECKCRAFT_BUILD_SHA` / `DECKCRAFT_BUILD_DATE` at build time.
pub fn version_line() -> String {
    let mut s = format!("Versión {}", crate::flavor::version());
    let sha = option_env!("DECKCRAFT_BUILD_SHA").map(|s| s.get(..9).unwrap_or(s)).filter(|s| !s.is_empty());
    let date = option_env!("DECKCRAFT_BUILD_DATE").filter(|s| !s.is_empty());
    match (sha, date) {
        (Some(sha), Some(date)) => s.push_str(&format!(" ({sha}, {date})")),
        (Some(x), None) | (None, Some(x)) => s.push_str(&format!(" ({x})")),
        (None, None) => {}
    }
    s
}

/// CreativeCR / Tucán control-station emblem (replaces upstream DeckCraft logo).
pub fn paint_logo(p: &egui::Painter, r: Rect) {
    let card = r.shrink(r.width() * 0.08);
    let radius = CornerRadius::same((r.width() * 0.14) as u8);
    let ink = Color32::from_rgb(0x14, 0x17, 0x1F);
    let amber = Color32::from_rgb(0xFF, 0xB0, 0x00);
    let blue = Color32::from_rgb(0x00, 0xA8, 0xFF);
    let green = Color32::from_rgb(0x00, 0xE5, 0x99);
    let ivory = Color32::from_rgb(0xFA, 0xF8, 0xF4);

    p.rect_filled(card.translate(vec2(0.0, r.height() * 0.05)), radius, ink);
    p.rect(card, radius, amber, Stroke::new(1.5, ink), egui::StrokeKind::Inside);

    // Top CreativeCR tricolor accent bar
    let bar_h = (card.height() * 0.14).max(3.0);
    let third = card.width() / 3.0;
    let bar_y = card.top() + 2.0;
    p.rect_filled(Rect::from_min_size(pos2(card.left() + 2.0, bar_y), vec2(third - 1.0, bar_h)), CornerRadius::ZERO, blue);
    p.rect_filled(Rect::from_min_size(pos2(card.left() + third, bar_y), vec2(third, bar_h)), CornerRadius::ZERO, green);
    p.rect_filled(Rect::from_min_size(pos2(card.left() + third * 2.0, bar_y), vec2(third - 2.0, bar_h)), CornerRadius::ZERO, amber);

    // Clean inner geometric slide frame
    let inner = Rect::from_center_size(card.center() + vec2(0.0, bar_h * 0.35), vec2(card.width() * 0.56, card.height() * 0.44));
    p.rect(inner, CornerRadius::same(2), ivory, Stroke::new(1.5, ink), egui::StrokeKind::Inside);
    p.circle_filled(inner.center(), (card.width() * 0.09).max(2.5), ink);
}

#[cfg(test)]
mod about_credits_tests {
    use egui_kittest::Harness;
    use egui_kittest::kittest::Queryable;

    use super::{CREDITS_SIZE, credits_block};
    use crate::dialogs::Dialog;
    use crate::{Services, SlideApp};

    fn tab_of(h: &Harness<'_, SlideApp>) -> String {
        let d = h.state().dialog.as_ref().expect("the About dialog is open");
        d.fields.get("tab").cloned().unwrap_or_else(|| "about".into())
    }

    /// The reported symptom (#843): in the real dialog the tabs stopped answering once Contributors
    /// or Models was open. Click through Contributors, Models and back to About.
    #[test]
    fn about_dialog_tabs_keep_responding() {
        let mut app = SlideApp::new(deckcraft_engine::Session::with_new(), Services::default());
        app.dialog = Some(Dialog::new("about"));
        let mut h = Harness::builder()
            .with_context_setup(crate::framework::install_headless)
            .with_size(egui::vec2(1440.0, 900.0))
            .with_step_dt(1.0 / 60.0)
            .build_ui_state(
                |ui, app: &mut SlideApp| {
                    app.logic(ui.ctx());
                    app.ui(ui);
                },
                app,
            );
        h.run_steps(4);
        assert_eq!(tab_of(&h), "about");
        for label in ["Contributors", "Models", "About", "Models", "Contributors"] {
            h.get_by_label(label).click();
            h.run_steps(3);
            assert_eq!(tab_of(&h), label.to_lowercase(), "clicking {label} switches the tab");
        }
    }

    #[test]
    fn credits_get_their_own_block_below_the_tab_row() {
        for models in [false, true] {
            let ctx = egui::Context::default();
            let mut tabs = egui::Rect::NOTHING;
            let mut block = egui::Rect::NOTHING;
            let mut whole = egui::Rect::NOTHING;
            let mut out = ctx.run_ui(egui::RawInput::default(), |ui| {
                tabs = ui.label("About").rect;
                block = credits_block(ui, models);
                whole = ui.min_rect();
            });
            out.textures_delta.clear();
            assert_eq!(block.size(), CREDITS_SIZE, "models={models}");
            assert!(block.min.y >= tabs.max.y, "the credits start below the tab row (models={models})");
            assert!(whole.max.y >= block.max.y, "the dialog grows to hold the block (models={models})");
            assert!(whole.height() > CREDITS_SIZE.y, "the tab row is not squeezed into the credits height (models={models})");
        }
    }
}
