# JBrowser Installation Guide

JBrowser is a Windows browser built with Tauri 2, Rust, TypeScript, Vite and Microsoft WebView2. There are two ways to install it: run the prebuilt installer, or build it from source.

## Requirements

- Windows 10 or 11, 64-bit
- About 1 GB free disk space (the offline installer is ~290 MB; building from source needs more)

## Option A: Install the prebuilt app

1. Get the latest `JBrowser_<version>_x64-setup.exe` (currently 0.4.0). Installers are too large to store in git, so they are not in this repository's source tree. Build one yourself (Option B) or download it from the repository's **Releases** page when one is published.
2. Run the setup file. It bundles the WebView2 offline installer, so you do not need Rust, Node.js or Visual Studio.
3. Launch **JBrowser** from the Start menu.
4. Optional: open **Settings → Default browser → Make default…**, then pick JBrowser in Windows Default Apps. JBrowser never changes Windows defaults silently.

A smaller `JBrowser_<version>_x64.exe` (portable app, no installer) is also produced by the build. It needs the Microsoft WebView2 Runtime, which Windows 11 already includes.

### Uninstall

Use **Settings → Apps → Installed apps → JBrowser → Uninstall**. Browser settings stay in `%APPDATA%\com.jammy.jbrowser\browser.json`; delete that folder for a clean reset.

## Option B: Build from source

### 1. Install the prerequisites

| Tool | Notes |
| --- | --- |
| [Node.js](https://nodejs.org/) 18 or newer | includes npm |
| [Rust](https://rustup.rs/) (stable, MSVC toolchain) | provides `cargo` |
| Visual Studio 2022 Build Tools | select the **Desktop development with C++** workload |
| [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) | already present on Windows 11 |

Confirm they work:

```powershell
node --version
cargo --version
```

### 2. Get the code

```powershell
git clone https://github.com/JAMMYBOY6767/JBROWSER.git
cd JBROWSER
```

The active development work is on the `feature/v2-redesign` branch:

```powershell
git checkout feature/v2-redesign
```

### 3. Install dependencies

```powershell
npm install
```

### 4. Run in development mode

```powershell
npm run tauri dev
```

### 5. Build the installer

```powershell
npm run build
npm run tauri build -- --bundles nsis
```

The installer is written to `src-tauri\target\release\bundle\nsis\`. Copy it into a local `release\` folder if you want to keep versions (that folder is git-ignored).

### Checks

```powershell
npm run build
cargo test --manifest-path src-tauri/Cargo.toml --lib
```

## Optional: load an extension

1. Open a normal website tab.
2. Go to **Settings → Extensions → Load Unpacked Extension**.
3. Choose a folder containing `manifest.json`, review the permissions and confirm.

Keep the extension folder in place; WebView2 reads it from there on every start. Chrome Web Store / CRX installs are not supported.

## Troubleshooting

- **`npm run tauri dev` fails with a linker error**: install the Visual Studio C++ build tools and restart the terminal.
- **Blank window**: install or repair the WebView2 Runtime.
- **JBrowser is missing from Default Apps**: use **Settings → Default browser → Make default…** first, then check again. This is a known open issue; see `HANDOVER.md`.
- **Downgrading from 0.4.x to 0.3.5** can break saved preferences. Back up `%APPDATA%\com.jammy.jbrowser\browser.json` before changing versions.

More detail: `README.md` (features and limits), `HANDOVER.md` (status and remaining work), `THIRD_PARTY_NOTICES.md` (licenses).
