# Magic Layer

**Turn Any Image Into Editable Layers — A Canva-style AI Design Studio in Your Browser.**

## About

**Magic Layer** is an open-source, layer-based design editor powered by on-device AI and free-tier AI providers. Upload any image or start from a template to separate subjects, extract editable text, apply filters and masks, generate AI images & copywriting, and export to PNG, Transparent PNG, JPG, WebP, SVG, PDF, PSD, or ZIP.

## Feature Checklist

### Core Layer Engine
- [x] Layer types: `image`, `text`, `shape` (rect, circle, triangle, star, line), `svg`, `group`, `background`
- [x] Layers panel: drag-to-reorder, inline rename, show/hide, lock/unlock, duplicate, delete, group/ungroup
- [x] Opacity slider & 12 blend modes (`multiply`, `screen`, `overlay`, etc.)
- [x] Konva canvas: move, resize, rotate, smart snap guides, grid overlay, pixel rulers, `Ctrl+Wheel` zoom, `Space+Drag` pan, marquee multi-select
- [x] 60-step Undo/Redo + shortcuts (`Ctrl+Z/Y/C/V/D/G`, `Delete`, `Arrow` / `Shift+Arrow` nudge)
- [x] Rich Text: Google Fonts picker, size, weight, letter spacing, line height, color, gradient, drop shadow, outline, curved text
- [x] Image Tools: flip H/V, clipping masks (circle, rounded, triangle, star), filters (brightness, contrast, blur, grayscale, sepia)
- [x] IndexedDB auto-save + portable JSON project save/load
- [x] Multi-format Export: PNG, Transparent PNG, JPG, WebP, SVG, PDF, PSD (`ag-psd`), ZIP at `1x / 2x / 4x`

### AI Features (Non-Destructive — Always Creates New Layers)
- [x] **Background Remover**: `@imgly/background-removal` (100% in-browser, free)
- [x] **Object Select / Cut-out**: SlimSAM (`Xenova/slimsam-77-uniform` via `@huggingface/transformers`)
- [x] **Magic Eraser Brush**: Interactive brush + diffusion inpainting
- [x] **Upscale 2x / 4x**: Hugging Face Swin2SR (with key) + Web Worker sharpened upscaler fallback
- [x] **Text-to-Image**: Pollinations.ai (free, keyless) + Hugging Face FLUX fallback
- [x] **AI Copywriting**: Groq / Gemini / OpenRouter / Pollinations Text fallback chain
- [x] **OCR Text Extraction**: `tesseract.js`
- [x] **Color Palette Extraction**: Web Worker color quantizer
- [x] **Stock Photos & SVG Icons**: Pexels / Unsplash / Picsum + Iconify open-source SVG icons
- [x] **AI Auto-Layout**: LLM generates editable JSON layer compositions

## Getting Started

```bash
npm install
cp .env.example .env   # optional — works out-of-the-box without keys!
npm run dev
```

### Google Colab (Qwen-Image-Layered GPU)

Run `Qwen/Qwen-Image-Layered` on Google Colab GPU to decompose images into RGBA layers:

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/ajeet3301/MAGIC-LAYER/blob/main/colab/Qwen_Image_Layered_Magic_Layer.ipynb)

Notebook path: [colab/Qwen_Image_Layered_Magic_Layer.ipynb](colab/Qwen_Image_Layered_Magic_Layer.ipynb)

Build for production:

```bash
npm run build
```

## Free APIs & How to Get Keys (All Optional)

Magic Layer works **with zero API keys** using Pollinations.ai, Iconify, Picsum, and local WebAssembly/WebGPU models. Add any of these free-tier keys to `.env` for extra providers and higher limits:

| Variable | Provider | Where to Get Free Key |
|---|---|---|
| `VITE_HF_TOKEN` | Hugging Face Inference (FLUX, Swin2SR) | https://huggingface.co/settings/tokens |
| `VITE_GROQ_API_KEY` | Groq (`llama-3.3-70b-versatile`) | https://console.groq.com/keys |
| `VITE_GEMINI_API_KEY` | Google Gemini (`gemini-2.0-flash`) | https://aistudio.google.com/app/apikey |
| `VITE_OPENROUTER_API_KEY` | OpenRouter free models | https://openrouter.ai/keys |
| `VITE_PEXELS_API_KEY` | Pexels Stock Photos | https://www.pexels.com/api/ |
| `VITE_UNSPLASH_ACCESS_KEY` | Unsplash Stock Photos | https://unsplash.com/developers |

## Contributors

- **ajeet3301** — Creator & Maintainer
- **Claude** (Anthropic) — AI Engineering & Architecture Contributor
