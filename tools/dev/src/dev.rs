// SPDX-License-Identifier: AGPL-3.0-or-later

use crate::gateway::{build_gateway_cluster_nodes, setup_gateway_config};
use crate::manifest::{
    ADMIN_PORT, ADMIN_UI_PORT, ANY_HOST, API_PORT, APP_PORT, APP_PROXY_PORT,
    DEV_PROXY_GATEWAY_PORTS_ENV, DEV_PROXY_PORT, GATEWAY_PORT, LOOPBACK_HOST,
    MEDIA_PROXY_PORT, PUSH_PORT, SIDRA_SERVICE_PORT, rust_services,
};
use crate::object_store::s3_endpoint;
use crate::paths::{DESKTOP_DIR, DEV_STATE_DIR, ROOT};
use crate::proc::{
    AwaitOutcome, PNPM_INSTALL_ENV, RESTART_LIMIT, RESTART_WINDOW, RunOptions, ShutdownSignal,
    await_or_shutdown, configure_process_group, format_command, merged_env, prefix_output,
    restart_budget_exceeded, run_command_interruptible, wait_http,
};
use anyhow::{Context, Result, bail};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, VecDeque};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};
use tokio::time::sleep;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DevTask {
    pub name: &'static str,
    pub args: Vec<String>,
    pub cwd: PathBuf,
    pub env: Vec<(String, Option<String>)>,
}

const DEFAULT_TASKS: &[&str] = &[
    "services",
    "media",
    "sidra-service",
    "admin",
    "admin-ui",
    "api",
    "push",
    "gateway-single",
    "worker",
    "app",
    "app-proxy",
    "proxy",
];

const JS_DEPENDENCY_TASKS: &[&str] = &["api", "worker", "app", "admin", "admin-ui"];
const OBJECT_STORE_TASKS: &[&str] = &["api", "worker", "media"];
const CLOUDFLARE_TUNNEL_TASK: &str = "cloudflare-tunnel";
const OBJECT_STORE_STARTUP_REPAIR_TIMEOUT_SECS: u64 = 60;
const DEFAULT_OBJECT_STORE_MONITOR_INTERVAL_SECS: u64 = 15;

pub async fn run_dev(task_names: &[String], cloudflare_tunnel: bool) -> Result<i32> {
    let mut tasks = task_table()?;
    let selected = if task_names.is_empty() {
        DEFAULT_TASKS
            .iter()
            .map(|name| (*name).to_owned())
            .collect::<Vec<_>>()
    } else {
        task_names.to_owned()
    };
    let selected = normalize_selected_tasks(selected, cloudflare_tunnel);
    let unknown = selected
        .iter()
        .filter(|name| !tasks.contains_key(name.as_str()))
        .cloned()
        .collect::<Vec<_>>();
    if !unknown.is_empty() {
        let available = tasks.keys().copied().collect::<Vec<_>>().join(", ");
        bail!(
            "Unknown dev task(s): {}. Available: {available}",
            unknown.join(", ")
        );
    }
    let gateway_readiness_port = configure_gateway_proxy_ports(&mut tasks, &selected)?;
    let mut shutdown = ShutdownSignal::new()?;
    match ensure_js_dependencies_if_needed(&selected, &mut shutdown).await? {
        AwaitOutcome::Completed(()) => {}
        AwaitOutcome::Shutdown(signal) => {
            println!("Received {signal}; stopping dev startup...");
            return Ok(0);
        }
    }
    match await_or_shutdown(&mut shutdown, ensure_object_store_if_needed(&selected)).await {
        AwaitOutcome::Completed(result) => result?,
        AwaitOutcome::Shutdown(signal) => {
            println!("Received {signal}; stopping dev startup...");
            return Ok(0);
        }
    }
    match await_or_shutdown(&mut shutdown, wait_for_search_backend_if_needed(&selected)).await {
        AwaitOutcome::Completed(result) => result?,
        AwaitOutcome::Shutdown(signal) => {
            println!("Received {signal}; stopping dev startup...");
            return Ok(0);
        }
    }
    setup_gateway_config()?;
    let mut processes = Vec::new();
    let mut task_names = Vec::new();
    let mut task_specs = Vec::new();
    let mut task_restarts = Vec::new();
    let monitor_object_store = selected_needs_object_store(&selected);
    let object_store_monitor_interval = object_store_monitor_interval();
    let mut next_object_store_check = Instant::now() + object_store_monitor_interval;
    let selected_for_readiness = selected.clone();
    let full_stack = task_names_are_default(&selected_for_readiness);
    for name in selected {
        if name == CLOUDFLARE_TUNNEL_TASK {
            match await_or_shutdown(
                &mut shutdown,
                wait_for_cloudflare_tunnel_routes(&mut processes, &selected_for_readiness),
            )
            .await
            {
                AwaitOutcome::Completed(Ok(())) => {}
                AwaitOutcome::Completed(Err(error)) => {
                    crate::gateway::stop_processes(&mut processes);
                    return Err(error);
                }
                AwaitOutcome::Shutdown(signal) => {
                    println!("Received {signal}; stopping dev tasks...");
                    crate::gateway::stop_processes(&mut processes);
                    return Ok(0);
                }
            }
        }
        let mut task = tasks.get(name.as_str()).expect("validated task").clone();
        if full_stack && name == "services" {
            task.args.push("--include-dev-sidecars".to_owned());
        }
        let process = match start_task(&task) {
            Ok(process) => process,
            Err(error) => {
                crate::gateway::stop_processes(&mut processes);
                return Err(error);
            }
        };
        processes.push(process);
        task_names.push(name.clone());
        task_specs.push(task);
        task_restarts.push(VecDeque::new());
        if name == "services" {
            match await_or_shutdown(&mut shutdown, wait_for_rust_services(&mut processes)).await {
                AwaitOutcome::Completed(Ok(())) => {}
                AwaitOutcome::Completed(Err(error)) => {
                    crate::gateway::stop_processes(&mut processes);
                    return Err(error);
                }
                AwaitOutcome::Shutdown(signal) => {
                    println!("Received {signal}; stopping dev tasks...");
                    crate::gateway::stop_processes(&mut processes);
                    return Ok(0);
                }
            }
        }
        if name == "gateway" || name == "gateway-single" {
            match await_or_shutdown(
                &mut shutdown,
                wait_for_gateway(&mut processes, gateway_readiness_port),
            )
            .await
            {
                AwaitOutcome::Completed(Ok(())) => {}
                AwaitOutcome::Completed(Err(error)) => {
                    crate::gateway::stop_processes(&mut processes);
                    return Err(error);
                }
                AwaitOutcome::Shutdown(signal) => {
                    println!("Received {signal}; stopping dev tasks...");
                    crate::gateway::stop_processes(&mut processes);
                    return Ok(0);
                }
            }
        }
        if name == "api" {
            match await_or_shutdown(&mut shutdown, wait_for_api(&mut processes)).await {
                AwaitOutcome::Completed(Ok(())) => {}
                AwaitOutcome::Completed(Err(error)) => {
                    crate::gateway::stop_processes(&mut processes);
                    return Err(error);
                }
                AwaitOutcome::Shutdown(signal) => {
                    println!("Received {signal}; stopping dev tasks...");
                    crate::gateway::stop_processes(&mut processes);
                    return Ok(0);
                }
            }
        }
    }
    if full_stack {
        println!("Waiting for the platform, API, gateway, media, and admin to become ready...");
        let readiness = async {
            wait_for_cloudflare_tunnel_routes(&mut processes, &selected_for_readiness).await?;
            wait_http_for_dev_tasks(
                &mut processes,
                "admin UI",
                &format!("http://127.0.0.1:{ADMIN_UI_PORT}/@vite/client"),
                300,
            )
            .await
        };
        match await_or_shutdown(&mut shutdown, readiness).await {
            AwaitOutcome::Completed(Ok(())) => {
                println!("\nSidra web services are ready:");
                println!("  Web app:       http://localhost:8088");
                println!("  Admin UI:      http://localhost:{ADMIN_UI_PORT}");
                println!("  Admin backend: http://localhost:{ADMIN_PORT}");
                println!("  API:           http://localhost:8080");
                println!("  Gateway:       http://localhost:8771");
                println!("  Media:         http://localhost:8082");
                println!("  Desktop:       opens on Windows after host readiness checks");
            }
            AwaitOutcome::Completed(Err(error)) => {
                crate::gateway::stop_processes(&mut processes);
                return Err(error);
            }
            AwaitOutcome::Shutdown(signal) => {
                println!("Received {signal}; stopping dev tasks...");
                crate::gateway::stop_processes(&mut processes);
                return Ok(0);
            }
        }
    }
    loop {
        if let Err(error) =
            restart_exited_tasks(&mut processes, &task_names, &task_specs, &mut task_restarts)
        {
            crate::gateway::stop_processes(&mut processes);
            return Err(error);
        }
        if monitor_object_store && Instant::now() >= next_object_store_check {
            match await_or_shutdown(&mut shutdown, monitor_object_store_dependency()).await {
                AwaitOutcome::Completed(Ok(())) => {}
                AwaitOutcome::Completed(Err(error)) => {
                    crate::gateway::stop_processes(&mut processes);
                    return Err(error);
                }
                AwaitOutcome::Shutdown(signal) => {
                    println!("Received {signal}; stopping dev tasks...");
                    crate::gateway::stop_processes(&mut processes);
                    return Ok(0);
                }
            }
            next_object_store_check = Instant::now() + object_store_monitor_interval;
        }
        tokio::select! {
            signal = shutdown.recv() => {
                println!("Received {signal}; stopping dev tasks...");
                crate::gateway::stop_processes(&mut processes);
                return Ok(0);
            }
            _ = sleep(Duration::from_millis(500)) => {}
        }
    }
}

