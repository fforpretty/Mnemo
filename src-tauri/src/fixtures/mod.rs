//! Test-only large writing project fixtures (Phase 6.5-B1 / B2-B).
//!
//! Generates disposable SQLite databases via real migrations.
//! Never touches the production app_data path.

mod large_project;
mod perf_measure;
mod perf_measure_tests;

#[allow(unused_imports)] // re-exported for capacity measurement harnesses
pub use large_project::{
    generate_fixture, generate_fixture_at, FixtureProfile, FixtureReport, GeneratedFixture,
    FIXED_SEED,
};
