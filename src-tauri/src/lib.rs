mod ai_integration;
mod anki_sync;
mod app_info;
mod assets;
mod backend;
mod backup;
mod bibliographical_sources;
mod common;
mod database;
mod elements;
mod image_occlusion;
mod import;
mod infrastructure;
mod local_configurations;
mod main_window;
mod recall;
mod saved_queries;
mod search;
mod secrets;
mod settings;
mod statistics;
mod study;
mod sync;
mod system_chrome;
#[cfg(test)]
mod test_utils;
mod trash;

use std::sync::Arc;

use tauri::Manager;

use ai_integration::ai_integration_api::*;
use anki_sync::anki_sync_api::*;
use app_info::app_info_api::*;
use assets::assets_api::*;
use backend::api::auth_api::*;
use backend::api::user_api::*;
use bibliographical_sources::bibliographical_sources_api::*;
use common::common_api::*;
use elements::elements_api::*;
use image_occlusion::image_occlusion_api::*;
use import::import_api::*;
use recall::recall_api::*;
use saved_queries::saved_queries_api::*;
use search::search_api::*;
use settings::settings_api::*;
use statistics::statistics_api::*;
use study::study_api::*;
use study::study_profile_api::*;
use sync::sync_api::*;
#[cfg(all(target_os = "linux", feature = "cef"))]
use system_chrome::linux_window_drag::*;
#[cfg(desktop)]
use system_chrome::macos_window_buttons::*;
use system_chrome::system_chrome_api::set_system_chrome_theme;
use trash::trash_api::*;

#[cfg(desktop)]
use tauri_plugin_window_state::StateFlags;
use tokio::runtime::Handle;

use crate::assets::background::spawn_asset_maintenance_task;
use crate::assets::protocol::{ASSET_PROTOCOL, AssetReadPermits, handle_asset_request};
use crate::backup::background::spawn_backup_task;
use crate::common::utils::create_injector::create_injector;
use crate::infrastructure::value_objects::app_data_directory::AppDataDirectory;
use crate::sync::bootstrap::register_sync_tables;
use crate::trash::background::spawn_trash_purge_task;

pub use common::types::SourceError;

pub mod generated_code {
    include!(concat!(env!("OUT_DIR"), "/generated_code.rs"));
}

#[cfg(feature = "cef")]
type AppRuntime = tauri_runtime_cef::CefRuntime;
#[cfg(not(feature = "cef"))]
type AppRuntime = tauri_runtime_wry::WryRuntime;

