# CoBrowse control icons

The integrated-browser title menu uses [the full-color square-link logo](../media/cobrowse-logo.svg), with the larger clipped brown corner accent selected from [design study 185](https://github.com/amadou-6e/agent-anvil/issues/185). Both outer frames are 520 by 520 units. The SVG background and openings remain transparent.

The bottom-left **Connect to CoBrowse** item uses [a line-art adaptation](../media/cobrowse-line.svg) before the text. VS Code status items accept theme icons rather than arbitrary SVG images, so the bundled `cobrowse-icons.woff` exposes this drawing as `$(cobrowse-link)` at U+E001. It follows the current foreground and permission colors. Warnings still use their warning icon; optional server selection lives in the Command Palette, not a second status item.

## Rebuild the icon font

From this tool directory, use a temporary Python environment:

```powershell
python -m venv .vscode-test/icon-build
.vscode-test/icon-build/Scripts/python -m pip install -r scripts/requirements-icons.txt
.vscode-test/icon-build/Scripts/python scripts/build-icons.py
```

The build-only dependency is FontTools 4.60.1; it is not used by the extension at runtime. The SVG is the editable glyph source; the packaged WOFF is deterministic. No third-party font outlines are included. Inspect the result at 16 pixels on light and dark backgrounds after changing the source.

This uses VS Code's [custom icon contribution](https://code.visualstudio.com/api/references/contribution-points#contributes.icons). Clicking these controls continues to use the existing session and permission commands; changing branding grants no access.

The Activity Bar Sessions container uses the same `media/cobrowse-line.svg`
square-link drawing as the status control. VS Code applies its standard active
and inactive icon treatment. The former concentric-circle container icon is no
longer referenced by the manifest.
