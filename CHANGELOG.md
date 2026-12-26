# Changelog

<!-- Generated from changelog/ by ~/.claude/tools/changelog: write new items in changelog/unreleased.md. -->

## 0.8.0 — 2026-12-27

- ★ MOSS-Image workflows, `moss_t2i` and `moss_edit`: the model is Apache 2.0, so generated images may be used
  commercially (the license of the edit LoRA is not stated by its author). Needs ComfyUI 0.43 or newer and 13.3 GB of
  model files; runs on a 12 GB card. Run `/comfy-install-workflows` to get them.
- The agent is now told to name what must stay unchanged in an edit, which keeps more of the original picture.
- ComfyUI 0.50 no longer logs deprecation warnings when the plugin talks to it, and the plugin keeps working once
  ComfyUI drops the old addresses. Tested with ComfyUI 0.50.0.

## [0.7.0]

### Added

- Bundled workflows `ideogram46_t2i` and `ideogram46_edit` (Ideogram 4.6 dev, 12 steps, ComfyUI 0.48 or newer); run
  `/comfy-install-workflows` to get them. `magic_prompt` (on by default) rewrites the prompt into a detailed caption
  with Ideogram's LoRA, an extra 0.84 GB file. The edit puts back the pixels it did not change. Ideogram 4.6 has its own
  license: see [Model licenses](docs/workflows.md#model-licenses). Tested on a 12 GB card: see
  [Workflows](docs/workflows.md#model-files).

### Changed

- Tested with ComfyUI 0.48.2.

## [0.6.1]

### Security

- The bundled zod is 4.6.7 (GHSA-mrhx-c7xc-m3w5: memory use on very large arrays). The plugin uses zod only to read
  its own config file.

## [0.6.0]

### Added

- Bundled workflows `flux3_klein_t2i` and `flux3_klein_edit` (FLUX.3 klein, 16 steps, ComfyUI 0.41 or newer); run
  `/comfy-install-workflows` to get them. FLUX.3 klein has its own license: see
  [Model licenses](docs/workflows.md#model-licenses).

### Changed

- A choice written with other punctuation or spacing (`"Klein Base - 25 steps"` for `"Klein Base · 25 steps"`) is
  accepted when only one choice fits.
- `aspect_ratio` / `size` also find a `megapixels` field inside a node's option (such as `resolution` of
  `ReferenceMultiLatent`).
- A workflow is also marked as missing something when it saves a node option this ComfyUI does not offer (an
  older ComfyUI without FLUX.3, for example), instead of failing when it runs.
- The agent is told to write the prompt of a new image as a full caption, expanding a short request.

## [0.5.0]

### Added

- `aspect_ratio` ("16:9") and `size` ("1K", "2K", "4K") in `comfy_generate` and, when the workflow has inputs for them,
  in `generate_image`. They work the same for every workflow; a value the workflow cannot take is refused with what it
  can.
- `/comfy-mode simple` and `/comfy-mode full` switch the image tools at once, without `/reload`, and are remembered.
- The generated image shows in pi's terminal under the call, and the footer shows the job's place in ComfyUI's queue.
- In codemode scripts `comfy_generate` returns the file paths, seeds, image size and notes as an object.
- The reply gives the size of the saved image.
- A workflow name without its folder (`qwen21_t2i`) runs the one workflow it matches; the reply says which.
- Workflow params written beside `params` (`"seed": 42`) are used instead of being dropped.
- `queueTimeoutMs` in the config (default 30 min, `0` for no limit): a generation that waits longer in ComfyUI's
  queue is taken out of it and fails, so an unattended run does not wait forever behind a stuck job.

### Changed

- Requires pi 1.7.0 or newer.
- The timeout of a generation counts from when ComfyUI starts the job, not from when it was queued.
- A missing or unreadable input image file no longer counts as a failure of the workflow.
- `/comfy-simple off` keeps the chosen workflows, so `/comfy-mode simple` brings them back.
- Input images are read only from inside the project folder (links that lead out of it included); copy an image from
  elsewhere into the project first.
- Characters other than letters, digits, `.`, `_` and `-` in the names of saved images become `_`, so every image is
  saved as a visible file on Windows too.
- Workflow names in the `/comfy-simple` picker and the plugin's notices are shown without terminal control sequences.
- A ComfyUI request that does not answer within 60 s fails, and Esc stops a generation even while a request is still
  waiting for ComfyUI, including while it reads the workflow list.
- A generation that fails after reaching ComfyUI (for example when ComfyUI stops answering) is taken off ComfyUI, so a
  retry does not run a second copy. A job that only runs longer than `timeoutMs` keeps running and saves its image in
  ComfyUI.

### Removed

- The `comfy-image` skill. Its rules are now part of the tools, where agents see them without opening anything.

[changelog/](changelog/)
