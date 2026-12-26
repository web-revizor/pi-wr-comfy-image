## Unreleased

- ★ MOSS-Image workflows, `moss_t2i` and `moss_edit`: the model is Apache 2.0, so generated images may be used
  commercially (the license of the edit LoRA is not stated by its author). Needs ComfyUI 0.43 or newer and 13.3 GB of
  model files; runs on a 12 GB card. Run `/comfy-install-workflows` to get them.
- The agent is now told to name what must stay unchanged in an edit, which keeps more of the original picture.
- ComfyUI 0.50 no longer logs deprecation warnings when the plugin talks to it, and the plugin keeps working once
  ComfyUI drops the old addresses. Tested with ComfyUI 0.50.0.