fn task_names_are_default(selected: &[String]) -> bool {
    DEFAULT_TASKS
        .iter()
        .all(|name| selected.iter().any(|task| task == name))
}

fn configure_gateway_proxy_ports(
    tasks: &mut BTreeMap<&'static str, DevTask>,
    selected: &[String],
) -> Result<u16> {
    let cluster_selected = selected.iter().any(|name| name == "gateway");
    let single_selected = selected.iter().any(|name| name == "gateway-single");
    if cluster_selected && single_selected {
        bail!("Select either `gateway` or `gateway-single`, not both");
    }
    let ports = if cluster_selected {
        build_gateway_cluster_nodes()?
            .into_iter()
            .filter(|node| node.role == "websocket")
            .map(|node| node.http_port)
            .collect::<Vec<_>>()
    } else {
        vec![GATEWAY_PORT]
    };
    let value = ports
        .iter()
        .map(u16::to_string)
        .collect::<Vec<_>>()
        .join(",");
    let proxy = tasks
        .get_mut("proxy")
        .context("dev task table is missing the proxy task")?;
    proxy
        .env
        .push((DEV_PROXY_GATEWAY_PORTS_ENV.to_owned(), Some(value)));
    Ok(*ports.first().expect("gateway proxy ports are non-empty"))
}

async fn ensure_object_store_if_needed(selected: &[String]) -> Result<()> {
    if !selected_needs_object_store(selected) {
        return Ok(());
    }
    crate::media_proxy::ensure_dev_object_store(true, OBJECT_STORE_STARTUP_REPAIR_TIMEOUT_SECS)
        .await
}

async fn monitor_object_store_dependency() -> Result<()> {
    if check_object_store_endpoint().await.is_ok() {
        return Ok(());
    }
    eprintln!("Dev object store became unreachable; attempting SeaweedFS repair.");
    if let Err(error) =
        crate::media_proxy::ensure_dev_object_store(true, OBJECT_STORE_STARTUP_REPAIR_TIMEOUT_SECS)
            .await
    {
        bail!(
            "Dev object store is unreachable and automatic repair failed: {error}\nRun `sidra-dev media-proxy doctor --repair` inside the devcontainer, then restart `sidra-dev dev`."
        );
    }
    println!("Dev object store recovered.");
    Ok(())
}

async fn check_object_store_endpoint() -> Result<()> {
    let endpoint = s3_endpoint();
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(3))
        .build()?;
    match client.get(&endpoint).send().await {
        Ok(response) if response.status().as_u16() < 500 => Ok(()),
        Ok(response) => bail!(
            "SeaweedFS S3 endpoint {endpoint} returned HTTP {}",
            response.status()
        ),
        Err(error) => bail!("SeaweedFS S3 endpoint {endpoint} is unreachable: {error}"),
    }
}

