use gtk::gdk::{self, SurfaceEdge, Toplevel, prelude::*};
use gtk::prelude::NativeExt;
use serde::Deserialize;
use tauri::WebviewWindow;

use crate::common::api_error::ApiError;

/// The window edge or corner a resize starts from.
#[derive(Debug, Clone, Copy, Deserialize)]
pub enum WindowEdge {
    North,
    NorthEast,
    East,
    SouthEast,
    South,
    SouthWest,
    West,
    NorthWest,
}

impl From<WindowEdge> for SurfaceEdge {
    fn from(edge: WindowEdge) -> Self {
        match edge {
            WindowEdge::North => Self::North,
            WindowEdge::NorthEast => Self::NorthEast,
            WindowEdge::East => Self::East,
            WindowEdge::SouthEast => Self::SouthEast,
            WindowEdge::South => Self::South,
            WindowEdge::SouthWest => Self::SouthWest,
            WindowEdge::West => Self::West,
            WindowEdge::NorthWest => Self::NorthWest,
        }
    }
}

/// Moves the window with the held pointer, or resizes it from `edge`.
///
/// Stands in for Tauri's `start_dragging`, which does nothing under CEF on Linux
/// (<https://github.com/tauri-apps/tauri/pull/16467>); delete it once that's fixed.
#[tauri::command]
pub fn drag_linux_window<R: tauri::Runtime>(
    window: WebviewWindow<R>,
    edge: Option<WindowEdge>,
) -> Result<(), ApiError> {
    let gtk_window = window
        .gtk_window()
        .map_err(|e| ApiError::new(e.to_string()))?;
    begin_drag(&gtk_window, edge)
        .ok_or_else(|| ApiError::new("The window can't be dragged here.".to_owned()))
}

fn begin_drag(window: &impl NativeExt, edge: Option<WindowEdge>) -> Option<()> {
    let surface = window.surface()?;
    let pointer = surface.display().default_seat()?.pointer()?;
    let (x, y, buttons) = surface.device_position(&pointer)?;
    // Released before the command arrived: a drag started now would stick to the pointer.
    if !buttons.contains(gdk::ModifierType::BUTTON1_MASK) {
        return Some(());
    }
    let toplevel = surface.downcast::<Toplevel>().ok()?;
    let button = gdk::BUTTON_PRIMARY as i32;
    match edge {
        Some(edge) => {
            toplevel.begin_resize(edge.into(), Some(&pointer), button, x, y, gdk::CURRENT_TIME)
        }
        None => toplevel.begin_move(&pointer, button, x, y, gdk::CURRENT_TIME),
    }
    Some(())
}
