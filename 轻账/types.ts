import type { Color } from "scripting"

export type TransactionType = "expense" | "income"

export type BuiltinCategoryId =
  | "food"
  | "coffee"
  | "transport"
  | "shopping"
  | "grocery"
  | "housing"
  | "entertainment"
  | "health"
  | "travel"
  | "education"
  | "salary"
  | "bonus"
  | "other"

export type CategoryId = BuiltinCategoryId | (string & {})

export interface CategoryDef {
  id: CategoryId
  name: string
  icon: string
  color: Color
  type: TransactionType
  keywords: string[]
}

export interface TransactionRecord {
  id: string
  type: TransactionType
  amount: number
  category: CategoryId
  merchant: string
  note: string
  source: "ocr" | "voice" | "text" | "widget" | "manual" | "shortcut"
  ocrEngine?: OcrEngineTag | null
  receiptPath?: string | null
  createdAt: number // epoch ms
}

export interface OcrBoundingBox {
  x: number
  y: number
  width: number
  height: number
}

export interface OcrLine {
  text: string
  confidence: number
  boundingBox: OcrBoundingBox
}

export type OcrEngineTag = "native-objc-ffi" | "builtin-vision"

export interface OcrResult {
  engine: OcrEngineTag
  revision: number | null
  elapsedMs: number
  fullText: string
  lines: OcrLine[]
  fallbackReason?: string
}

export interface AmountCandidateOption {
  value: number
  label?: string
  lineText?: string
}

export interface ParsedBill {
  type: TransactionType
  amount: number | null
  category: CategoryId
  merchant: string
  note: string
  createdAt: number
  confidence: number // 0 ~ 1
  rawText: string
  ocrEngine?: OcrEngineTag
  ocrElapsedMs?: number
  matchedByMemory?: boolean
  splitFactor?: number // e.g. 2 for AA split
  amountCandidates?: AmountCandidateOption[]
  merchantCandidates?: string[]
}

export interface BudgetSummary {
  monthKey: string // YYYY-MM
  budget: number
  totalExpense: number
  totalIncome: number
  remaining: number
  ratio: number // totalExpense / budget
  daysElapsed: number
  daysInMonth: number
  expectedRatio: number // daysElapsed / daysInMonth
  dailySafeAllowance: number
}

export interface QuickPreset {
  id: string
  label: string
  merchant: string
  amount: number
  category: CategoryId
  icon: string
}