fn restart_exited_tasks(
    processes: &mut [Child],
    task_names: &[String],
    task_specs: &[DevTask],
    task_restarts: &mut [VecDeque<Instant>],
) -> Result<()> {
    for (index, process) in processes.iter_mut().enumerate() {
        let Some(status) = process.try_wait()? else {
            continue;
        };
        crate::gateway::stop_child_processes(&mut [process]);
        if restart_budget_exceeded(&mut task_restarts[index], Instant::now()) {
            bail!(
                "Dev task {} exited with {status} after {RESTART_LIMIT} restarts within {}s; giving up",
                task_names[index],
                RESTART_WINDOW.as_secs()
            );
        }
        println!(
            "Dev task {} exited with {status}; restarting task",
            task_names[index]
        );
        *process = start_task(&task_specs[index])?;
    }
    Ok(())
}

fn normalize_selected_tasks(mut selected: Vec<String>, cloudflare_tunnel: bool) -> Vec<String> {
    let wants_cloudflare_tunnel =
        cloudflare_tunnel || selected.iter().any(|name| name == CLOUDFLARE_TUNNEL_TASK);
    if !wants_cloudflare_tunnel {
        return selected;
    }
    selected.retain(|name| name != CLOUDFLARE_TUNNEL_TASK);
    selected.push(CLOUDFLARE_TUNNEL_TASK.to_owned());
    selected
}

