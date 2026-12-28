use std::io;
use std::process::Stdio;

use tokio::process::Command;

use crate::ai_integration::clients::local_apps::program::LocalProgram;
use crate::ai_integration::clients::local_apps::run_directory::RunDirectory;

/// A run of Claude Code in `directory` that takes its input and gives its output in pipes, with nothing the
/// user set up for their coding: no files, commands, web, hooks or servers of theirs.
pub async fn command_in(program: &LocalProgram, directory: &RunDirectory) -> io::Result<Command> {
    let settings = directory
        .write("settings.json", r#"{"disableAllHooks":true}"#)
        .await?;
    let mut command = program.command();
    command
        .arg("--print")
        .args(["--output-format", "stream-json", "--verbose"])
        .arg("--no-session-persistence")
        .args(["--tools", ""])
        .arg("--strict-mcp-config")
        .arg("--disable-slash-commands")
        .arg("--settings")
        .arg(settings)
        // Or an imported text with `@/some/file` in it would have that file sent along.
        .env("CLAUDE_CODE_DISABLE_ATTACHMENTS", "1")
        .env("CLAUDE_CODE_DISABLE_CLAUDE_MDS", "1")
        .env("CLAUDE_CODE_DISABLE_AUTO_MEMORY", "1")
        .current_dir(directory.path())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .kill_on_drop(true);
    Ok(command)
}
