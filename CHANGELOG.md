# SolidScope changelog

## 0.2.1

- SolidScope in WSL can now use the SolidCraft CLI and desktop app installed on Windows. It translates paths for designs and linked parts automatically.
- **Distance** and **Angle** now snap to straight and circular edges and straight-edge midpoints. Hover to preview the snap point, or click the center of an open hole directly.
- **Distance** now shows the X, Y and Z distances alongside the total. Color-coded lines preview each axis as you move the pointer and stay visible after the second click.
- Added a diameter measurement icon for the extension.

## 0.2.0

- Added an optional local Model Context Protocol (MCP) server. Agents can inspect a model, take measurements, change the view, isolate bodies and capture a preview image.
- Sharing is off by default. **Start MCP for This Preview** shares one design until you stop sharing or close its tab.

## 0.1.0

- Added read-only 3D previews for SolidCraft parts and linked assemblies in `.sc`, `.scprt` and `.scasm` files.
- Added shaded and wireframe views, a component tree and controls to hide or isolate bodies.
- Added distance, edge length, diameter, angle and bounds measurements. Labels distinguish exact CAD measurements from mesh estimates.
- Added automatic preview refresh when the design or a linked part changes on disk.