pub fn task_table() -> Result<BTreeMap<&'static str, DevTask>> {
    let self_tool = self_tool_command()?;
    let api_dir = ROOT.join("services/api");
    let api_tsx = api_dir.join("node_modules/.bin/tsx");
    let api_tsx_watcher = ROOT.join("tools/dev/watch_tsx.mjs");
    let app_dir = ROOT.join("apps/web");
    let app_dev_server = ROOT.join("tools/ci/run.sh");
    let public_url = public_url();
    let admin_endpoint = std::env::var("SIDRA_ADMIN_ENDPOINT")
        .unwrap_or_else(|_| format!("http://localhost:{ADMIN_UI_PORT}"));
    let mut tasks = BTreeMap::new();
    let mut insert = |task: DevTask| {
        tasks.insert(task.name, task);
    };
    insert(DevTask {
        name: "proxy",
        args: tool_args(&self_tool, &["proxy"]),
        cwd: ROOT.clone(),
        env: Vec::new(),
    });
    insert(DevTask {
        name: CLOUDFLARE_TUNNEL_TASK,
        args: tool_args(&self_tool, &["tunnel", "run"]),
        cwd: ROOT.clone(),
        env: Vec::new(),
    });
    insert(DevTask {
        name: "api",
        args: vec![
            "node".to_owned(),
            api_tsx_watcher.display().to_string(),
            api_tsx.display().to_string(),
            "src/AppEntrypoint.ts".to_owned(),
        ],
        cwd: api_dir.clone(),
        env: vec![
            (
                "SIDRA_ADMIN_ENDPOINT".to_owned(),
                Some(admin_endpoint.clone()),
            ),
            (
                "SIDRA_S3_PUBLIC_ENDPOINT".to_owned(),
                Some(public_url.clone()),
            ),
            (
                "SIDRA_PROFILE_SERVICE_URL".to_owned(),
                Some(format!("http://{LOOPBACK_HOST}:{SIDRA_SERVICE_PORT}")),
            ),
            (
                "SIDRA_S3_FORCE_PATH_STYLE".to_owned(),
                Some(
                    std::env::var("SIDRA_S3_FORCE_PATH_STYLE")
                        .unwrap_or_else(|_| "true".to_owned()),
                ),
            ),
            (
                "SIDRA_DISABLE_RATE_LIMITS".to_owned(),
                Some("true".to_owned()),
            ),
            (
                "SIDRA_RELAX_REGISTRATION_RATE_LIMITS".to_owned(),
                Some("true".to_owned()),
            ),
        ],
    });
    insert(DevTask {
        name: "worker",
        args: vec![
            "node".to_owned(),
            api_tsx_watcher.display().to_string(),
            api_tsx.display().to_string(),
            "src/WorkerEntrypoint.ts".to_owned(),
        ],
        cwd: api_dir,
        env: vec![(
            "SIDRA_ADMIN_ENDPOINT".to_owned(),
            Some(admin_endpoint.clone()),
        )],
    });
    insert(DevTask {
        name: "app",
        args: vec![
            app_dev_server.display().to_string(),
            "app-dev-server".to_owned(),
        ],
        cwd: app_dir,
        env: vec![
            ("TOKIO_WORKER_THREADS".to_owned(), Some("4".to_owned())),
            ("RAYON_NUM_THREADS".to_owned(), Some("4".to_owned())),
            (
                "SIDRA_ADMIN_ENDPOINT".to_owned(),
                Some(admin_endpoint.clone()),
            ),
            ("SIDRA_APP_DEV_PORT".to_owned(), Some(APP_PORT.to_string())),
            (
                "SIDRA_DEV_PROXY_PORT".to_owned(),
                Some(DEV_PROXY_PORT.to_string()),
            ),
            (
                "SIDRA_STATIC_CDN_ENDPOINT".to_owned(),
                Some(public_url.clone()),
            ),
            (
                "PUBLIC_STATIC_CDN_ENDPOINT".to_owned(),
                Some(public_url.clone()),
            ),
        ],
    });
    insert(DevTask {
        name: "app-proxy",
        args: strings(&["cargo", "run", "-p", "sidra_app_proxy"]),
        cwd: ROOT.clone(),
        env: vec![
            (
                "SIDRA_APP_PROXY_INDEX_UPSTREAM_URL".to_owned(),
                Some(format!("http://{LOOPBACK_HOST}:{APP_PORT}/")),
            ),
            (
                "SIDRA_APP_PROXY_PORT".to_owned(),
                Some(APP_PROXY_PORT.to_string()),
            ),
            (
                "SIDRA_STATIC_CDN_ENDPOINT".to_owned(),
                Some(public_url.clone()),
            ),
            (
                "SIDRA_STATIC_DIR".to_owned(),
                Some("assets/static".to_owned()),
            ),
            (
                "SIDRA_CSP_EXTRA_CONNECT_SRC".to_owned(),
                Some(format!("ws://localhost:{DEV_PROXY_PORT}")),
            ),
            ("RELEASE_CHANNEL".to_owned(), Some("canary".to_owned())),
        ],
    });
    insert(DevTask {
        name: "media",
        args: strings(&[
            "cargo",
            "run",
            "-p",
            "sidra-media-proxy",
            "--bin",
            "sidra-media-proxy",
            "--",
            "--bind-host",
            ANY_HOST,
            "--port",
            &MEDIA_PROXY_PORT.to_string(),
            "--mode",
            "upload",
            "--storage-backend",
            "s3",
        ]),
        cwd: ROOT.clone(),
        env: Vec::new(),
    });
    insert(DevTask {
        name: "push",
        args: strings(&[
            "cargo",
            "run",
            "-p",
            "sidra-push",
            "--bin",
            "sidra-push",
            "--",
            "--bind-host",
            ANY_HOST,
            "--port",
            &PUSH_PORT.to_string(),
        ]),
        cwd: ROOT.clone(),
        env: Vec::new(),
    });
    insert(DevTask {
        name: "services",
        args: tool_args(&self_tool, &["rust-services"]),
        cwd: ROOT.clone(),
        env: Vec::new(),
    });
    insert(DevTask {
        name: "gateway",
        args: tool_args(&self_tool, &["gateway"]),
        cwd: ROOT.clone(),
        env: vec![
            (
                "SIDRA_DISABLE_RATE_LIMITS".to_owned(),
                Some("true".to_owned()),
            ),
            (
                "REBAR_SKIP_PROJECT_PLUGINS".to_owned(),
                Some("1".to_owned()),
            ),
        ],
    });
    insert(DevTask {
        name: "gateway-single",
        args: tool_args(&self_tool, &["gateway", "single"]),
        cwd: ROOT.clone(),
        env: vec![
            (
                "SIDRA_DISABLE_RATE_LIMITS".to_owned(),
                Some("true".to_owned()),
            ),
            (
                "REBAR_SKIP_PROJECT_PLUGINS".to_owned(),
                Some("1".to_owned()),
            ),
        ],
    });
    insert(DevTask {
        name: "admin",
        args: strings(&[
            "cargo",
            "watch",
            "--no-dot-ignores",
            "-w",
            "apps/admin/src",
            "-w",
            "apps/admin/Cargo.toml",
            "-w",
            "apps/admin/build.rs",
            "-w",
            "apps/admin/openapi-admin.json",
            "-x",
            "run -p sidra_admin",
        ]),
        cwd: ROOT.clone(),
        env: vec![
            ("SIDRA_ADMIN_HOST".to_owned(), Some("0.0.0.0".to_owned())),
            ("SIDRA_ADMIN_ENDPOINT".to_owned(), Some(admin_endpoint)),
            ("SIDRA_ADMIN_PORT".to_owned(), Some(ADMIN_PORT.to_string())),
            (
                "SIDRA_API_ENDPOINT".to_owned(),
                Some(format!("{public_url}/api")),
            ),
            ("SIDRA_APP_ENDPOINT".to_owned(), Some(public_url.clone())),
            (
                "SIDRA_MEDIA_ENDPOINT".to_owned(),
                Some(format!("{public_url}/media")),
            ),
            ("SIDRA_STATIC_CDN_ENDPOINT".to_owned(), Some(public_url)),
        ],
    });
    insert(DevTask {
        name: "admin-ui",
        args: strings(&["pnpm", "--filter", "sidra_admin", "dev:ui"]),
        cwd: ROOT.clone(),
        env: vec![
            ("SIDRA_ADMIN_UI_HOST".to_owned(), Some(ANY_HOST.to_owned())),
            (
                "SIDRA_ADMIN_UI_TARGET".to_owned(),
                Some(format!("http://{LOOPBACK_HOST}:{ADMIN_PORT}")),
            ),
            (
                "SIDRA_ADMIN_UI_PORT".to_owned(),
                Some(ADMIN_UI_PORT.to_string()),
            ),
        ],
    });
    insert(DevTask {
        name: "sidra-service",
        args: vec![
            "bun".to_owned(),
            "run".to_owned(),
            ROOT.join("services/profile/service/server.ts")
                .display()
                .to_string(),
        ],
        cwd: ROOT.join("services/profile/service"),
        env: vec![
            ("HOST".to_owned(), Some(ANY_HOST.to_owned())),
            ("PORT".to_owned(), Some(SIDRA_SERVICE_PORT.to_string())),
            (
                "DATA_DIR".to_owned(),
                Some(ROOT.join(".sidra/dev/profile-service").display().to_string()),
            ),
            (
                "SIDRA_API_URL".to_owned(),
                Some(format!("http://{LOOPBACK_HOST}:{API_PORT}")),
            ),
            (
                "SIDRA_ORIGIN".to_owned(),
                Some(format!("http://localhost:{DEV_PROXY_PORT}")),
            ),
            (
                "SIDRA_CLIENT_ORIGINS".to_owned(),
                Some(format!(
                    "http://localhost:{DEV_PROXY_PORT},http://127.0.0.1:{DEV_PROXY_PORT}"
                )),
            ),
            (
                "SIDRA_FRAME_ASSET_DIR".to_owned(),
                Some(ROOT.join("services/profile/frames").display().to_string()),
            ),
            (
                "SIDRA_EFFECT_ASSET_DIR".to_owned(),
                Some(ROOT.join("services/profile/effects").display().to_string()),
            ),
        ],
    });
    insert(DevTask {
        name: "desktop",
        args: tool_args(&self_tool, &["desktop", "run"]),
        cwd: DESKTOP_DIR.clone(),
        env: Vec::new(),
    });
    Ok(tasks)
}

