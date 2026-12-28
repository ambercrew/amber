use std::env;
use std::ffi::OsString;
use std::fs::File;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Output, Stdio};
use std::time::Duration;

use tokio::process::Command;
use tokio::time::timeout;

use crate::ai_integration::clients::local_apps::error::LocalAppError;
use crate::ai_integration::clients::local_apps::local_app::LocalApp;

#[cfg(unix)]
const PATH_MARKER: &str = "amber-path:";
/// Enough for a slow shell setup.
#[cfg(unix)]
const SHELL_TIMEOUT: Duration = Duration::from_secs(10);
const OUTPUT_TIMEOUT: Duration = Duration::from_secs(20);

/// A local app as it's installed here. Amber runs it unmodified, as Anthropic and Google require:
/// https://code.claude.com/docs/en/legal-and-compliance and https://antigravity.google/terms
#[derive(Debug, Clone)]
pub struct LocalProgram {
    app: LocalApp,
    program: PathBuf,
    /// The `PATH` to run it with, where Amber's own may lack what it needs.
    path: Option<OsString>,
}

impl LocalProgram {
    /// Whether this build may start other programs: phones and sandboxed builds can't.
    pub fn is_supported() -> bool {
        let is_snap = env::var_os("SNAP_NAME").is_some_and(|name| name == "amber");
        let is_flatpak = Path::new("/.flatpak-info").exists();
        let is_mac_app_store = env::var_os("APP_SANDBOX_CONTAINER_ID").is_some();
        !(cfg!(mobile) || is_snap || is_flatpak || is_mac_app_store)
    }

    pub async fn find(app: LocalApp) -> Result<Self, LocalAppError> {
        let found = find_in(app, search_directories());
        if let Some(program) = &found
            && !is_script(program)
        {
            return Ok(Self::at(app, program.clone()));
        }

        // An app started from the desktop doesn't get the `PATH` that a terminal does, where version managers
        // put such programs and the Node.js their scripts run on.
        let path = terminal_path().await;
        let program = path
            .as_ref()
            .and_then(|path| find_in(app, env::split_paths(path).collect()))
            .or(found)
            .ok_or(LocalAppError::NotInstalled(app))?;
        Ok(Self { app, program, path })
    }

    pub fn at(app: LocalApp, program: PathBuf) -> Self {
        Self {
            app,
            program,
            path: None,
        }
    }

    pub fn command(&self) -> Command {
        let mut command = Command::new(&self.program);
        if let Some(path) = &self.path {
            command.env("PATH", path);
        }
        // Without it, a console window would flash up.
        #[cfg(windows)]
        command.creation_flags(0x0800_0000);
        command
    }

    pub fn exists(&self) -> bool {
        self.program.is_file()
    }

    /// Runs it with `arguments` to its end.
    pub async fn output(&self, arguments: &[&str]) -> Result<Output, LocalAppError> {
        self.output_within(arguments, OUTPUT_TIMEOUT).await
    }

    async fn output_within(
        &self,
        arguments: &[&str],
        time_limit: Duration,
    ) -> Result<Output, LocalAppError> {
        let run = self
            .command()
            .args(arguments)
            .stdin(Stdio::null())
            .kill_on_drop(true)
            .output();
        timeout(time_limit, run)
            .await
            .map_err(|_| LocalAppError::NoAnswer(self.app))?
            .map_err(|error| LocalAppError::CannotRun(self.app, error))
    }
}

/// `PATH`, then where installers put it, as an app started from the desktop often gets a shorter `PATH`.
fn search_directories() -> Vec<PathBuf> {
    let mut directories: Vec<PathBuf> = env::var_os("PATH")
        .map(|path| env::split_paths(&path).collect())
        .unwrap_or_default();
    if let Some(home) = env::home_dir() {
        directories.push(home.join(".local/bin"));
        directories.push(home.join(".claude/local"));
    }
    if let Some(app_data) = env::var_os("APPDATA") {
        directories.push(Path::new(&app_data).join("npm"));
    }
    directories.push("/opt/homebrew/bin".into());
    directories.push("/usr/local/bin".into());
    directories
}

