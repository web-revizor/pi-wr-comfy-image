# Bundled workflows

`/comfy-install-workflows` (a pi command) copies these App Mode workflows into ComfyUI's
`workflows/pi-wr-comfy-image/`. A file that is already there is left as it is, so your edits in ComfyUI stay; to get
the original back, delete or rename your copy and run the command again. The command needs ComfyUI to be running.

All of them use core ComfyUI nodes only (ComfyUI ≥ 0.38; the FLUX.3 ones need ComfyUI ≥ 0.47). Images are saved by ComfyUI under `output/pi/`.

> **Deprecated:** `flux2_klein_t2i` and `flux2_klein_edit` still install and run, but they are no longer tested and may
> be removed in a future release. Use the FLUX.3 klein or Qwen-Image workflows for new work.

## Params

| Workflow           | Takes           | Params                                                                       |
| ------------------ | --------------- | ---------------------------------------------------------------------------- |
| `flux2_klein_t2i`  | prompt          | `seed`, `steps` (4), `aspect_ratio`, `megapixels`, `unet_name`, `clip_name`  |
| `flux2_klein_edit` | prompt, 1 image | `seed`, `steps` (4), `megapixels`, `unet_name`, `clip_name`                  |
| `flux3_klein_t2i`  | prompt          | `seed`, `steps` (16), `aspect_ratio`, `megapixels`, `unet_name`, `clip_name` |
| `flux3_klein_edit` | prompt, 1 image | `seed`, `steps` (16), `megapixels`, `unet_name`, `clip_name`                 |
| `qwen21_t2i`       | prompt          | `seed`, `steps` (25), `aspect_ratio`, `megapixels`, `unet_name`, `clip_name` |
| `qwen21_edit`      | prompt, 1 image | `seed`, `steps` (25), `resolution`, `unet_name`, `clip_name`                 |

For the edit workflows the prompt is an instruction ("make it a snowy winter night"). The output keeps the aspect of
the input image; its size is set by `megapixels` (FLUX.2 and FLUX.3, default 1 MP) or `resolution`
(Qwen-Image, about `resolution` × `resolution` pixels in multiples of 32, default 1024; `0` keeps the input size).

`unet_name` and `clip_name` accept any file in `models/diffusion_models/` and `models/text_encoders/`; pick one of the
same family (e.g. another quantization), since the text encoder type of each workflow is fixed.

## Model files

The command lists the files ComfyUI does not have; ComfyUI also offers to download them when the workflow is opened.

| Family          | File                                                                                                                                                                                     | Folder                     |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| FLUX.2 klein 4B | [flux-2-klein-4b.safetensors](https://huggingface.co/Comfy-Org/flux2-klein/resolve/main/split_files/diffusion_models/flux-2-klein-4b.safetensors)                                        | `models/diffusion_models/` |
| FLUX.2 klein 4B | [qwen_3_4b.safetensors](https://huggingface.co/Comfy-Org/flux2-klein/resolve/main/split_files/text_encoders/qwen_3_4b.safetensors)                                                       | `models/text_encoders/`    |
| FLUX.2 klein 4B | [flux2-vae.safetensors](https://huggingface.co/Comfy-Org/flux2-klein/resolve/main/split_files/vae/flux2-vae.safetensors)                                                                 | `models/vae/`              |
| FLUX.3 klein    | [flux3-image-klein-int8-convrot.safetensors](https://huggingface.co/black-forest-labs/flux-3-image-klein-comfy/resolve/main/diffusion_models/flux3-image-klein-int8-convrot.safetensors) | `models/diffusion_models/` |
| FLUX.3 klein    | [qwen3vl_4b_int8_convrot.safetensors](https://huggingface.co/black-forest-labs/flux-3-image-klein-comfy/resolve/main/text_encoders/qwen3vl_4b_int8_convrot.safetensors)                  | `models/text_encoders/`    |
| FLUX.3 klein    | [flux2-vae.safetensors](https://huggingface.co/black-forest-labs/flux-3-image-klein-comfy/resolve/main/vae/flux2-vae.safetensors) (the same file as for FLUX.2)                          | `models/vae/`              |
| Qwen-Image 2.1  | [qwen_image_2.1_int8_convrot.safetensors](https://huggingface.co/Comfy-Org/Qwen-Image-2.1/resolve/main/diffusion_models/qwen_image_2.1_int8_convrot.safetensors)                         | `models/diffusion_models/` |
| Qwen-Image 2.1  | [qwen3vl_8b_int8_convrot.safetensors](https://huggingface.co/Comfy-Org/Qwen-Image-2.1/resolve/main/text_encoders/qwen3vl_8b_int8_convrot.safetensors)                                    | `models/text_encoders/`    |
| Qwen-Image 2.1  | [qwen_image_2.1_vae_bf16.safetensors](https://huggingface.co/Comfy-Org/Qwen-Image-2.1/resolve/main/vae/qwen_image_2.1_vae_bf16.safetensors)                                              | `models/vae/`              |

The FLUX.3 klein repository asks you to accept its license on Hugging Face before the first download.

The FLUX.3 workflows use the distilled model (16 steps). `unet_name` also takes the base model,
`flux3-image-klein-base-int8-convrot.safetensors`, but it needs more steps and a CFG above 1, which these workflows do
not expose: use it in a workflow of your own.

## Model licenses

The plugin and its workflows do not include any model; the files are downloaded from their publishers and come with
their own licenses. Check them before using the results commercially:

| Family          | License                                                                                                                                                                                                                                                                                                                           |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FLUX.2 klein 4B | [Apache 2.0](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B) — commercial use allowed                                                                                                                                                                                                                                   |
| FLUX.3 klein    | [FLUX Kommunity License](https://huggingface.co/black-forest-labs/flux-3-image-klein-comfy/blob/main/LICENSE.md) — non-commercial; images may be used commercially only by people and companies with less than US$5 million yearly revenue, with a review or filter of the content and an AI disclosure where the law requires it |
| Qwen-Image 2.1  | [Qwen Research License](https://huggingface.co/Qwen/Qwen-Image-2.1/blob/main/LICENSE) — research and evaluation only; commercial use needs a license from Qwen                                                                                                                                                                    |