async fn wait_for_search_backend_if_needed(selected: &[String]) -> Result<()> {
    if !selected
        .iter()
        .any(|name| name == "api" || name == "worker")
    {
        return Ok(());
    }
    let env = merged_env(None, true)?;
    let backend = SearchBackend::from_env(&env)?;
    let search_url = env
        .get("SIDRA_SEARCH_URL")
        .filter(|url| !url.trim().is_empty())
        .context("Missing SIDRA_SEARCH_URL for the selected search backend")?;
    wait_http(backend.label(), search_url, 120).await
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum SearchBackend {
    Elasticsearch,
    Meilisearch,
}

impl SearchBackend {
    fn from_env(env: &BTreeMap<String, String>) -> Result<Self> {
        match env.get("SIDRA_SEARCH_ENGINE").map(String::as_str) {
            Some("elasticsearch") => Ok(Self::Elasticsearch),
            Some("meilisearch") => Ok(Self::Meilisearch),
            Some(engine) => bail!(
                "Unsupported SIDRA_SEARCH_ENGINE value {engine:?}; expected `meilisearch` or `elasticsearch`"
            ),
            None => {
                bail!("Missing SIDRA_SEARCH_ENGINE; expected `meilisearch` or `elasticsearch`")
            }
        }
    }

    fn label(self) -> &'static str {
        match self {
            Self::Elasticsearch => "Elasticsearch",
            Self::Meilisearch => "Meilisearch",
        }
    }
}

fn self_tool_command() -> Result<Vec<String>> {
    Ok(vec![std::env::current_exe()?.display().to_string()])
}

fn tool_args(self_tool: &[String], args: &[&str]) -> Vec<String> {
    let mut command = self_tool.to_vec();
    command.extend(args.iter().map(|arg| (*arg).to_owned()));
    command
}

fn strings(args: &[&str]) -> Vec<String> {
    args.iter().map(|arg| (*arg).to_owned()).collect()
}

fn public_url() -> String {
    std::env::var("SIDRA_PUBLIC_URL")
        .unwrap_or_else(|_| format!("http://localhost:{DEV_PROXY_PORT}"))
}

async fn ensure_js_dependencies_if_needed(
    selected: &[String],
    shutdown: &mut ShutdownSignal,
) -> Result<AwaitOutcome<()>> {
    if selected_needs_js_dependency_preflight(selected) && !js_dependencies_are_current()? {
        match run_command_interruptible(
            &["pnpm", "install", "--frozen-lockfile"],
            RunOptions {
                env: PNPM_INSTALL_ENV
                    .iter()
                    .map(|(key, value)| ((*key).to_owned(), Some((*value).to_owned())))
                    .collect(),
                ..RunOptions::default()
            },
            shutdown,
        )
        .await?
        {
            AwaitOutcome::Completed(_) => write_js_dependency_marker()?,
            AwaitOutcome::Shutdown(signal) => return Ok(AwaitOutcome::Shutdown(signal)),
        }
    }
    Ok(AwaitOutcome::Completed(()))
}

fn js_dependencies_are_current() -> Result<bool> {
    if !ROOT.join("node_modules/.modules.yaml").is_file() {
        return Ok(false);
    }
    let marker_path = DEV_STATE_DIR.join("pnpm-install.sha256");
    let installed_hash = match fs::read_to_string(&marker_path) {
        Ok(hash) => hash,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(false),
        Err(error) => {
            return Err(error).with_context(|| format!("failed to read {}", marker_path.display()));
        }
    };
    let fingerprint = pnpm_install_fingerprint()?;
    if installed_hash.trim() == fingerprint {
        return Ok(true);
    }
    if installed_hash.trim() == legacy_pnpm_install_fingerprint()? {
        fs::write(&marker_path, fingerprint)
            .with_context(|| format!("failed to update {}", marker_path.display()))?;
        return Ok(true);
    }
    Ok(false)
}

pub(crate) fn write_js_dependency_marker() -> Result<()> {
    fs::create_dir_all(DEV_STATE_DIR.as_path())
        .with_context(|| format!("failed to create {}", DEV_STATE_DIR.display()))?;
    let marker_path = DEV_STATE_DIR.join("pnpm-install.sha256");
    fs::write(&marker_path, pnpm_install_fingerprint()?)
        .with_context(|| format!("failed to write {}", marker_path.display()))
}

fn pnpm_install_fingerprint() -> Result<String> {
    let mut hasher = Sha256::new();
    let package_path = ROOT.join("package.json");
    let package = fs::read(&package_path)
        .with_context(|| format!("failed to read {}", package_path.display()))?;
    hasher.update(dependency_manifest_fingerprint_input(&package)?);
    for relative_path in ["pnpm-workspace.yaml", "pnpm-lock.yaml"] {
        let path = ROOT.join(relative_path);
        let contents =
            fs::read(&path).with_context(|| format!("failed to read {}", path.display()))?;
        hasher.update(relative_path.as_bytes());
        hasher.update(contents);
    }
    Ok(hex::encode(hasher.finalize()))
}

fn legacy_pnpm_install_fingerprint() -> Result<String> {
    let mut hasher = Sha256::new();
    for relative_path in ["package.json", "pnpm-workspace.yaml", "pnpm-lock.yaml"] {
        let path = ROOT.join(relative_path);
        let contents =
            fs::read(&path).with_context(|| format!("failed to read {}", path.display()))?;
        hasher.update(relative_path.as_bytes());
        hasher.update(contents);
    }
    Ok(hex::encode(hasher.finalize()))
}

fn dependency_manifest_fingerprint_input(package: &[u8]) -> Result<Vec<u8>> {
    let manifest: serde_json::Value =
        serde_json::from_slice(package).context("failed to parse root package.json")?;
    let fields = [
        "dependencies",
        "devDependencies",
        "optionalDependencies",
        "peerDependencies",
        "packageManager",
        "pnpm",
    ];
    let relevant: BTreeMap<_, _> = fields
        .into_iter()
        .filter_map(|field| manifest.get(field).map(|value| (field, value)))
        .collect();
    Ok(serde_json::to_vec(&relevant)?)
}

fn selected_needs_js_dependency_preflight(selected: &[String]) -> bool {
    selected
        .iter()
        .any(|name| JS_DEPENDENCY_TASKS.contains(&name.as_str()))
}

fn selected_needs_object_store(selected: &[String]) -> bool {
    selected
        .iter()
        .any(|name| OBJECT_STORE_TASKS.contains(&name.as_str()))
}

