//! The About window's credits: every contributor (GitHub login always; display and real names only
//! with recorded consent) and the AI models that helped. The tables are baked into the binary by
//! build.rs from contributors/contributors.json; nothing is
//! read at run time.

use craft::ui::patterns::form_dialogs::{
    AboutInfo, AboutLayout, AboutLink, AboutTab, Credits, HostedAbout,
};

use crate::language_packs::language_data_tab;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Contributor {
    pub login: &'static str,
    pub display_name: Option<&'static str>,
    pub real_name: Option<&'static str>,
    pub prs: u64,
    pub commits: u64,
    pub lines_added: u64,
    pub lines_deleted: u64,
    pub binary_added: u64,
    pub binary_deleted: u64,
    /// ISO 8601 UTC; empty for someone credited only through a merged PR.
    pub first_commit: &'static str,
    pub last_commit: &'static str,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Model {
    pub company: &'static str,
    pub model: &'static str,
    pub version: &'static str,
    pub commits: u64,
    pub lines_added: u64,
    pub lines_deleted: u64,
}

include!(concat!(env!("OUT_DIR"), "/credits.rs"));

/// Credits table intentionally empty inside the embedded app: unified attribution lives in CreativeCR Workspace.
#[allow(dead_code)]
pub fn credits() -> Credits {
    let _ = (CONTRIBUTORS.len(), MODELS.len(), TOTAL_COMMITS);
    Credits::new(Vec::new(), Vec::new(), 0)
}

/// The About tab's contents: name, blurb, version and build, and the project links in the old About's order (site,
/// Discord, source), one to a line. A Nightly window names its channel, its exact feed version
/// and commit, and offers a link to report a problem.
pub fn about_info() -> AboutInfo {
    about_info_for(crate::os_window::identity(), option_env!("WORDCRAFT_BUILD_SHA"))
}

/// The About tab's three lines for `identity`: (name, blurb, version line). A Nightly window's
/// are English only: they are not one of the stable catalogs' strings.
fn about_text(identity: crate::os_window::LaunchIdentity, commit: Option<&str>) -> (String, String, String) {
    match identity {
        crate::os_window::LaunchIdentity::NightlyV1 => {
            let version = option_env!("WORDCRAFT_VERSION").unwrap_or(env!("CARGO_PKG_VERSION"));
            let commit = commit.filter(|value| !value.is_empty()).unwrap_or("unavailable");
            (
                "Yigüirro".to_string(),
                "Procesador de textos local-first de CreativeCR Workspace (creativecr.es).".to_string(),
                format!("{version}\nCommit: {commit}"),
            )
        }
        crate::os_window::LaunchIdentity::Stable => {
            let build = commit.map(|s| s.get(..8).unwrap_or(s)).unwrap_or(tl!("development build"));
            let version = crate::i18n::fmt(tl!("{version} ({build})"), &[("version", env!("CARGO_PKG_VERSION")), ("build", build)]);
            (
                "Yigüirro · CreativeCR".to_string(),
                "Procesador de textos local-first de CreativeCR Workspace (creativecr.es).".to_string(),
                version.to_string(),
            )
        }
    }
}

fn about_info_for(identity: crate::os_window::LaunchIdentity, commit: Option<&str>) -> AboutInfo {
    let (name, blurb, version) = about_text(identity, commit);
    if identity == crate::os_window::LaunchIdentity::NightlyV1 {
        return AboutInfo::new(name, blurb, version)
            .links([
                AboutLink::new("creativecr.es".to_string(), "https://creativecr.es"),
            ])
            .built_with("Licencia MIT OR Apache-2.0 · CreativeCR Workspace (creativecr.es). Consulta Licencias y Créditos en la barra principal.".to_string());
    }
    AboutInfo::new(name, blurb, version)
        .links([
            AboutLink::new("creativecr.es".to_string(), "https://creativecr.es"),
        ])
        .built_with("Licencia MIT OR Apache-2.0 · CreativeCR Workspace (creativecr.es). Consulta Licencias y Créditos en la barra principal.".to_string())
}

/// The About dialog opened on `tab`, with the Language data tab after Models (`AboutTab::App(0)`). The name
/// table of the dialogs opens it for `about`, `contributors`, `models` and `languageData`.
pub(crate) fn about(tab: AboutTab) -> HostedAbout {
    // PLAN: assumed `HostedAbout::layout(self, AboutLayout) -> Self` (look-dialogs-b framework fix)
    HostedAbout::new(about_info(), credits()).app_tab(language_data_tab()).tab(tab).layout(AboutLayout::Listed)
}

