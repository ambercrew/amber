use std::{env, fs, path::PathBuf, process::Command, str::FromStr};

use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};

fn main() {
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap()
        .block_on(async {
            setup_sqlx().await;
        });

    setup_store_flag();

    println!("cargo:rerun-if-changed=protobuff/");
    prost_build::compile_protos(&["protobuff/sync_objects.proto"], &["protobuff/"]).unwrap();

    build_tauri();
}

fn build_tauri() {
    let mut attributes = tauri_build::Attributes::new();
    if env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows")
        && env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("gnu")
    {
        println!("cargo:rerun-if-changed=windows-app-manifest.xml");
        println!("cargo:rerun-if-env-changed=WINDRES");
        let out = PathBuf::from(env::var_os("OUT_DIR").unwrap());
        let manifest = PathBuf::from(env::var_os("CARGO_MANIFEST_DIR").unwrap())
            .join("windows-app-manifest.xml");
        let resource = out.join("app-manifest.rc");
        let object = out.join("app-manifest.o");
        fs::write(
            &resource,
            format!(
                "1 24 \"{}\"\n",
                manifest.display().to_string().replace('\\', "/")
            ),
        )
        .expect("Cannot write the Windows manifest resource");
        let target = match env::var("CARGO_CFG_TARGET_ARCH").as_deref() {
            Ok("x86_64") => "pe-x86-64",
            Ok("x86") => "pe-i386",
            other => panic!("Unsupported Windows GNU resource target: {other:?}"),
        };
        let status = Command::new(env::var_os("WINDRES").unwrap_or_else(|| "windres".into()))
            .args(["--output-format=coff", "--target", target, "--input"])
            .arg(&resource)
            .arg("--output")
            .arg(&object)
            .status()
            .expect("Cannot run windres; add the MinGW bin directory to PATH or set WINDRES");
        assert!(
            status.success(),
            "Cannot compile the Windows manifest resource"
        );
        // Tauri's resource linking misses the library's unit-test harness; link this manifest into both.
        println!("cargo:rustc-link-arg={}", object.display());
        attributes = attributes
            .windows_attributes(tauri_build::WindowsAttributes::new_without_app_manifest());
    }
    tauri_build::try_build(attributes).expect("Cannot build Tauri resources");
}

fn setup_store_flag() {
    println!("cargo::rustc-check-cfg=cfg(store)");
    println!("cargo:rerun-if-env-changed=STORE_BUILD");
    if env::var("STORE_BUILD").is_ok() || cfg!(feature = "store") {
        println!("cargo:rustc-cfg=store");
    }
}

async fn setup_sqlx() {
    println!("cargo:rerun-if-changed=migrations/");

    let current_directory = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let db_path = current_directory.join("temp.db");
    let db_url = format!("sqlite:///{}?mode=rwc", db_path.display()).replace("\\", "\\\\");

    let env_file = current_directory.join(".env");
    println!(".env file path is {}", env_file.display());

    if env_file.exists() {
        println!(".env already exists, deleting it.");
        fs::remove_file(&env_file).expect("Cannot remove old .env file");
    }

    let env_content = format!("DATABASE_URL=\"{0}\"", db_url);
    fs::write(&env_file, env_content).expect("Cannot write .env variable");
    println!(".env file created");

    // Sometimes .env file is not used in Windows.
    println!("cargo:rustc-env=DATABASE_URL={db_url}");
    unsafe {
        std::env::set_var("DATABASE_URL", &db_url);
    }
    println!("Environment variable set");

    if db_path.exists() {
        fs::remove_file(&db_path).expect("Cannot remove database");
        println!("removed previous temp.db file");
    }

    let options = SqliteConnectOptions::from_str(&db_url)
        .expect("Could not create sqlite connect options!")
        .create_if_missing(true);
    let pool = SqlitePoolOptions::new()
        .connect_with(options)
        .await
        .expect("Cannot connect to database");
    sqlx::migrate!("./migrations/")
        .run(&pool)
        .await
        .expect("Error applying the migrations!");
}