fn object_store_monitor_interval() -> Duration {
    let seconds = std::env::var("SIDRA_DEV_OBJECT_STORE_MONITOR_INTERVAL_SECS")
        .ok()
        .and_then(|value| value.parse::<u64>().ok())
        .filter(|value| *value > 0)
        .unwrap_or(DEFAULT_OBJECT_STORE_MONITOR_INTERVAL_SECS);
    Duration::from_secs(seconds)
}

fn start_task(task: &DevTask) -> Result<Child> {
    let env = merged_env(Some(&task.env), true)?;
    println!("[{}] $ {}", task.name, format_command(&task.args));
    let mut command = Command::new(&task.args[0]);
    command
        .args(&task.args[1..])
        .current_dir(&task.cwd)
        .env_clear()
        .envs(env)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    configure_process_group(&mut command);
    let mut child = command.spawn()?;
    if let Some(stdout) = child.stdout.take() {
        let label = task.name.to_owned();
        std::thread::spawn(move || prefix_output(&label, stdout));
    }
    if let Some(stderr) = child.stderr.take() {
        let label = task.name.to_owned();
        std::thread::spawn(move || prefix_output(&label, stderr));
    }
    Ok(child)
}

async fn wait_for_rust_services(processes: &mut [Child]) -> Result<()> {
    let timeout = std::env::var("SIDRA_DEV_RUST_SERVICE_READY_TIMEOUT")
        .ok()
        .and_then(|value| value.parse().ok())
        .unwrap_or(240);
    let services_index = processes
        .len()
        .checked_sub(1)
        .expect("services process was just pushed");
    let deadline = Instant::now() + Duration::from_secs(timeout);
    for spec in rust_services() {
        for (mode, port) in [("router", spec.port_base), ("shard", spec.port_base + 1)] {
            let name = format!("Rust service {}:{mode}", spec.name);
            wait_http_with_startup_checks_until(
                processes,
                services_index,
                &name,
                &format!("http://{LOOPBACK_HOST}:{port}/_health"),
                deadline,
            )
            .await?;
        }
    }
    Ok(())
}

async fn wait_for_gateway(processes: &mut [Child], port: u16) -> Result<()> {
    let timeout = std::env::var("SIDRA_DEV_GATEWAY_READY_TIMEOUT")
        .ok()
        .and_then(|value| value.parse().ok())
        .unwrap_or(180);
    let gateway_index = processes
        .len()
        .checked_sub(1)
        .expect("gateway process was just pushed");
    wait_http_with_startup_checks(
        processes,
        gateway_index,
        "Gateway",
        &format!("http://{LOOPBACK_HOST}:{port}/_health/ready"),
        timeout,
    )
    .await
}

async fn wait_for_api(processes: &mut [Child]) -> Result<()> {
    let timeout = std::env::var("SIDRA_DEV_API_READY_TIMEOUT")
        .ok()
        .and_then(|value| value.parse().ok())
        .unwrap_or(180);
    let api_index = processes
        .len()
        .checked_sub(1)
        .expect("api process was just pushed");
    wait_http_with_startup_checks(
        processes,
        api_index,
        "API",
        &format!("http://{LOOPBACK_HOST}:{API_PORT}/_health"),
        timeout,
    )
    .await
}

async fn wait_for_cloudflare_tunnel_routes(
    processes: &mut [Child],
    selected: &[String],
) -> Result<()> {
    let timeout = std::env::var("SIDRA_CLOUDFLARE_TUNNEL_ROUTE_READY_TIMEOUT")
        .ok()
        .and_then(|value| value.parse().ok())
        .unwrap_or(300);
    let base_url = format!("http://{LOOPBACK_HOST}:{DEV_PROXY_PORT}");
    let has_task = |task: &str| selected.iter().any(|name| name == task);
    if has_task("api") {
        wait_http_for_dev_tasks(
            processes,
            "dev proxy api",
            &format!("{base_url}/api/_health"),
            timeout,
        )
        .await?;
    }
    if has_task("media") {
        wait_http_for_dev_tasks(
            processes,
            "dev proxy media",
            &format!("{base_url}/media/_health"),
            timeout,
        )
        .await?;
    }
    if has_task("gateway") || has_task("gateway-single") {
        wait_http_for_dev_tasks(
            processes,
            "dev proxy gateway",
            &format!("{base_url}/gateway/_health"),
            timeout,
        )
        .await?;
    }
    if has_task("admin") {
        wait_http_for_dev_tasks(
            processes,
            "admin",
            &format!("http://{LOOPBACK_HOST}:{ADMIN_PORT}/_health"),
            timeout,
        )
        .await?;
    }
    if has_task("app") && has_task("app-proxy") {
        wait_http_for_dev_tasks(
            processes,
            "platform dev server",
            &format!("http://{LOOPBACK_HOST}:{APP_PORT}/assets/main.js"),
            timeout,
        )
        .await?;
        wait_http_for_dev_tasks(processes, "dev proxy app", &format!("{base_url}/"), timeout)
            .await?;
    }
    Ok(())
}

async fn wait_http_for_dev_tasks(
    processes: &mut [Child],
    name: &str,
    url: &str,
    timeout_secs: u64,
) -> Result<()> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(5))
        .build()?;
    let deadline = Instant::now() + Duration::from_secs(timeout_secs);
    let mut last_error = None;
    while Instant::now() < deadline {
        check_dev_startup_processes(processes, name)?;
        match client.get(url).send().await {
            Ok(response) if response.status().is_success() => {
                println!("{name} is reachable at {url}");
                return Ok(());
            }
            Ok(response) => last_error = Some(format!("HTTP {}", response.status())),
            Err(error) => last_error = Some(error.to_string()),
        }
        sleep(Duration::from_secs(2)).await;
    }
    check_dev_startup_processes(processes, name)?;
    bail!(
        "Timed out waiting for {name} at {url}: {}",
        last_error.unwrap_or_else(|| "unknown error".to_owned())
    );
}

async fn wait_http_with_startup_checks(
    processes: &mut [Child],
    watched_index: usize,
    name: &str,
    url: &str,
    timeout_secs: u64,
) -> Result<()> {
    wait_http_with_startup_checks_until(
        processes,
        watched_index,
        name,
        url,
        Instant::now() + Duration::from_secs(timeout_secs),
    )
    .await
}

