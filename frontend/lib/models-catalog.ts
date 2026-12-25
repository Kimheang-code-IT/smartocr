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
  /** The maker's logo, a file in `public/models`. Trademarks of their owners; only used to name the model. */
  logo: string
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
    logo: "/models/dots.svg",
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
    logo: "/models/qwen.svg",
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
    logo: "/models/ai2.svg",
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
    logo: "/models/stepfun.svg",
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
    logo: "/models/datalab.png",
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
    logo: "/models/microsoft.svg",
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
    logo: "/models/meta.svg",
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
    logo: "/models/paddle.png",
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
    logo: "/models/tesseract.png",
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
    logo: "/models/mistral.svg",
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
    logo: "/models/googlecloud.svg",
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
    logo: "/models/azure.svg",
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
    logo: "/models/aws.svg",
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
    logo: "/models/baai.svg",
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
