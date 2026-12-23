/**
 * Workspace model catalog (API › Models) shared by the Models and Rules
 * pages. Honesty rules: dots.mOCR is the only integrated model; every other
 * row is a real, publicly available model listed as an evaluation
 * candidate. Prices, throughput and accuracy are NOT fabricated.
 * Toggles/settings are mock state stored in this browser.
 */

export type Capability =
  | "ocr"
  | "text"
  | "markdown"
  | "tables"
  | "json"
  | "layout"
  | "vision"
  | "embedding"

export type ModelType = "OCR" | "Vision-language" | "Text recognition" | "Cloud OCR" | "Embedding"

export type ModelStatus = "primary" | "baseline" | "candidate" | "comparison"

export type ModelRow = {
  id: string
  name: string
  slug: string
  provider: string
  /** 1–2 letter tile + Tailwind gradient (no third-party logos). */
  tile: { label: string; className: string }
  type: ModelType
  capabilities: Capability[]
  hosting: "self-hosted" | "cloud" | "workspace"
  status: ModelStatus
  defaultEnabled: boolean
}

export const CATALOG: ModelRow[] = [
  {
    id: "dots-mocr",
    name: "dots.mOCR",
    slug: "dots.mOCR",
    provider: "SmartOCR · vLLM",
    tile: { label: "S", className: "from-blue-500 to-indigo-600" },
    type: "OCR",
    capabilities: ["ocr", "layout", "tables", "markdown", "json"],
    hosting: "workspace",
    status: "primary",
    defaultEnabled: true,
  },
  {
    id: "qwen2.5-vl-7b",
    name: "Qwen2.5-VL 7B",
    slug: "qwen2.5-vl-7b-instruct",
    provider: "Alibaba Qwen",
    tile: { label: "Q", className: "from-violet-500 to-purple-700" },
    type: "Vision-language",
    capabilities: ["ocr", "vision", "json"],
    hosting: "self-hosted",
    status: "candidate",
    defaultEnabled: false,
  },
  {
    id: "olmocr",
    name: "olmOCR 7B",
    slug: "olmocr-7b",
    provider: "Allen Institute for AI",
    tile: { label: "Ai2", className: "from-pink-500 to-rose-600" },
    type: "OCR",
    capabilities: ["ocr", "markdown", "tables"],
    hosting: "self-hosted",
    status: "candidate",
    defaultEnabled: false,
  },
  {
    id: "got-ocr2",
    name: "GOT-OCR 2.0",
    slug: "got-ocr-2.0",
    provider: "StepFun",
    tile: { label: "G", className: "from-cyan-500 to-sky-600" },
    type: "OCR",
    capabilities: ["ocr", "markdown", "tables"],
    hosting: "self-hosted",
    status: "candidate",
    defaultEnabled: false,
  },
  {
    id: "surya",
    name: "Surya",
    slug: "surya-ocr",
    provider: "Datalab",
    tile: { label: "Su", className: "from-amber-400 to-orange-500" },
    type: "OCR",
    capabilities: ["ocr", "layout", "tables"],
    hosting: "self-hosted",
    status: "candidate",
    defaultEnabled: false,
  },
  {
    id: "florence-2",
    name: "Florence-2 Large",
    slug: "florence-2-large",
    provider: "Microsoft",
    tile: { label: "F", className: "from-sky-500 to-blue-600" },
    type: "Vision-language",
    capabilities: ["ocr", "vision"],
    hosting: "self-hosted",
    status: "candidate",
    defaultEnabled: false,
  },
  {
    id: "nougat",
    name: "Nougat Base",
    slug: "nougat-base",
    provider: "Meta AI",
    tile: { label: "N", className: "from-blue-600 to-blue-800" },
    type: "OCR",
    capabilities: ["ocr", "markdown"],
    hosting: "self-hosted",
    status: "candidate",
    defaultEnabled: false,
  },
  {
    id: "pp-ocrv4",
    name: "PaddleOCR PP-OCRv4",
    slug: "pp-ocrv4",
    provider: "PaddlePaddle",
    tile: { label: "P", className: "from-indigo-500 to-blue-700" },
    type: "Text recognition",
    capabilities: ["ocr", "text"],
    hosting: "self-hosted",
    status: "candidate",
    defaultEnabled: false,
  },
  {
    id: "tesseract-5",
    name: "Tesseract 5",
    slug: "tesseract-5",
    provider: "Tesseract OCR",
    tile: { label: "T", className: "from-slate-500 to-slate-700" },
    type: "Text recognition",
    capabilities: ["ocr", "text"],
    hosting: "self-hosted",
    status: "baseline",
    defaultEnabled: false,
  },
  {
    id: "mistral-ocr",
    name: "Mistral OCR",
    slug: "mistral-ocr-latest",
    provider: "Mistral AI",
    tile: { label: "M", className: "from-orange-500 to-red-600" },
    type: "Cloud OCR",
    capabilities: ["ocr", "markdown", "tables"],
    hosting: "cloud",
    status: "comparison",
    defaultEnabled: false,
  },
  {
    id: "google-document-ai",
    name: "Document AI OCR",
    slug: "document-ai-ocr",
    provider: "Google Cloud",
    tile: { label: "G", className: "from-emerald-500 to-green-600" },
    type: "Cloud OCR",
    capabilities: ["ocr", "layout", "tables"],
    hosting: "cloud",
    status: "comparison",
    defaultEnabled: false,
  },
  {
    id: "azure-document-intelligence",
    name: "Document Intelligence Read",
    slug: "prebuilt-read",
    provider: "Microsoft Azure",
    tile: { label: "Az", className: "from-sky-400 to-blue-600" },
    type: "Cloud OCR",
    capabilities: ["ocr", "layout", "tables"],
    hosting: "cloud",
    status: "comparison",
    defaultEnabled: false,
  },
  {
    id: "aws-textract",
    name: "Textract",
    slug: "textract-analyze-document",
    provider: "Amazon Web Services",
    tile: { label: "aws", className: "from-amber-400 to-orange-500" },
    type: "Cloud OCR",
    capabilities: ["ocr", "tables", "json"],
    hosting: "cloud",
    status: "comparison",
    defaultEnabled: false,
  },
  {
    id: "bge-m3",
    name: "BGE M3",
    slug: "bge-m3",
    provider: "BAAI",
    tile: { label: "B", className: "from-zinc-600 to-zinc-800" },
    type: "Embedding",
    capabilities: ["embedding"],
    hosting: "self-hosted",
    status: "candidate",
    defaultEnabled: false,
  },
]

export const MODEL_TYPES: ModelType[] = [
  "OCR",
  "Vision-language",
  "Text recognition",
  "Cloud OCR",
  "Embedding",
]

export const DEFAULT_ENABLED: Record<string, boolean> = Object.fromEntries(
  CATALOG.map((model) => [model.id, model.defaultEnabled])
)

export const SETTINGS_KEY = "smartocr.demo.models.settings.v1"
export const ENABLED_KEY = "smartocr.demo.models.enabled.v1"

export type ModelSettings = {
  demoModels: boolean
  autoNew: boolean
  external: "allowed" | "blocked"
}

export const DEFAULT_SETTINGS: ModelSettings = {
  demoModels: true,
  autoNew: true,
  external: "allowed",
}