async fn wait_http_with_startup_checks_until(
    processes: &mut [Child],
    watched_index: usize,
    name: &str,
    url: &str,
    deadline: Instant,
) -> Result<()> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(5))
        .build()?;
    let mut last_error = None;
    while Instant::now() < deadline {
        check_startup_task_processes(processes, watched_index, name)?;
        match client.get(url).send().await {
            Ok(response) if response.status().is_success() => {
                println!("{name} is reachable at {url}");
                return Ok(());
            }
            Ok(response) => last_error = Some(format!("HTTP {}", response.status())),
            Err(error) => last_error = Some(error.to_string()),
        }
        sleep(Duration::from_secs(2)).await;
    }
    check_startup_task_processes(processes, watched_index, name)?;
    bail!(
        "Timed out waiting for {name} at {url}: {}",
        last_error.unwrap_or_else(|| "unknown error".to_owned())
    );
}

fn check_dev_startup_processes(processes: &mut [Child], waiting_for: &str) -> Result<()> {
    for process in processes {
        if let Some(status) = process.try_wait()? {
            let code = status.code().unwrap_or(1);
            bail!("Dev task exited with status {code} before {waiting_for} became ready");
        }
    }
    Ok(())
}

fn check_startup_task_processes(
    processes: &mut [Child],
    watched_index: usize,
    waiting_for: &str,
) -> Result<()> {
    for (index, process) in processes.iter_mut().enumerate() {
        if let Some(status) = process.try_wait()? {
            let code = status.code().unwrap_or(1);
            if index == watched_index {
                bail!("{waiting_for} task exited with status {code} before it became ready");
            }
            bail!("Dev task exited with status {code} before {waiting_for} became ready");
        }
    }
    Ok(())
}
#[allow(dead_code)]
fn _cwd_is_root(path: &Path) -> bool {
    path == ROOT.as_path()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dependency_fingerprint_ignores_scripts_but_tracks_dependencies() {
        let original = br#"{"scripts":{"dev":"one"},"devDependencies":{"vite":"1"}}"#;
        let changed_script = br#"{"scripts":{"dev":"two"},"devDependencies":{"vite":"1"}}"#;
        let changed_dependency = br#"{"scripts":{"dev":"one"},"devDependencies":{"vite":"2"}}"#;
        assert_eq!(
            dependency_manifest_fingerprint_input(original).unwrap(),
            dependency_manifest_fingerprint_input(changed_script).unwrap()
        );
        assert_ne!(
            dependency_manifest_fingerprint_input(original).unwrap(),
            dependency_manifest_fingerprint_input(changed_dependency).unwrap()
        );
    }

    #[test]
    fn default_tasks_use_lightweight_gateway() {
        assert_eq!(
            DEFAULT_TASKS,
            &[
                "services",
                "media",
                "admin",
                "admin-ui",
                "api",
                "push",
                "gateway-single",
                "worker",
                "app",
                "app-proxy",
                "proxy"
            ]
        );
    }

    #[test]
    fn cloudflare_tunnel_task_is_deferred_until_after_stack_tasks() {
        let selected = normalize_selected_tasks(
            DEFAULT_TASKS
                .iter()
                .map(|name| (*name).to_owned())
                .collect(),
            true,
        );
        assert_eq!(
            selected.last().map(String::as_str),
            Some(CLOUDFLARE_TUNNEL_TASK)
        );
        assert_eq!(selected[..DEFAULT_TASKS.len()], *DEFAULT_TASKS);

        let selected = normalize_selected_tasks(
            vec![
                CLOUDFLARE_TUNNEL_TASK.to_owned(),
                "proxy".to_owned(),
                "media".to_owned(),
            ],
            false,
        );
        assert_eq!(
            selected,
            vec![
                "proxy".to_owned(),
                "media".to_owned(),
                CLOUDFLARE_TUNNEL_TASK.to_owned()
            ]
        );
    }

    #[test]
    fn js_dependency_preflight_only_runs_for_js_tasks() {
        assert!(selected_needs_js_dependency_preflight(&["api".to_owned()]));
        assert!(selected_needs_js_dependency_preflight(&[
            "worker".to_owned()
        ]));
        assert!(selected_needs_js_dependency_preflight(&["app".to_owned()]));
        assert!(selected_needs_js_dependency_preflight(
            &["admin".to_owned()]
        ));
        assert!(!selected_needs_js_dependency_preflight(&[
            "proxy".to_owned(),
            "gateway".to_owned(),
            "media".to_owned()
        ]));
    }

    #[test]
    fn object_store_preflight_runs_for_upload_capable_tasks() {
        assert!(selected_needs_object_store(&["api".to_owned()]));
        assert!(selected_needs_object_store(&["worker".to_owned()]));
        assert!(selected_needs_object_store(&["media".to_owned()]));
        assert!(!selected_needs_object_store(&[
            "proxy".to_owned(),
            "gateway".to_owned(),
            "app".to_owned()
        ]));
    }

    #[test]
    fn task_table_contains_recursive_binary_tasks() {
        let tasks = task_table().unwrap();
        let expected_public_url = public_url();
        let expected_app_port = APP_PORT.to_string();
        let expected_admin_port = ADMIN_PORT.to_string();
        let expected_admin_endpoint = std::env::var("SIDRA_ADMIN_ENDPOINT")
            .unwrap_or_else(|_| format!("http://localhost:{ADMIN_UI_PORT}"));
        let expected_app_upstream_url = format!("http://{LOOPBACK_HOST}:{APP_PORT}/");
        assert!(tasks["proxy"].args.ends_with(&["proxy".to_owned()]));
        for (task, entrypoint) in [
            ("api", "src/AppEntrypoint.ts"),
            ("worker", "src/WorkerEntrypoint.ts"),
        ] {
            assert_eq!(tasks[task].args.first().map(String::as_str), Some("node"));
            assert!(
                Path::new(&tasks[task].args[1])
                    .ends_with(Path::new("tools").join("dev").join("watch_tsx.mjs"))
            );
            assert_eq!(tasks[task].args[3], entrypoint);
        }
        assert!(
            tasks["gateway-single"]
                .args
                .ends_with(&["gateway".to_owned(), "single".to_owned()])
        );
        assert_eq!(
            tasks["gateway"]
                .env
                .iter()
                .find(|(key, _)| key == "SIDRA_DISABLE_RATE_LIMITS")
                .unwrap()
                .1
                .as_deref(),
            Some("true")
        );
        assert_eq!(
            tasks["gateway-single"]
                .env
                .iter()
                .find(|(key, _)| key == "SIDRA_DISABLE_RATE_LIMITS")
                .unwrap()
                .1
                .as_deref(),
            Some("true")
        );
        for task in ["gateway", "gateway-single"] {
            assert_eq!(
                tasks[task]
                    .env
                    .iter()
                    .find(|(key, _)| key == "REBAR_SKIP_PROJECT_PLUGINS")
                    .unwrap()
                    .1
                    .as_deref(),
                Some("1")
            );
        }
        assert_eq!(
            tasks["api"]
                .env
                .iter()
                .find(|(key, _)| key == "SIDRA_S3_PUBLIC_ENDPOINT")
                .unwrap()
                .1
                .as_deref(),
            Some(expected_public_url.as_str())
        );
        assert_eq!(
            tasks["api"]
                .env
                .iter()
                .find(|(key, _)| key == "SIDRA_S3_FORCE_PATH_STYLE")
                .unwrap()
                .1
                .as_deref(),
            Some("true")
        );
        assert!(crate::manifest::PROXY_ROUTES.iter().any(|route| {
            route.prefix == "/sidra-uploads" && route.host == LOOPBACK_HOST && route.port == 8333
        }));
        assert!(
            !crate::manifest::PROXY_ROUTES
                .iter()
                .any(|route| route.prefix == "/admin")
        );
        assert_eq!(
            crate::proxy::route_for_path("/admin/users").port,
            APP_PROXY_PORT
        );
        assert_eq!(
            tasks["app"]
                .env
                .iter()
                .find(|(key, _)| key == "SIDRA_APP_DEV_PORT")
                .unwrap()
                .1
                .as_deref(),
            Some(expected_app_port.as_str())
        );
        assert_eq!(
            tasks["app"]
                .env
                .iter()
                .find(|(key, _)| key == "SIDRA_STATIC_CDN_ENDPOINT")
                .unwrap()
                .1
                .as_deref(),
            Some(expected_public_url.as_str())
        );
        assert_eq!(
            tasks["app-proxy"]
                .env
                .iter()
                .find(|(key, _)| key == "SIDRA_APP_PROXY_INDEX_UPSTREAM_URL")
                .unwrap()
                .1
                .as_deref(),
            Some(expected_app_upstream_url.as_str())
        );
        assert_eq!(
            tasks["app"]
                .env
                .iter()
                .find(|(key, _)| key == "PUBLIC_STATIC_CDN_ENDPOINT")
                .unwrap()
                .1
                .as_deref(),
            Some(expected_public_url.as_str())
        );
        assert_eq!(
            tasks["app-proxy"]
                .env
                .iter()
                .find(|(key, _)| key == "RELEASE_CHANNEL")
                .unwrap()
                .1
                .as_deref(),
            Some("canary")
        );
        assert!(tasks["media"].args.starts_with(&[
            "cargo".to_owned(),
            "run".to_owned(),
            "-p".to_owned(),
            "sidra-media-proxy".to_owned()
        ]));
        assert!(tasks["push"].args.starts_with(&[
            "cargo".to_owned(),
            "run".to_owned(),
            "-p".to_owned(),
            "sidra-push".to_owned()
        ]));
        assert!(
            tasks["push"]
                .args
                .ends_with(&["--port".to_owned(), PUSH_PORT.to_string()])
        );
        assert_eq!(
            tasks["admin"].args,
            vec![
                "cargo".to_owned(),
                "watch".to_owned(),
                "--no-dot-ignores".to_owned(),
                "-w".to_owned(),
                "apps/admin/src".to_owned(),
                "-w".to_owned(),
                "apps/admin/Cargo.toml".to_owned(),
                "-w".to_owned(),
                "apps/admin/build.rs".to_owned(),
                "-w".to_owned(),
                "apps/admin/openapi-admin.json".to_owned(),
                "-x".to_owned(),
                "run -p sidra_admin".to_owned()
            ]
        );
        assert_eq!(
            tasks["admin"]
                .env
                .iter()
                .find(|(key, _)| key == "SIDRA_ADMIN_HOST")
                .unwrap()
                .1
                .as_deref(),
            Some("0.0.0.0")
        );
        for task in ["api", "worker", "app", "admin"] {
            assert_eq!(
                tasks[task]
                    .env
                    .iter()
                    .find(|(key, _)| key == "SIDRA_ADMIN_ENDPOINT")
                    .unwrap()
                    .1
                    .as_deref(),
                Some(expected_admin_endpoint.as_str()),
                "{task} must use the standalone admin origin"
            );
        }
        assert_eq!(
            tasks["admin"]
                .env
                .iter()
                .find(|(key, _)| key == "SIDRA_ADMIN_PORT")
                .unwrap()
                .1
                .as_deref(),
            Some(expected_admin_port.as_str())
        );
        assert_eq!(
            tasks["admin-ui"]
                .env
                .iter()
                .find(|(key, _)| key == "SIDRA_ADMIN_UI_PORT")
                .unwrap()
                .1
                .as_deref(),
            Some(ADMIN_UI_PORT.to_string().as_str())
        );
        assert_eq!(
            tasks["sidra-service"]
                .env
                .iter()
                .find(|(key, _)| key == "PORT")
                .unwrap()
                .1
                .as_deref(),
            Some(SIDRA_SERVICE_PORT.to_string().as_str())
        );
        assert_eq!(
            tasks["admin-ui"]
                .env
                .iter()
                .find(|(key, _)| key == "SIDRA_ADMIN_UI_TARGET")
                .unwrap()
                .1
                .as_deref(),
            Some(format!("http://{LOOPBACK_HOST}:{ADMIN_PORT}").as_str())
        );
        assert!(tasks.contains_key(CLOUDFLARE_TUNNEL_TASK));
    }
}