/// A Nightly window's About names its channel, keeps the full feed version and commit, invents
/// nothing when the commit is missing, and adds the report link the stable About does not have.
#[cfg(test)]
mod nightly_about_tests {
    use crate::os_window::LaunchIdentity;

    const COMMIT: &str = "0123456789abcdef0123456789abcdef01234567";

    #[test]
    fn nightly_about_names_the_channel_and_keeps_the_full_version_and_commit() {
        let (name, blurb, version) = super::about_text(LaunchIdentity::NightlyV1, Some(COMMIT));
        assert_eq!(name, "WordCraft Nightly");
        assert!(blurb.contains("word processor"));
        let package = option_env!("WORDCRAFT_VERSION").unwrap_or(env!("CARGO_PKG_VERSION"));
        assert_eq!(version, format!("{package}\nCommit: {COMMIT}"));
    }

    #[test]
    fn nightly_about_invents_no_provenance_when_the_commit_is_missing() {
        for commit in [None, Some("")] {
            let (_, _, version) = super::about_text(LaunchIdentity::NightlyV1, commit);
            assert!(version.ends_with("\nCommit: unavailable"), "{version}");
        }
    }

    #[test]
    fn only_the_nightly_about_offers_the_report_link_and_the_stable_name_is_unchanged() {
        let nightly = super::about_info_for(LaunchIdentity::NightlyV1, Some(COMMIT));
        assert!(nightly.links.iter().any(|link| link.url == "https://github.com/storytold/wordcraft/issues"));
        let stable = super::about_info_for(LaunchIdentity::Stable, Some(COMMIT));
        assert!(!stable.links.iter().any(|link| link.url == "https://github.com/storytold/wordcraft/issues"));
        let (name, _, _) = super::about_text(LaunchIdentity::Stable, Some(COMMIT));
        assert_eq!(name, "WordCraft");
    }
}

#[cfg(test)]
mod tests {
    use std::cell::RefCell;
    use std::rc::Rc;

    use craft::ui::contract::Role;
    use craft::ui::dialog::DialogHost;
    use craft::ui::testing::Fixture;

    use super::*;

    fn column_header(fixture: &Fixture, label: &str) -> egui::Rect {
        fixture
            .by_role(Role::COLUMN_HEADER)
            .into_iter()
            .find(|cell| fixture.tree().name_of(cell.node) == Some(label))
            .unwrap_or_else(|| panic!("missing column header {label:?}"))
            .rect
    }

    fn table_rect(fixture: &Fixture) -> egui::Rect {
        fixture.by_role(Role::TABLE).first().expect("the credits table shows").rect
    }

    /// Verifies that WordCraft's `about(AboutTab::Models)` (`AboutLayout::Listed` with the baked
    /// `MODELS` table) fits within the dialog and refits its `Company` column when narrowed.
    /// The original drag-then-content-change refit check (#5588) belongs in `craft-libs` and is
    /// tracked in `storytold/craft-libs#3372`.
    #[test]
    fn models_table_refits_to_narrower_window() {
        let wide = egui::vec2(1400.0, 800.0);
        let narrow = egui::vec2(660.0, 800.0);

        let host = Rc::new(RefCell::new(DialogHost::new()));
        let shown_host = Rc::clone(&host);
        let mut fixture = Fixture::new(move |ui| shown_host.borrow_mut().run(ui));
        fixture.room(wide);
        host.borrow_mut().open(about(AboutTab::Models));
        fixture.settle();

        let wide_table = table_rect(&fixture);
        let wide_company = column_header(&fixture, "Company");
        let wide_last = column_header(&fixture, "Lines +/\u{2212}");
        assert!(wide_last.right() <= wide_table.right() + 1.0, "the table opens fitted to the dialog: {wide_last:?} in {wide_table:?}");

        fixture.room(narrow).settle();
        let slim_table = table_rect(&fixture);
        let slim_company = column_header(&fixture, "Company");
        let slim_last = column_header(&fixture, "Lines +/\u{2212}");
        assert!(slim_table.width() < wide_table.width() - 1.0, "hosted About shrinks with window: {slim_table:?} vs {wide_table:?}");
        assert!(slim_company.width() < wide_company.width() - 1.0, "hosted About refits its Company column: {slim_company:?} vs {wide_company:?}");
        assert!(slim_last.right() <= slim_table.right() + 1.0, "the narrower table still fits its last column: {slim_last:?} in {slim_table:?}");
    }
}
