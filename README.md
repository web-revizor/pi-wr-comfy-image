<div align="center">

# pi-wr-comfy-image

**Your ComfyUI workflows, inside the pi coding agent**

[![npm](https://img.shields.io/npm/v/pi-wr-comfy-image?logo=npm)](https://www.npmjs.com/package/pi-wr-comfy-image)
[![pi package](https://img.shields.io/badge/pi-package-orange)](https://pi.dev/packages/pi-wr-comfy-image)
[![release](https://img.shields.io/github/actions/workflow/status/web-revizor/pi-wr-comfy-image/release.yml?branch=main&label=release)](https://github.com/web-revizor/pi-wr-comfy-image/actions/workflows/release.yml)
[![license](https://img.shields.io/npm/l/pi-wr-comfy-image)](LICENSE)
[![Made in Ukraine](https://img.shields.io/badge/made_in-Ukraine-ffd700.svg?labelColor=0057b7)](https://github.com/web-revizor)

</div>

Ask [pi](https://github.com/earendil-works/pi) for a picture. It runs your workflow in ComfyUI, shows the result in the
terminal and saves the file to your project.

![A pi session: a request for a photo of a fox, the workflow that ran, the image in the terminal, its file path, size and seed](https://raw.githubusercontent.com/web-revizor/pi-wr-comfy-image/main/docs/images/pi-session.png)

- **Your own workflows.** Anything saved in ComfyUI's App Mode that makes images works, custom nodes included.
- **Create and edit.** The agent can change a picture it has just made or an image file from your project.
- **Few tokens.** The agent gets file paths, not images, and opens a file only when it needs to look.
- **Small models too.** [Simple mode](#simple-mode-for-small-models) leaves one tool that is hard to get wrong.

## Quick start

You need pi ≥ 1.7.0, Node 24 and a running ComfyUI (≥ 0.38; tested with 0.50.0).

```bash
pi install npm:pi-wr-comfy-image
```

1. In pi, run `/comfy-install-workflows`. It adds [ready-made workflows](#ready-made-workflows) to ComfyUI and lists the
   model files you still have to download.
2. Ask the agent: "generate a lighthouse at sunset with comfyui qwen21_t2i, 16:9".

`pi update npm:pi-wr-comfy-image` brings the plugin up to date. To pin a release, install
`npm:pi-wr-comfy-image@<version>`.

## Use your own workflow

Open a workflow in ComfyUI, switch to App Mode, pick the inputs to expose and save it. Each input you expose becomes a
param the agent can set.

![A workflow in ComfyUI's App Mode: text, seed, steps, aspect ratio and megapixels on the right](https://raw.githubusercontent.com/web-revizor/pi-wr-comfy-image/main/docs/images/app-mode.png)

The agent works with two tools:

| Tool                    | What it does                                                                          |
| ----------------------- | ------------------------------------------------------------------------------------- |
| `comfy_workflow_inputs` | lists the workflows and their params                                                  |
| `comfy_generate`        | runs a workflow with a prompt, input images, aspect ratio, size (1K/2K/4K) and params |

Param names, sizes, seeds and scripts in pi's codemode: [Parameters](docs/parameters.md).

## Ready-made workflows

They use core ComfyUI nodes only. A file that is already in ComfyUI is never overwritten.

| Model           | Create an image   | Edit an image      |
| --------------- | ----------------- | ------------------ |
| FLUX.3 klein    | `flux3_klein_t2i` | `flux3_klein_edit` |
| Ideogram 4.6    | `ideogram46_t2i`  | `ideogram46_edit`  |
| MOSS-Image      | `moss_t2i`        | `moss_edit`        |
| Qwen-Image 2.1  | `qwen21_t2i`      | `qwen21_edit`      |
| FLUX.2 klein 4B | `flux2_klein_t2i` | `flux2_klein_edit` |

FLUX.2 klein is deprecated. Model files, licenses and timings: [Workflows](docs/workflows.md).

The same picture edited by each model, "make it a snowy winter night":

![Input image, then its FLUX.3 klein, Qwen-Image 2.1, Ideogram 4.6 and MOSS-Image edits](https://raw.githubusercontent.com/web-revizor/pi-wr-comfy-image/main/docs/images/edit.jpg)

Measured on an RTX 3060 12 GB at 1024×1024 with the models already loaded. MOSS-Image got a longer edit instruction.
[More examples](docs/workflows.md#examples)

## Simple mode for small models

Small models often get tool arguments wrong. Run `/comfy-mode simple` and pick one workflow for creating images and one
for editing them. The agent then has a single tool, `generate_image`, with a prompt, an optional image, aspect ratio and
size. `/comfy-mode full` brings everything back.

![Choosing the workflow for creating images in pi](https://raw.githubusercontent.com/web-revizor/pi-wr-comfy-image/main/docs/images/pick-workflow.png)

How it compares on a small free model: [Configuration](docs/configuration.md#simple-mode).

## Documentation

- [Configuration](docs/configuration.md): server URL, excluded workflows, timeouts, simple mode, images in the terminal
- [Parameters](docs/parameters.md): tool arguments, param names, values, seeds, scripts
- [Workflows](docs/workflows.md): ready-made workflows, model files, licenses, examples
- [Troubleshooting](docs/troubleshooting.md): common errors

## License

[Apache License 2.0](LICENSE); keep the [NOTICE](NOTICE) file when redistributing. The package bundles
[zod](THIRD_PARTY_NOTICES.md) (MIT). ComfyUI, pi and the models are separate projects of their respective owners. The
models have their own licenses, and Qwen-Image 2.1, FLUX.3 klein and Ideogram 4.6 limit commercial use: see
[Model licenses](docs/workflows.md#model-licenses).