/// Whether a program is a script, which needs its interpreter to be on the `PATH`.
fn is_script(program: &Path) -> bool {
    let mut start = [0u8; 2];
    File::open(program)
        .and_then(|mut file| file.read_exact(&mut start))
        .is_ok_and(|()| start == *b"#!")
}

/// The `PATH` in the user's terminal, from the shell they use there.
#[cfg(unix)]
async fn terminal_path() -> Option<OsString> {
    // Started from a terminal, Amber already has its `PATH`, and an interactive shell in the background there
    // would be stopped for touching it.
    if File::open("/dev/tty").is_ok() {
        return None;
    }
    let shell = env::var_os("SHELL")?;
    let run = Command::new(shell)
        // Interactive too, as version managers are set up in files read only then.
        .args(["-i", "-l", "-c"])
        .arg(format!("printf '\\n{PATH_MARKER}%s\\n' \"$PATH\""))
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .output();
    let output = timeout(SHELL_TIMEOUT, run).await.ok()?.ok()?;
    read_path(&String::from_utf8_lossy(&output.stdout))
}

/// On Windows every program gets the same `PATH`.
#[cfg(not(unix))]
async fn terminal_path() -> Option<OsString> {
    None
}

/// The marked `PATH` in a shell's output, which may start with a greeting.
#[cfg(unix)]
fn read_path(output: &str) -> Option<OsString> {
    let path = output
        .lines()
        .rev()
        .find_map(|line| line.strip_prefix(PATH_MARKER))?;
    (!path.is_empty()).then(|| path.into())
}

fn find_in(app: LocalApp, directories: Vec<PathBuf>) -> Option<PathBuf> {
    directories
        .iter()
        .flat_map(|directory| app.file_names().map(|name| directory.join(name)))
        .find(|path| path.is_absolute() && path.is_file())
}

#[cfg(test)]
mod tests {
    use crate::test_utils::create_temp_directory;
    #[cfg(unix)]
    use crate::test_utils::create_test_program;

    use super::*;

    #[tokio::test]
    async fn find_in_several_directories_returns_first_with_the_program() {
        // Arrange

        let empty = create_temp_directory().await;
        let installed = create_temp_directory().await;
        let program = installed.join(LocalApp::ClaudeCode.file_names()[0]);
        std::fs::write(&program, "").unwrap();

        // Act

        let actual = find_in(LocalApp::ClaudeCode, vec![empty, installed]);

        // Assert

        assert_eq!(Some(program), actual);
    }

    #[cfg(unix)]
    #[test]
    fn read_path_shell_with_a_greeting_returns_the_path() {
        // Arrange

        let output = "Welcome!\n\namber-path:/home/me/.nvm/bin:/usr/bin\nBye\n";

        // Act

        let actual = read_path(output);

        // Assert

        assert_eq!(Some("/home/me/.nvm/bin:/usr/bin".into()), actual);
    }

    #[tokio::test]
    async fn is_script_tells_scripts_from_programs() {
        // Arrange

        let directory = create_temp_directory().await;
        let script = directory.join("script");
        let program = directory.join("program");
        std::fs::write(&script, "#!/usr/bin/env node\n").unwrap();
        std::fs::write(&program, b"\x7fELF").unwrap();

        // Act

        let actual = (is_script(&script), is_script(&program));

        // Assert

        assert_eq!((true, false), actual);
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn output_program_never_ends_returns_no_answer() {
        // Arrange

        let program = LocalProgram::at(
            LocalApp::Antigravity,
            create_test_program("exec sleep 60").await,
        );

        // Act

        let actual = program.output_within(&[], Duration::from_millis(50)).await;

        // Assert

        assert!(matches!(
            actual,
            Err(LocalAppError::NoAnswer(LocalApp::Antigravity))
        ));
    }
}
