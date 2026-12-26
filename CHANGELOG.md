# Changelog

<!-- Generated from changelog/ by ~/.claude/tools/changelog: write new items in changelog/unreleased.md. -->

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

## [0.4.0]

### Added

- App Mode fields inside dynamic combos now work as params. Switching the combo's option sends that option's fields.
- Workflows that need a model or node you do not have are marked in the workflow list.
- `comfy_generate` shows the elapsed time while it runs.
- App Mode inputs that cannot be used from pi are listed by `comfy_workflow_inputs`.
- Agents get short usage rules for the ComfyUI tools.
- A `comfy-image` skill helps agents pick a workflow, write prompts and react to errors. Run it with `/skill:comfy-image`.

- Simple mode for small models: one `generate_image` tool over two workflows you pick. Turn it on with `/comfy-simple`.

### Changed

- A workflow that fails twice in a row is refused for 2 minutes, and the agent is told to stop and report why.
- A workflow whose model file is not installed is refused before anything is queued.
- Errors end with what to do next, and a wrong workflow name suggests the full one.
- A fractional value for a whole-number param is rounded.
- Params that pick a model file are left out of the short listing. They still work; `verbose` shows them.
- The bundled FLUX.2 klein workflows are deprecated. Use the Qwen-Image workflows.
- The workflow list in the tool description updates when your workflows change, without `/reload`.
- Param names of dynamic combo fields use the field name, e.g. `photo` instead of `switch.photo`.

### Fixed

- Several images requested at once no longer time out while waiting in ComfyUI's queue.
- Two results saved in the same second no longer overwrite each other.
- Using the same input image again no longer adds another file to ComfyUI's `input/` folder.
