# pi-wr-comfy-image

[![npm](https://img.shields.io/npm/v/pi-wr-comfy-image?logo=npm)](https://www.npmjs.com/package/pi-wr-comfy-image)
[![pi package](https://img.shields.io/badge/pi-package-orange)](https://pi.dev/packages/pi-wr-comfy-image)
[![release](https://img.shields.io/github/actions/workflow/status/web-revizor/pi-wr-comfy-image/release.yml?branch=main&label=release)](https://github.com/web-revizor/pi-wr-comfy-image/actions/workflows/release.yml)
[![license](https://img.shields.io/npm/l/pi-wr-comfy-image)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![built on Pi](https://img.shields.io/badge/built%20on-Pi-orange)](https://pi.dev)
[![Made in Ukraine](https://img.shields.io/badge/made_in-Ukraine-ffd700.svg?labelColor=0057b7)](https://github.com/web-revizor)

Generate images in [pi](https://github.com/earendil-works/pi) with your own ComfyUI workflows. Every **App Mode** workflow
you save in ComfyUI that produces images can be run by the agent with one plain tool call — prompt, input images, aspect
ratio and size, and any input App Mode exposes, no annotations needed. You choose how much the agent gets: one simple
tool for small models, or every workflow and param for capable ones, including scripts in pi's codemode.

- Works with any workflow: the plugin converts ComfyUI's UI format itself (subgraphs, Set/Get nodes, reroutes, bypassed
  and muted nodes), checked node by node against ComfyUI's own frontend.
- Inputs come from App Mode: what you exposed in the UI is what the agent can set, named after your node titles.
- Images are saved into the current project under `.pi/images/`; you see them in pi's terminal, the agent gets their
  paths (no image tokens) and reads a file only when it needs to look.

## Quick start

Requirements: pi ≥ 1.7.0, Node 24, a running ComfyUI (≥ 0.38; tested with 0.50.0).

```bash
pi install npm:pi-wr-comfy-image
```

The latest release is installed; `pi update npm:pi-wr-comfy-image` brings it up to date. To pin a release, add its
version: `npm:pi-wr-comfy-image@<version>`.

Run `/comfy-install-workflows` in pi to get the [ready-made workflows](#ready-made-workflows), or save your own: in
ComfyUI, open a workflow, switch to App Mode, pick the inputs to expose and save it. Then ask the agent, e.g.
"generate a lighthouse at sunset with comfyui qwen21_t2i, 16:9". It uses two tools:

| Tool                    | What it does                                                                                              |
| ----------------------- | --------------------------------------------------------------------------------------------------------- |
| `comfy_workflow_inputs` | lists the workflows and their params, one short line each                                                 |
| `comfy_generate`        | runs a workflow: `workflow`, `prompt`, `images` (file paths), `aspect_ratio`, `size` (1K/2K/4K), `params` |

```json
{
  "workflow": "pi-wr-comfy-image/qwen21_t2i",
  "prompt": "a lighthouse on a cliff at sunset, oil painting",
  "aspect_ratio": "16:9",
  "size": "1K",
  "params": { "seed": 42 }
}
```

Param names come from your node titles — see [Parameters](docs/parameters.md). In
[codemode](docs/parameters.md#scripts-codemode) scripts the same tool returns the file paths, seeds and image size as an
object, so a script can make a batch or edit its own results.

## Ready-made workflows

No App Mode workflows yet? Run `/comfy-install-workflows` in pi: it copies ten minimal workflows (core nodes only)
into ComfyUI's `workflows/pi-wr-comfy-image/` and never overwrites a file that is already there.

| Workflow                             | What it does                                |
| ------------------------------------ | ------------------------------------------- |
| `pi-wr-comfy-image/flux2_klein_t2i`  | FLUX.2 klein 4B, text to image (deprecated) |
| `pi-wr-comfy-image/flux2_klein_edit` | FLUX.2 klein 4B, edit an image (deprecated) |
| `pi-wr-comfy-image/flux3_klein_t2i`  | FLUX.3 klein, text to image                 |
| `pi-wr-comfy-image/flux3_klein_edit` | FLUX.3 klein, edit an image                 |
| `pi-wr-comfy-image/ideogram46_t2i`   | Ideogram 4.6, text to image                 |
| `pi-wr-comfy-image/ideogram46_edit`  | Ideogram 4.6, edit an image                 |
| `pi-wr-comfy-image/moss_t2i`         | MOSS-Image, text to image                   |
| `pi-wr-comfy-image/moss_edit`        | MOSS-Image, edit an image                   |
| `pi-wr-comfy-image/qwen21_t2i`       | Qwen-Image 2.1, text to image               |
| `pi-wr-comfy-image/qwen21_edit`      | Qwen-Image 2.1, edit an image               |

The command lists the model files ComfyUI does not have yet, with download links — see [Workflows](docs/workflows.md).

"a lighthouse on a cliff at sunset, oil painting":

![FLUX.3 klein, Qwen-Image 2.1, Ideogram 4.6 and MOSS-Image, text to image](https://raw.githubusercontent.com/web-revizor/pi-wr-comfy-image/main/docs/images/t2i.jpg)

"make it a snowy winter night":

![Input image, then its FLUX.3 klein, Qwen-Image 2.1, Ideogram 4.6 and MOSS-Image edits](https://raw.githubusercontent.com/web-revizor/pi-wr-comfy-image/main/docs/images/edit.jpg)

RTX 3060 12 GB, 1024×1024, default steps (FLUX.3 klein 16, Qwen-Image 25, Ideogram 12, MOSS-Image 25 and
30 for the edit), time of a run with the models
already loaded, peak memory of the whole card. Qwen-Image and Ideogram ran with the `qwen3vl_8b_w4a8` text encoder,
Ideogram with `magic_prompt` on: the first image of a new prompt takes about 40 s longer, a first edit about 20 s. MOSS-Image
got a longer edit instruction that also names what to keep: with the short one it redraws the scene (see
[Workflows](docs/workflows.md#model-files)).

Text in the image, from MOSS-Image:

![MOSS-Image: a bakery with the sign MOON & RYE and a chalkboard, and a Ukrainian travel poster](https://raw.githubusercontent.com/web-revizor/pi-wr-comfy-image/main/docs/images/moss-text.jpg)

More from Qwen-Image 2.1, generated images on top, the same images edited below:

![Qwen-Image 2.1, three images and an edit of each](https://raw.githubusercontent.com/web-revizor/pi-wr-comfy-image/main/docs/images/qwen.jpg)

An edit can come back unchanged or oversharpened on some seeds. Run it again with another seed: the examples use seeds
43 and 44.

## Simple mode for small models

Small models often get tool arguments wrong. `/comfy-mode simple` lets you pick one workflow for creating images and one
for editing them; the agent then has a single tool, `generate_image(prompt, image?, aspect_ratio?, size?)`.
`/comfy-mode full` brings the full tools back. Both apply at once and are remembered for the next sessions.

![Requests to a small model in simple mode, and the images it made](https://raw.githubusercontent.com/web-revizor/pi-wr-comfy-image/main/docs/images/simple-mode.jpg)

The same small free model on the same requests, two runs each:

| Request            | Tool calls, full tools | Failed calls, full tools | Tool calls, simple mode | Failed calls, simple mode |
| ------------------ | ---------------------- | ------------------------ | ----------------------- | ------------------------- |
| Watercolor picture | 4 and 3                | 0 and 0                  | 1 and 1                 | 0 and 0                   |
| Edit a photo       | 6 and 3                | 1 and 0                  | 1 and 1                 | 0 and 0                   |

In simple mode the agent cannot choose a workflow or change its params beyond aspect ratio and size (when the workflow
has inputs for them); everything else stays as saved in the workflow. See
[Configuration](docs/configuration.md#simple-mode).

## Seeing the images in pi

The generated image shows under the tool call in terminals that can display images (Kitty or iTerm2 protocol, e.g.
WezTerm, Kitty, iTerm2); elsewhere you see its path, size and seed. While a job runs, the footer shows its place in
ComfyUI's queue and the seconds.

With [pi-cc-extensions](https://www.npmjs.com/package/pi-cc-extensions) in its default mode, tool calls are drawn as its
own cards. To see this plugin's view, add the tools to its `excludeRenderers` in `~/.pi/agent/pi-cc-extensions.json`:

```json
{ "excludeRenderers": ["generate_image", "comfy_generate"] }
```

## Documentation

| Document                                   | Contents                                              |
| ------------------------------------------ | ----------------------------------------------------- |
| [Configuration](docs/configuration.md)     | server URL, excluded workflows, timeout, prompt input |
| [Parameters](docs/parameters.md)           | the tool's arguments, param names, values, seeds      |
| [Workflows](docs/workflows.md)             | the bundled workflows, their params and model files   |
| [Troubleshooting](docs/troubleshooting.md) | common errors                                         |

## License

[Apache License 2.0](LICENSE); keep the [NOTICE](NOTICE) file when redistributing. The package bundles
[zod](THIRD_PARTY_NOTICES.md) (MIT). ComfyUI, pi, FLUX.2, FLUX.3, Ideogram, MOSS-Image and Qwen-Image are separate projects of their
respective owners; the models have their own licenses — Qwen-Image 2.1, FLUX.3 klein and Ideogram 4.6 limit commercial
use (see [Model licenses](docs/workflows.md#model-licenses)).
