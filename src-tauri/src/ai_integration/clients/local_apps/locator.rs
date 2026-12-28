use std::collections::HashMap;

use tokio::sync::Mutex;

use crate::ai_integration::clients::local_apps::error::LocalAppError;
use crate::ai_integration::clients::local_apps::local_app::LocalApp;
use crate::ai_integration::clients::local_apps::program::LocalProgram;

/// Finds each app once for as long as Amber runs, as looking can mean starting the user's shell.
#[derive(Default)]
pub struct LocalAppLocator {
    found: Mutex<HashMap<LocalApp, LocalProgram>>,
}

impl LocalAppLocator {
    pub async fn get(&self, app: LocalApp) -> Result<LocalProgram, LocalAppError> {
        let mut found = self.found.lock().await;
        if let Some(program) = found.get(&app)
            && program.exists()
        {
            return Ok(program.clone());
        }
        let program = LocalProgram::find(app).await?;
        found.insert(app, program.clone());
        Ok(program)
    }

    /// Looks for the app again, as it may be another installation now.
    pub async fn find_again(&self, app: LocalApp) -> Result<LocalProgram, LocalAppError> {
        self.found.lock().await.remove(&app);
        self.get(app).await
    }
}
