# Bundled workflows

`/comfy-install-workflows` (a pi command) copies these App Mode workflows into ComfyUI's
`workflows/pi-wr-comfy-image/`. A file that is already there is left as it is, so your edits in ComfyUI stay; to get
the original back, delete or rename your copy and run the command again. The command needs ComfyUI to be running.

All of them use core ComfyUI nodes only (ComfyUI ≥ 0.38; the FLUX.3 ones need ComfyUI ≥ 0.41, the MOSS-Image ones
ComfyUI ≥ 0.43, the Ideogram 4.6 ones ComfyUI ≥ 0.48). Images are saved by ComfyUI under `output/pi/`.

> **Deprecated:** `flux2_klein_t2i` and `flux2_klein_edit` still install and run, but they are no longer tested and may
> be removed in a future release. Use the FLUX.3 klein or Qwen-Image workflows for new work.

## Params

| Workflow           | Takes           | Params                                                                                            |
| ------------------ | --------------- | ------------------------------------------------------------------------------------------------- |
| `flux2_klein_t2i`  | prompt          | `seed`, `steps` (4), `aspect_ratio`, `megapixels`, `unet_name`, `clip_name`                       |
| `flux2_klein_edit` | prompt, 1 image | `seed`, `steps` (4), `megapixels`, `unet_name`, `clip_name`                                       |
| `flux3_klein_t2i`  | prompt          | `seed`, `steps` (16), `aspect_ratio`, `megapixels`, `unet_name`, `clip_name`                      |
| `flux3_klein_edit` | prompt, 1 image | `seed`, `steps` (16), `megapixels`, `unet_name`, `clip_name`                                      |
| `ideogram46_t2i`   | prompt          | `magic_prompt` (on), `seed`, `steps` (12), `aspect_ratio`, `megapixels`, `unet_name`, `clip_name` |
| `ideogram46_edit`  | prompt, 1 image | `magic_prompt` (on), `seed`, `steps` (12), `megapixels`, `unet_name`, `clip_name`                 |
| `moss_t2i`         | prompt          | `seed`, `steps` (25), `aspect_ratio`, `megapixels`, `unet_name`, `clip_name`                      |
| `moss_edit`        | prompt, 1 image | `seed`, `steps` (30), `megapixels`, `unet_name`, `clip_name`                                      |
| `qwen21_t2i`       | prompt          | `seed`, `steps` (25), `aspect_ratio`, `megapixels`, `unet_name`, `clip_name`                      |
| `qwen21_edit`      | prompt, 1 image | `seed`, `steps` (25), `resolution`, `unet_name`, `clip_name`                                      |

For the edit workflows the prompt is an instruction ("make it a snowy winter night"). The output keeps the aspect of
the input image; its size is set by `megapixels` (FLUX.2, FLUX.3, Ideogram 4.6 and MOSS-Image, default 1 MP) or `resolution`
(Qwen-Image, about `resolution` × `resolution` pixels in multiples of 32, default 1024; `0` keeps the input size).

`unet_name` and `clip_name` accept any file in `models/diffusion_models/` and `models/text_encoders/`; pick one of the
same family (e.g. another quantization), since the text encoder type of each workflow is fixed.

## Model files

The command lists the files ComfyUI does not have; ComfyUI also offers to download them when the workflow is opened.