/// A development build can be driven from outside on the port in `AMBER_DEBUG_PORT`, as the `run-amber` skill does.
#[cfg(feature = "cef")]
fn cef_runtime() -> tauri_runtime_cef::Cef {
    let runtime = tauri_runtime_cef::Cef::default();
    #[cfg(debug_assertions)]
    if let Some(port) = std::env::var("AMBER_DEBUG_PORT")
        .ok()
        .and_then(|port| port.parse().ok())
    {
        return runtime.remote_debugging(tauri_runtime_cef::RemoteDebugging::Port {
            port,
            allowed_origins: Vec::new(),
        });
    }
    runtime
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub async fn run() {
    #[cfg(feature = "cef")]
    let runtime = cef_runtime();
    #[cfg(not(feature = "cef"))]
    let runtime = tauri_runtime_wry::Wry::default();

    let mut tauri_builder = tauri::Builder::<AppRuntime>::new()
        .runtime(runtime)
        .plugin(
            // The default 40 KB single file rotates away an error before anyone can read it.
            tauri_plugin_log::Builder::new()
                .level(log::LevelFilter::Info)
                .rotation_strategy(tauri_plugin_log::RotationStrategy::KeepSome(3))
                .build(),
        )
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_clipboard_manager::init());

    #[cfg(desktop)]
    {
        tauri_builder = tauri_builder.plugin(tauri_plugin_single_instance::init(|app, _, _| {
            // A launch announced before `main_window` builds the window has nothing to focus yet.
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_focus();
            }
        }));
    }

    tauri_builder = tauri_builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_os::init())
        .plugin(system_chrome::plugin::init())
        .manage(AssetReadPermits::default())
        .register_asynchronous_uri_scheme_protocol(ASSET_PROTOCOL, handle_asset_request);

    #[cfg(desktop)]
    {
        tauri_builder = tauri_builder
            .plugin(tauri_plugin_process::init())
            .plugin(
                tauri_plugin_window_state::Builder::new()
                    .with_state_flags(
                        StateFlags::SIZE
                            | StateFlags::POSITION
                            | StateFlags::MAXIMIZED
                            | StateFlags::FULLSCREEN,
                    )
                    .build(),
            )
            .plugin(tauri_plugin_updater::Builder::new().build());
    }

    tauri_builder = tauri_builder
        .setup(|app| {
            main_window::create_config_windows(app)?;

            let app_data_dir = app
                .path()
                .app_data_dir()
                .expect("Cannot get the data directory");
            let app_data_directory = AppDataDirectory::new(app_data_dir);

            let app_handle = app.handle().clone();
            let injector = Arc::new(tokio::task::block_in_place(|| {
                Handle::current().block_on(create_injector(app_data_directory, app_handle))
            }));

            app.manage(injector.clone());

            tokio::task::block_in_place(|| {
                Handle::current().block_on(register_sync_tables(&injector))
            })
            .expect("Failed to register sync tables");

            #[cfg(all(dev, desktop))]
            {
                let _ = app
                    .get_webview_window("main")
                    .expect("no main window")
                    .set_title("Amber - development");
            }

            // Starting the trash retention purge, which also runs once right away.
            spawn_trash_purge_task(injector.clone());

            // Moving embedded images into the asset store and sweeping unreferenced ones.
            spawn_asset_maintenance_task(injector.clone());

            // Starting the backup service.
            spawn_backup_task(injector);

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // Settings
            get_settings,
            update_settings,
            list_system_fonts,
            // Auth
            is_signed_in,
            resend_email_verification_code,
            sign_in,
            sign_in_with_google,
            sign_out,
            sign_up,
            update_password,
            verify_user_email,
            // User
            delete_user,
            get_user_information,
            update_user_information,
            // Assets
            create_asset,
            create_assets,
            // Elements
            get_element_tree,
            get_element_by_id,
            get_element_meta,
            get_element_details,
            rename_element,
            set_element_name_source,
            element_exists,
            get_element_name,
            move_element,
            move_elements_bulk,
            update_element_tags,
            search_tags,
            add_tag_bulk,
            remove_tag_bulk,
            set_derived_from,
            set_element_priority_by_position,
            resolve_priority,
            preview_element_priorities,
            change_element_priorities,
            set_element_priorities,
            get_priority_queue_size,
            get_priority_neighbors,
            get_priority_position_for_new_element,
            create_folder,
            create_learning_asset,
            create_extract,
            create_card,
            update_learning_asset,
            update_read_point,
            get_learning_asset_marks,
            set_learning_asset_mark,
            clear_learning_asset_mark,
            get_learning_asset_split_manifest,
            get_learning_asset_split_content,
            get_learning_asset_split_texts,
            get_learning_asset_headings,
            preview_learning_asset_parts,
            split_learning_asset,
            find_learning_asset_highlights,
            find_learning_asset_anchor,
            get_pdf_bytes,
            get_pdf_highlights,
            update_pdf_highlights,
            update_extract,
            update_card,
            set_card_type,
            update_interval_multiplier,
            // Trash
            trash_element,
            trash_elements_bulk,
            restore_element,
            get_trash,
            delete_element_permanently,
            empty_trash,
            // Study
            get_card_review,
            get_learning_asset_review,
            get_due_elements,
            count_due_elements,
            defer_learning_asset,
            register_card_review,
            get_card_scheduling,
            next_learning_asset,
            preview_next_learning_asset,
            finish_learning_asset,
            unfinish_learning_asset,
            set_elements_status,
            set_element_due,
            set_element_due_bulk,
            preview_due_spread,
            spread_due_dates,
            undo_due_spread,
            reset_repetitions_bulk,
            get_fuzz_factor,
            set_fuzz_factor,
            get_cards_per_reading,
            set_cards_per_reading,
            // Statistics
            get_home_statistics,
            get_reviewed_today_count,
            // Study profiles
            list_study_profiles,
            create_study_profile,
            update_study_profile,
            rename_study_profile,
            delete_study_profile,
            clone_study_profile,
            set_default_study_profile,
            assign_study_profile,
            assign_study_profile_bulk,
            get_effective_study_profile,
            optimize_study_profile_fsrs_params,
            // Bibliographical sources
            list_bibliographical_sources,
            get_bibliographical_source,
            create_bibliographical_source,
            update_bibliographical_source,
            delete_bibliographical_source,
            assign_bibliographical_source,
            assign_bibliographical_source_bulk,
            // Image occlusion
            get_image_occlusion,
            find_image_occlusion_by_source,
            create_image_occlusion,
            update_image_occlusion,
            // Saved queries
            list_saved_queries,
            get_saved_query_filters,
            create_saved_query,
            rename_saved_query,
            update_saved_query_filters,
            duplicate_saved_query,
            delete_saved_query,
            // Search
            search_elements,
            search_content,
            // Import
            fetch_page,
            fetch_image,
            extract_pdf,
            extract_epub,
            get_pdf_page_count,
            get_pdf_page_html,
            import_anki,
            // Anki sync
            get_anki_sync_status,
            is_card_synced_from_anki,
            preview_anki_sync,
            sync_anki,
            cancel_anki_sync,
            // App Info
            is_store_installed,
            set_system_chrome_theme,
            #[cfg(all(target_os = "linux", feature = "cef"))]
            drag_linux_window,
            #[cfg(desktop)]
            place_macos_window_buttons,
            // AI
            create_ai_chat,
            branch_ai_chat,
            stream_ai_response,
            stop_ai_generation,
            resolve_tool_approval,
            get_all_ai_chats_sorted_by_date_desc,
            delete_ai_chat,
            get_chat_messages_ordered,
            generate_ai_chat_title,
            rename_ai_chat,
            upload_document,
            attach_ai_picture,
            list_ai_prompts,
            create_ai_prompt,
            update_ai_prompt,
            delete_ai_prompt,
            sign_in_to_chat_gpt,
            cancel_chat_gpt_sign_in,
            sign_out_of_chat_gpt,
            list_chat_gpt_models,
            get_local_app_status,
            list_local_app_models,
            get_recall_feedback,
            // Recall checkpoints
            get_recall_sections,
            get_recall_checkpoints,
            save_recall_checkpoint,
            // Sync
            sync,
            // Common
            resolve_frontend_request,
            reject_frontend_request,
        ]);

    // Plugins may block on their own tokio runtime while initializing (e.g. zbus in single-instance).
    tokio::task::block_in_place(|| {
        tauri_builder
            .run(tauri::generate_context!())
            .expect("error while running tauri application")
    });
}
