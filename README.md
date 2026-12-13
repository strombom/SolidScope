# SolidScope

Open a SolidCraft part or assembly in VS Code, isolate a component, and check its dimensions without changing the design. SolidScope is a free, MIT-licensed, read-only custom editor for `.sc`, `.scprt` and `.scasm` files.

![SolidScope showing a linked pillow-block bearing, its housing and three bearing bodies](docs/preview.png)

## Install

1. Use desktop VS Code 1.95 or newer on Windows, macOS or Linux, with WebGL 2 enabled.
2. Install [SolidCraft CLI 0.63.0](https://github.com/tangency-labs/solidcraft/releases/tag/v0.63.0). Use the standalone `solidcraft-cli` archive for your platform or a desktop installation that includes it. SolidScope requires the `export-snapshot` command with schema 1. Install the desktop app too if you want **Open in SolidCraft**.
3. Install SolidScope using either method.
   - **VS Code Marketplace** — Open **Extensions** (`Ctrl+Shift+X` on Windows and Linux, `⇧⌘X` on macOS), search for `@id:strombom.solidscope`, and click **Install**. Or run `code --install-extension strombom.solidscope`.
   - **Local VSIX** — If the Marketplace listing is unavailable, [build the package](#development) or use an existing `.vsix` file. In the Command Palette, run **Extensions: Install from VSIX…** and select the file. Or run `code --install-extension solidscope-0.2.1.vsix`.
4. Open a design in a trusted local workspace. If another editor handles the extension, use **Reopen Editor With… → SolidScope** or right-click the file in Explorer and choose **Preview with SolidScope**.

SolidScope searches the extension host's PATH and common installation directories. If needed, set the following in VS Code **User** settings. Paths are absolute, without flags or surrounding shell quotes.

| Setting | Windows example | macOS example | Linux example |
| --- | --- | --- | --- |
| `solidscope.cliPath` | `C:\Program Files\SolidCraft\solidcraft-cli.exe` | `/Applications/SolidCraft.app/Contents/MacOS/solidcraft-cli` | `/usr/local/bin/solidcraft-cli` |
| `solidscope.appPath` | `C:\Program Files\SolidCraft\solidcraft.exe` | `/Applications/SolidCraft.app` | `/usr/bin/solidcraft` |

### VS Code in WSL with SolidCraft on Windows

Install SolidScope in the WSL window. Leave both executable settings empty. SolidScope checks for native Linux executables first, then Windows executables on PATH, in `C:\Program Files\SolidCraft` and in the Windows user's `%LOCALAPPDATA%\Programs\SolidCraft` directory. If you have the Windows CLI and desktop app, you can use both from WSL without a second installation.

WSL interoperability and `wslpath` must be available. SolidScope translates model paths in both directions, including linked parts under the current WSL distribution and on mounted Windows drives. For the Windows CLI it uses the Windows user's local temporary folder when available, so rebuilt assemblies can link to temporary copies without adding a network location. Other network shares and WSL distributions are excluded from link traversal.

For a custom installation, set `solidscope.cliPath` and `solidscope.appPath` in the WSL window's settings. Both `C:\Program Files\SolidCraft\solidcraft-cli.exe` and `/mnt/c/Program Files/SolidCraft/solidcraft-cli.exe` work as CLI paths. If upgrading an existing VSIX, run **Developer: Reload Window** to activate the new version.

### Try an example

For a quick check, keep the three [example files](examples) together and open **Pillow block.scasm**. It links **Housing.sc** and **Bearing.scprt**. Choose **Front**, then **Measure → Diameter** and click the innermost rim. The bore measures **Ø 20 mm**. **Bounds** shows approximately **120 × 44 × 71 mm**.

## Navigate and inspect

- Drag to orbit, right- or middle-drag to pan, and scroll to zoom around the pointer. **F** fits the visible geometry. Choose isometric or one of six orthographic directions from the view menu.
- Switch between shaded and wireframe with **W**. **G** toggles the grid. The axis indicator uses Z up. The scale bar follows zoom.
- Select a body in the scene or component tree. Use the eye to hide or show a branch, or hover a row and choose **Isolate**. **Show all** restores the assembly.
- **M** toggles measurement. **Esc** clears a reading or leaves the tool. A new pick starts another reading. Click the viewport before using shortcuts if a menu has keyboard focus.
- Use the editor title buttons for **Refresh Preview** and **Open in SolidCraft**. The latter passes the original file path to the local desktop app.

## Use an agent in VS Code

SolidScope includes an optional [Model Context Protocol](https://modelcontextprotocol.io/) server. You can ask an agent to check a model while you code, including after a saved source or linked part changes. No separate MCP process or Node.js installation is required.

1. Open a design in SolidScope and keep its preview visible. A split editor works well alongside code.
2. Run **SolidScope: Start MCP for This Preview** in the Command Palette and confirm which design you want to share.
3. On VS Code versions that support [extension-provided MCP servers](https://code.visualstudio.com/api/extension-guides/ai/mcp#_register-an-mcp-server-in-your-extension), SolidScope registers the connection with the editor. Enable the SolidScope tools in your agent if prompted. Availability depends on your client and its MCP settings.
4. For a client with its own MCP configuration, run **SolidScope: Copy MCP Connection**. This copies a Streamable HTTP server entry with the session URL and Authorization header. Use it as a private server entry in a compatible client on the same host. Keep this secret out of chat, logs, shared settings and source control. The address and token change each time you start sharing.
5. Click **SolidScope MCP** in the status bar or run **SolidScope: Stop MCP** to disconnect. Closing the shared tab also stops the server. Switching tabs never shares a different file. Requests fail while the shared tab is hidden or the design is reloading.

Try this with the example assembly.

> Use SolidScope to isolate the inner race and show it from the front. Measure its bore from the circular CAD edges and tell me if it matches 20 mm. Include a picture and say whether the measurement is exact.

| Tool | What the agent can do |
| --- | --- |
| `model` | Read the component tree, body names, selection, visibility, camera, current measurement and visible bounds |
| `features` | Page through a body's world-space vertices, edges and round faces, 50 of each at a time |
| `measure` | Read bounds, edge lengths, diameters, distances and angles. Results include an `exact` flag. Vertex and circular center picks use the indexes returned by `features` |
| `view` | Set a standard camera, fit visible bodies, switch between shaded and wireframe |
| `visibility` | Select, hide, show or isolate bodies, or restore the assembly |
| `image` | Capture a PNG of the 3D canvas, up to 1024 pixels on the longest side |

**Privacy and scope.** Sharing is off by default. The server binds to `127.0.0.1` with a random port and session token. It exposes one preview per window, including hidden bodies, and has no tools to open arbitrary files, modify CAD files or execute commands. Changes to the camera and visibility appear immediately in your preview. Geometry processing stays local. Your agent may send tool results, including images, to its model provider. Use only clients and providers you trust with this design.

## Measurement accuracy

**Exact CAD** uses SolidCraft's CAD vertices and analytic geometry from the [exchange snapshot](https://github.com/tangency-labs/solidcraft/blob/v0.63.0/docs/formats/exchange-snapshot.md). **≈ Mesh estimate** uses the tessellation and can differ from the underlying design. A mixed measurement always carries the approximate label. Results use millimetres and degrees, normally rounded to four decimal places.

| Tool | How to pick | Exact CAD when |
| --- | --- | --- |
| Distance | Pick two points | Both picks snap to vertices, straight or circular edges, straight-edge midpoints or circle centers |
| Edge | Click near an edge | The curve is a line or circular arc. Other curves use the sum of mesh segment lengths |
| Diameter | Click a circular rim, cylindrical wall or spherical face | SolidCraft provides a radius. Unsupported shapes return no diameter |
| Angle | Pick three points, with the angle vertex second | All three picks snap to the same supported feature types as Distance |
| Bounds | Read the world X, Y and Z spans of all visible bodies | Every visible body has only planar faces and straight edges with CAD corners |

**Distance** draws a yellow line between your picks. The connected red (X), green (Y) and blue (Z) lines show how far you travel along each world axis. The path previews as you move the pointer and stays visible after the second click. Orbit to see any segments that overlap. The readout shows the total and absolute axis distances in millimetres, independent of the view and pick order.

For **Distance** and **Angle**, hover near a feature to see its name and snap point. You can pick a circle center directly, even inside an open hole, or hold **Shift** and click the rim. Green markers indicate exact CAD points. Amber markers indicate mesh estimates on surfaces and unsupported curves. Orbit or isolate a body to reach hidden features, even in wireframe.

## Local processing and links

SolidScope bundles Three.js and OrbitControls. It has no account, telemetry, runtime downloads or upload service. The extension runs the installed CLI locally, so only open designs and dependencies you trust. VS Code disables the extension in Restricted Mode and virtual workspaces.

SolidScope watches the saved design and local linked files, including nested assemblies. It reads component metadata, updates changed links in temporary copies, exports the world-space mesh and CAD data, and removes its temporary directory. It never saves to a source path. Changes made to unsaved editor buffers are invisible until saved. A successful refresh clears measurement picks and normally preserves the camera and hidden bodies.

- Missing links can leave cached or incomplete geometry. Check the warning in the footer and restore the file or repair the link in SolidCraft. Imported third-party geometry uses the design's saved state. SolidScope traverses local native links only.
- On a failed refresh, the previous preview may remain behind the error. Correct the problem and choose **Retry**. Check **Settings** if the CLI is missing or incompatible.
- Preview requires tessellatable 3D geometry. Sketch-only designs, drawings and bodies the CLI omits from the exchange snapshot cannot be measured here. Body colors are used when available. Face-specific materials and textures are omitted.
- Each CLI process has a two-minute timeout. Snapshot JSON is limited to 256 MiB. For very large designs, open a subassembly.

## Release notes

See the [changelog](CHANGELOG.md) for changes in each version.

## Development

Use Node.js 24 and npm. From the repository root, run

```sh
npm ci
npm test
npm run package
```

This runs the unit tests and creates a portable VSIX in the repository root. Press **F5** in VS Code to build and launch an Extension Development Host with the examples folder.

Set `SOLIDCRAFT_CLI` to an absolute executable path to include the native integration tests in `npm test`. For example, on macOS or Linux run

```sh
export SOLIDCRAFT_CLI="$(command -v solidcraft-cli)"
npm test
npx playwright-core install chromium --only-shell
npm run test:ui
```

In PowerShell, set `$env:SOLIDCRAFT_CLI = (Get-Command solidcraft-cli).Source` first. The integration tests exercise native designs, nested link updates, missing links and source hashes. The UI test drives the bundled webview with Chromium, an MCP client and a real CLI snapshot. It uses a simulated VS Code message channel. CI builds and tests the CLI integration on all three platforms and runs the browser tests on Linux.

## License

[MIT](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md) for Three.js and the bundled `dist/mcp-licenses.txt` for MCP dependencies. SolidCraft is an independent project installed separately. See its [installation guide](https://docs.solidcraft.io/guide/getting-started.html) for platform details.
