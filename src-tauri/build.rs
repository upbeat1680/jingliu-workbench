fn main() {
    let manifest = tauri_build::AppManifest::new().commands(&["open_project", "save_project"]);

    // The manifest generates permission definitions. Grant only these two to
    // local content in the main window; the checked-in capability grants none.
    let out = std::env::var("OUT_DIR").expect("missing Cargo output directory");
    assert!(
        !out.contains(['*', '?', '[', ']']),
        "ambiguous capability path"
    );
    let capability = format!("{out}/project-files.json");
    std::fs::write(
        &capability,
        r#"{
            "identifier": "project-files",
            "local": true,
            "windows": ["main"],
            "permissions": ["allow-open-project", "allow-save-project"]
        }"#,
    )
    .expect("cannot write project file capability");

    println!("cargo:rerun-if-changed=build.rs");
    let attributes = tauri_build::Attributes::new()
        .app_manifest(manifest)
        .capabilities_path_pattern(capability.leak());
    tauri_build::try_build(attributes).expect("failed to build ScriptureFlow");
}