| Family          | File                                                                                                                                                                                                                                | Folder                     |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| FLUX.2 klein 4B | [flux-2-klein-4b.safetensors](https://huggingface.co/Comfy-Org/flux2-klein/resolve/main/split_files/diffusion_models/flux-2-klein-4b.safetensors)                                                                                   | `models/diffusion_models/` |
| FLUX.2 klein 4B | [qwen_3_4b.safetensors](https://huggingface.co/Comfy-Org/flux2-klein/resolve/main/split_files/text_encoders/qwen_3_4b.safetensors)                                                                                                  | `models/text_encoders/`    |
| FLUX.2 klein 4B | [flux2-vae.safetensors](https://huggingface.co/Comfy-Org/flux2-klein/resolve/main/split_files/vae/flux2-vae.safetensors)                                                                                                            | `models/vae/`              |
| FLUX.3 klein    | [flux3-image-klein-int8-convrot.safetensors](https://huggingface.co/black-forest-labs/flux-3-image-klein-comfy/resolve/main/diffusion_models/flux3-image-klein-int8-convrot.safetensors)                                            | `models/diffusion_models/` |
| FLUX.3 klein    | [qwen3vl_4b_int8_convrot.safetensors](https://huggingface.co/black-forest-labs/flux-3-image-klein-comfy/resolve/main/text_encoders/qwen3vl_4b_int8_convrot.safetensors)                                                             | `models/text_encoders/`    |
| FLUX.3 klein    | [flux2-vae.safetensors](https://huggingface.co/black-forest-labs/flux-3-image-klein-comfy/resolve/main/vae/flux2-vae.safetensors) (the same file as for FLUX.2)                                                                     | `models/vae/`              |
| Ideogram 4.6    | [ideogram_4.6_int8_convrot.safetensors](https://huggingface.co/ideogram-ai/Ideogram-4.6-dev-Comfy/resolve/main/diffusion_models/ideogram_4.6_int8_convrot.safetensors)                                                              | `models/diffusion_models/` |
| Ideogram 4.6    | [qwen3vl_8b_int8_convrot.safetensors](https://huggingface.co/Comfy-Org/Qwen-Image-2.1/resolve/main/text_encoders/qwen3vl_8b_int8_convrot.safetensors) (the same file as for Qwen-Image 2.1)                                         | `models/text_encoders/`    |
| Ideogram 4.6    | [flux2-vae.safetensors](https://huggingface.co/ideogram-ai/Ideogram-4.6-dev-Comfy/resolve/main/vae/flux2-vae.safetensors) (the same file as for FLUX.2 and FLUX.3)                                                                  | `models/vae/`              |
| Ideogram 4.6    | [qwen3vl_8b_ideogram_4.6_magic_prompt_lora_bf16.safetensors](https://huggingface.co/ideogram-ai/Ideogram-4.6-dev-Comfy/resolve/main/loras/qwen3vl_8b_ideogram_4.6_magic_prompt_lora_bf16.safetensors) (0.84 GB, for `magic_prompt`) | `models/loras/`            |
| MOSS-Image      | [moss_image_sft_int8_convrot.safetensors](https://huggingface.co/Comfy-Org/MOSS-Image/resolve/main/diffusion_models/moss_image_sft_int8_convrot.safetensors) (5.4 GB)                                                               | `models/diffusion_models/` |
| MOSS-Image      | [qwen3.5_9b_w4a8_gptq.safetensors](https://huggingface.co/Comfy-Org/MOSS-Image/resolve/main/text_encoders/qwen3.5_9b_w4a8_gptq.safetensors) (7.3 GB)                                                                                | `models/text_encoders/`    |
| MOSS-Image      | [flux2-vae_small.safetensors](https://huggingface.co/Comfy-Org/MOSS-Image/resolve/main/vae/flux2-vae_small.safetensors) (0.25 GB, not the same file as `flux2-vae`)                                                                 | `models/vae/`              |
| MOSS-Image      | [moss_image_edit_lora_rank_64_bf16.safetensors](https://huggingface.co/Comfy-Org/MOSS-Image/resolve/main/loras/moss_image_edit_lora_rank_64_bf16.safetensors) (0.3 GB, for `moss_edit`)                                             | `models/loras/`            |
| Qwen-Image 2.1  | [qwen_image_2.1_int8_convrot.safetensors](https://huggingface.co/Comfy-Org/Qwen-Image-2.1/resolve/main/diffusion_models/qwen_image_2.1_int8_convrot.safetensors)                                                                    | `models/diffusion_models/` |
| Qwen-Image 2.1  | [qwen3vl_8b_int8_convrot.safetensors](https://huggingface.co/Comfy-Org/Qwen-Image-2.1/resolve/main/text_encoders/qwen3vl_8b_int8_convrot.safetensors)                                                                               | `models/text_encoders/`    |
| Qwen-Image 2.1  | [qwen_image_2.1_vae_bf16.safetensors](https://huggingface.co/Comfy-Org/Qwen-Image-2.1/resolve/main/vae/qwen_image_2.1_vae_bf16.safetensors)                                                                                         | `models/vae/`              |

The FLUX.3 klein and Ideogram 4.6 repositories ask you to accept their license on Hugging Face before the first
download.

The FLUX.3 workflows use the distilled model (16 steps). `unet_name` also takes the base model,
`flux3-image-klein-base-int8-convrot.safetensors`, but it needs more steps and a CFG above 1, which these workflows do
not expose: use it in a workflow of your own.

The Ideogram 4.6 workflows follow ComfyUI's Ideogram 4.6 templates: 12 steps without CFG, and the edit puts back the
pixels it did not change. `magic_prompt` (on by default, as in the templates) has the text encoder with Ideogram's
LoRA rewrite the prompt into the detailed caption the model was trained on; the edit's caption also says what to keep.
It adds about 40 s to the first image of a prompt (an edit about 20 s); later images of the same prompt reuse the
caption. Without it, short prompts give plainer pictures, an "oil painting" sometimes comes out as a canvas on a
checkerboard, and a short edit instruction may change too little.

`ideogram_4.6_int8_convrot` is about 9.6 GB and runs on a 12 GB card. Tested there (RTX 3060 12 GB) with the
[`qwen3vl_8b_w4a8`](https://huggingface.co/Comfy-Org/Qwen-Image-2.1/resolve/main/text_encoders/qwen3vl_8b_w4a8.safetensors)
text encoder (6.3 GB, pass it as `clip_name`), models loaded: one 1 MP image about 20 s, an edit about 25 s, plus the
magic prompt for a new prompt. A smaller community quantization,
[`ideogram_4.6_mixed_6p5.safetensors`](https://huggingface.co/PotatoForge/Ideogram-4.6-dev-Mixed-INT-Quants) (7 GB, same
license), gives nearly the same pictures through `unet_name`, about 20 % slower.

The MOSS-Image workflows follow ComfyUI's MOSS-Image templates, without the prompt enhancer. The model draws text in the
image well, Cyrillic included: put the words in double quotes. `moss_edit` redraws the whole picture, so say what changes
and name everything that must stay: "Change only the season and the time of day to a snowy winter night. Keep the
lighthouse, the cliff, the sea, the composition and the oil painting style unchanged." A short "make it a snowy winter
night" can lose the subject, and small details change either way; FLUX.3 klein keeps more of the picture.

Tested on an RTX 3060 12 GB with 32 GB of RAM, models loaded: one 1 MP image about 40 s, an edit about 60 s.

## Examples

"a lighthouse on a cliff at sunset, oil painting":

![FLUX.3 klein, Qwen-Image 2.1, Ideogram 4.6 and MOSS-Image, text to image](https://raw.githubusercontent.com/web-revizor/pi-wr-comfy-image/main/docs/images/t2i.jpg)

"make it a snowy winter night":

![Input image, then its FLUX.3 klein, Qwen-Image 2.1, Ideogram 4.6 and MOSS-Image edits](https://raw.githubusercontent.com/web-revizor/pi-wr-comfy-image/main/docs/images/edit.jpg)

RTX 3060 12 GB, 1024×1024, default steps (FLUX.3 klein 16, Qwen-Image 25, Ideogram 12, MOSS-Image 25 and 30 for the
edit), time of a run with the models already loaded, peak memory of the whole card. Qwen-Image and Ideogram ran with the
`qwen3vl_8b_w4a8` text encoder, Ideogram with `magic_prompt` on: the first image of a new prompt takes about 40 s
longer, a first edit about 20 s. MOSS-Image got a longer edit instruction that also names what to keep: with the short
one it redraws the scene (see [Model files](#model-files)).

Text in the image, from MOSS-Image:

![MOSS-Image: a bakery with the sign MOON & RYE and a chalkboard, and a Ukrainian travel poster](https://raw.githubusercontent.com/web-revizor/pi-wr-comfy-image/main/docs/images/moss-text.jpg)

More from Qwen-Image 2.1, generated images on top, the same images edited below:

![Qwen-Image 2.1, three images and an edit of each](https://raw.githubusercontent.com/web-revizor/pi-wr-comfy-image/main/docs/images/qwen.jpg)

An edit can come back unchanged or oversharpened on some seeds. Run it again with another seed: the examples use seeds
43 and 44.

## Model licenses

The plugin and its workflows do not include any model; the files are downloaded from their publishers and come with
their own licenses. Check them before using the results commercially:

| Family          | License                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FLUX.2 klein 4B | [Apache 2.0](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B) — commercial use allowed                                                                                                                                                                                                                                                                                                                           |
| FLUX.3 klein    | [FLUX Kommunity License](https://huggingface.co/black-forest-labs/flux-3-image-klein-comfy/blob/main/LICENSE.md) — non-commercial; images may be used commercially only by people and companies with less than US$5 million yearly revenue, with a review or filter of the content and an AI disclosure where the law requires it                                                                                         |
| Ideogram 4.6    | [Ideogram 4.6 Non-Commercial License](https://huggingface.co/ideogram-ai/Ideogram-4.6-dev/blob/main/model_licenses/LICENSE-IDEOGRAM-4-6-NON-COMMERCIAL) — non-commercial; commercial use only by people and companies with less than US$1 million yearly revenue (with affiliates); offering the model to others as an API or hosted service needs a separate agreement; it also limits what you may do with the images   |
| MOSS-Image      | [Apache 2.0](https://huggingface.co/OpenMOSS-Team/MOSS-Image-SFT) — commercial use allowed; this covers the model, the text encoder and the VAE. The edit LoRA of `moss_edit` comes from [another author](https://huggingface.co/chinoll/Moss-Image-Edit) who states no license for its weights, although the ComfyUI repository that hosts the copy is marked Apache 2.0: ask the author before using edits commercially |
| Qwen-Image 2.1  | [Qwen Research License](https://huggingface.co/Qwen/Qwen-Image-2.1/blob/main/LICENSE) — research and evaluation only; commercial use needs a license from Qwen                                                                                                                                                                                                                                                            |
