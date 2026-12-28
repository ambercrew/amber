use std::io;

use thiserror::Error;

use crate::ai_integration::clients::local_apps::local_app::LocalApp;

#[derive(Error, Debug)]
pub enum LocalAppError {
    #[error("{0} isn't installed on this computer.")]
    NotInstalled(LocalApp),
    #[error("Couldn't run {0}")]
    CannotRun(LocalApp, #[source] io::Error),
    #[error("{0} didn't answer in time.")]
    NoAnswer(LocalApp),
    #[error("{0} gave an unexpected answer. Updating it may help.")]
    Unreadable(LocalApp),
}
