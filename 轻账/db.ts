import { Device, Path, Script, Widget } from "scripting"
import { getCategory } from "./categories"
import { formatMoney, MerchantMemoryMap, roundMoney } from "./parser"
import { BudgetSummary, CategoryId, OcrEngineTag, TransactionRecord, TransactionType } from "./types"

const DB_FILE = "lite_ledger.db"
const RECEIPTS_DIR_NAME = "lite_ledger_receipts"
const DEFAULT_MONTHLY_BUDGET = 3000
const WIDGET_SUMMARY_CACHE_KEY = "liteledger_widget_summary_cache"

let dbInstance: ReturnType<typeof SQLite.open> | null = null
let schemaReady = false

function getDbPath(): string {
  return Path.join(FileManager.appGroupDocumentsDirectory, DB_FILE)
}

function getReceiptsDir(): string {
  return Path.join(FileManager.appGroupDocumentsDirectory, RECEIPTS_DIR_NAME)
}

export async function ensureDbAccess(): Promise<boolean> {
  if (!Device.isMac) return true
  if (Script.env === "widget") return false
  try {
    const grants = await Script.requestAccess(["fileSystem", "sqlite"])
    return grants.includes("fileSystem") && grants.includes("sqlite")
  } catch {
    return false
  }
}

export async function getDb() {
  if (!dbInstance) {
    dbInstance = SQLite.open(getDbPath())
  }
  if (!schemaReady) {
    await dbInstance.execute(`
      CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        amount REAL NOT NULL,
        category TEXT NOT NULL,
        merchant TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        source TEXT NOT NULL DEFAULT 'manual',
        ocr_engine TEXT,
        receipt_path TEXT,
        created_at INTEGER NOT NULL
      )
    `)
    await dbInstance.execute(`
      CREATE INDEX IF NOT EXISTS idx_tx_created_at ON transactions(created_at DESC)
    `)
    await dbInstance.execute(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )
    `)
    await dbInstance.execute(`
      CREATE TABLE IF NOT EXISTS merchant_rules (
        merchant_key TEXT PRIMARY KEY,
        category TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      )
    `)
    schemaReady = true
  }
  return dbInstance
}

export function getMonthKey(ts: number = Date.now()): string {
  const d = new Date(ts)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  return `${y}-${m}`
}

export function getMonthRange(monthKey: string): { start: number; end: number; daysInMonth: number } {
  const [yStr, mStr] = monthKey.split("-")
  const y = Number(yStr)
  const m = Number(mStr)
  const start = new Date(y, m - 1, 1, 0, 0, 0, 0).getTime()
  const end = new Date(y, m, 1, 0, 0, 0, 0).getTime()
  const daysInMonth = new Date(y, m, 0).getDate()
  return { start, end, daysInMonth }
}

function mapRow(row: any): TransactionRecord {
  return {
    id: String(row.id),
    type: (row.type === "income" ? "income" : "expense") as TransactionType,
    amount: Number(row.amount),
    category: row.category as CategoryId,
    merchant: String(row.merchant ?? ""),
    note: String(row.note ?? ""),
    source: row.source ?? "manual",
    ocrEngine: (row.ocr_engine as OcrEngineTag | null) ?? null,
    receiptPath: row.receipt_path ? String(row.receipt_path) : null,
    createdAt: Number(row.created_at)
  }
}

export function generateTxId(): string {
  return `tx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
}

export async function getMonthlyBudget(): Promise<number> {
  const db = await getDb()
  const row = await db.fetchOne<{ value: string }>(
    "SELECT value FROM settings WHERE key = ?",
    ["monthly_budget"]
  )
  if (!row) return DEFAULT_MONTHLY_BUDGET
  const val = Number(row.value)
  return Number.isFinite(val) && val > 0 ? val : DEFAULT_MONTHLY_BUDGET
}

export async function setMonthlyBudget(budget: number): Promise<void> {
  const db = await getDb()
  const safe = Math.max(100, roundMoney(budget))
  await db.execute(
    "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
    ["monthly_budget", String(safe)]
  )
  safeReloadWidgets()
}

export async function getMerchantMemoryMap(): Promise<MerchantMemoryMap> {
  const db = await getDb()
  const rows = await db.fetchAll<{ merchant_key: string; category: string }>(
    "SELECT merchant_key, category FROM merchant_rules ORDER BY updated_at DESC LIMIT 300"
  )
  const map: MerchantMemoryMap = {}
  for (const r of rows) {
    map[r.merchant_key] = r.category as CategoryId
  }
  return map
}

export async function learnMerchantRule(merchant: string, category: CategoryId): Promise<void> {
  const clean = merchant.trim().toLowerCase()
  if (clean.length < 2 || clean === "消费账单" || clean === "快速记账" || clean === "收款入账") {
    return
  }
  const db = await getDb()
  await db.execute(
    "INSERT OR REPLACE INTO merchant_rules (merchant_key, category, updated_at) VALUES (?, ?, ?)",
    [clean, category, Date.now()]
  )
}

export async function saveReceiptImage(image: UIImage): Promise<string | null> {
  try {
    const dir = getReceiptsDir()
    if (!FileManager.existsSync(dir)) {
      FileManager.createDirectorySync(dir, true)
    }
    const maxEdge = 1200
    let target: UIImage = image
    if (Math.max(image.width, image.height) > maxEdge) {
      const scale = maxEdge / Math.max(image.width, image.height)
      const thumb = image.preparingThumbnail({
        width: Math.round(image.width * scale),
        height: Math.round(image.height * scale)
      })
      if (thumb) target = thumb
    }
    const data = target.toJPEGData(0.75)
    if (!data) return null
    const filePath = Path.join(dir, `r_${Date.now()}_${Math.floor(Math.random() * 1000)}.jpg`)
    await FileManager.writeAsData(filePath, data)
    return filePath
  } catch {
    return null
  }
}

export async function addTransaction(input: {
  type: TransactionType
  amount: number
  category: CategoryId
  merchant: string
  note?: string
  source: TransactionRecord["source"]
  ocrEngine?: OcrEngineTag | null
  receiptPath?: string | null
  createdAt?: number
}): Promise<TransactionRecord> {
  const db = await getDb()
  const record: TransactionRecord = {
    id: generateTxId(),
    type: input.type,
    amount: roundMoney(Math.abs(input.amount)),
    category: input.category,
    merchant: input.merchant.trim() || getCategory(input.category).name,
    note: (input.note ?? "").trim(),
    source: input.source,
    ocrEngine: input.ocrEngine ?? null,
    receiptPath: input.receiptPath ?? null,
    createdAt: input.createdAt ?? Date.now()
  }

  await db.execute(
    `INSERT INTO transactions
      (id, type, amount, category, merchant, note, source, ocr_engine, receipt_path, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      record.id,
      record.type,
      record.amount,
      record.category,
      record.merchant,
      record.note,
      record.source,
      record.ocrEngine ?? null,
      record.receiptPath ?? null,
      record.createdAt
    ]
  )

  await learnMerchantRule(record.merchant, record.category)
  safeReloadWidgets()
  void safeIndexSpotlight(record)
  return record
}

export async function updateTransaction(record: TransactionRecord): Promise<void> {
  const db = await getDb()
  await db.execute(
    `UPDATE transactions
     SET type = ?, amount = ?, category = ?, merchant = ?, note = ?, created_at = ?
     WHERE id = ?`,
    [
      record.type,
      roundMoney(Math.abs(record.amount)),
      record.category,
      record.merchant.trim() || getCategory(record.category).name,
      record.note.trim(),
      record.createdAt,
      record.id
    ]
  )
  await learnMerchantRule(record.merchant, record.category)
  safeReloadWidgets()
  void safeIndexSpotlight(record)
}

export async function deleteTransaction(id: string): Promise<void> {
  const db = await getDb()
  const existing = await getTransactionById(id)
  await db.execute("DELETE FROM transactions WHERE id = ?", [id])
  if (existing?.receiptPath && FileManager.existsSync(existing.receiptPath)) {
    try {
      FileManager.removeSync(existing.receiptPath)
    } catch {
      // Ignore cleanup error
    }
  }
  safeReloadWidgets()
  void safeDeleteSpotlight(id)
}

export async function getTransactionById(id: string): Promise<TransactionRecord | null> {
  const db = await getDb()
  const row = await db.fetchOne<any>("SELECT * FROM transactions WHERE id = ?", [id])
  return row ? mapRow(row) : null
}

export async function getMonthTransactions(
  monthKey: string = getMonthKey()
): Promise<TransactionRecord[]> {
  const db = await getDb()
  const { start, end } = getMonthRange(monthKey)
  const rows = await db.fetchAll<any>(
    "SELECT * FROM transactions WHERE created_at >= ? AND created_at < ? ORDER BY created_at DESC",
    [start, end]
  )
  return rows.map(mapRow)
}

export async function getRecentTransactions(limit = 5): Promise<TransactionRecord[]> {
  const db = await getDb()
  const rows = await db.fetchAll<any>(
    "SELECT * FROM transactions ORDER BY created_at DESC LIMIT ?",
    [limit]
  )
  return rows.map(mapRow)
}

export async function getMonthSummary(
  monthKey: string = getMonthKey()
): Promise<BudgetSummary> {
  const [txs, budget] = await Promise.all([
    getMonthTransactions(monthKey),
    getMonthlyBudget()
  ])
  const { daysInMonth } = getMonthRange(monthKey)
  const now = new Date()
  const currentMonthKey = getMonthKey(now.getTime())
  const daysElapsed =
    monthKey === currentMonthKey
      ? Math.max(1, now.getDate())
      : monthKey < currentMonthKey
        ? daysInMonth
        : 1

  let totalExpense = 0
  let totalIncome = 0
  for (const tx of txs) {
    if (tx.type === "expense") totalExpense += tx.amount
    else totalIncome += tx.amount
  }
  totalExpense = roundMoney(totalExpense)
  totalIncome = roundMoney(totalIncome)

  const remaining = roundMoney(budget - totalExpense)
  const daysLeft = Math.max(1, daysInMonth - daysElapsed + 1)
  const dailySafeAllowance = remaining > 0 ? roundMoney(remaining / daysLeft) : 0

  const summary: BudgetSummary = {
    monthKey,
    budget,
    totalExpense,
    totalIncome,
    remaining,
    ratio: budget > 0 ? totalExpense / budget : 0,
    daysElapsed,
    daysInMonth,
    expectedRatio: daysElapsed / daysInMonth,
    dailySafeAllowance
  }

  if (monthKey === currentMonthKey) {
    try {
      Storage.set(WIDGET_SUMMARY_CACHE_KEY, summary)
    } catch {
      // Ignore cache mirror errors
    }
  }

  return summary
}

export function getCachedWidgetSummary(): BudgetSummary {
  try {
    const cached = Storage.get<BudgetSummary>(WIDGET_SUMMARY_CACHE_KEY)
    if (cached && cached.monthKey === getMonthKey()) {
      return cached
    }
  } catch {
    // ignore
  }
  const now = new Date()
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const daysElapsed = Math.max(1, now.getDate())
  return {
    monthKey: getMonthKey(),
    budget: DEFAULT_MONTHLY_BUDGET,
    totalExpense: 0,
    totalIncome: 0,
    remaining: DEFAULT_MONTHLY_BUDGET,
    ratio: 0,
    daysElapsed,
    daysInMonth,
    expectedRatio: daysElapsed / daysInMonth,
    dailySafeAllowance: roundMoney(DEFAULT_MONTHLY_BUDGET / Math.max(1, daysInMonth - daysElapsed + 1))
  }
}

export interface DailySpendPoint {
  day: string
  dayNum: number
  amount: number
}

export async function getDailyExpenseSeries(
  monthKey: string = getMonthKey()
): Promise<DailySpendPoint[]> {
  const txs = await getMonthTransactions(monthKey)
  const { daysInMonth } = getMonthRange(monthKey)
  const now = new Date()
  const isCurrent = monthKey === getMonthKey(now.getTime())
  const lastDay = isCurrent ? now.getDate() : daysInMonth
  const startDay = Math.max(1, lastDay - 13) // crisp 14-day window

  const buckets = new Map<number, number>()
  for (let d = startDay; d <= lastDay; d++) buckets.set(d, 0)

  for (const tx of txs) {
    if (tx.type !== "expense") continue
    const day = new Date(tx.createdAt).getDate()
    if (buckets.has(day)) {
      buckets.set(day, roundMoney((buckets.get(day) ?? 0) + tx.amount))
    }
  }

  return Array.from(buckets.entries()).map(([dayNum, amount]) => ({
    day: `${dayNum}日`,
    dayNum,
    amount
  }))
}

export interface CategorySpendItem {
  category: CategoryId
  name: string
  icon: string
  color: string
  amount: number
  count: number
  percent: number
}

export async function getCategoryBreakdown(
  monthKey: string = getMonthKey()
): Promise<CategorySpendItem[]> {
  const txs = await getMonthTransactions(monthKey)
  const totals = new Map<CategoryId, { amount: number; count: number }>()
  let grandTotal = 0

  for (const tx of txs) {
    if (tx.type !== "expense") continue
    grandTotal += tx.amount
    const prev = totals.get(tx.category) ?? { amount: 0, count: 0 }
    totals.set(tx.category, {
      amount: roundMoney(prev.amount + tx.amount),
      count: prev.count + 1
    })
  }

  return Array.from(totals.entries())
    .map(([category, stat]) => {
      const def = getCategory(category)
      return {
        category,
        name: def.name,
        icon: def.icon,
        color: def.color,
        amount: stat.amount,
        count: stat.count,
        percent: grandTotal > 0 ? stat.amount / grandTotal : 0
      }
    })
    .sort((a, b) => b.amount - a.amount)
}

function safeReloadWidgets() {
  try {
    if (typeof Widget !== "undefined" && typeof Widget.reloadAll === "function") {
      Widget.reloadAll()
    }
  } catch {
    // Ignore outside widget-capable contexts
  }
}

async function safeIndexSpotlight(record: TransactionRecord) {
  try {
    if (Script.env === "widget" || typeof Spotlight === "undefined") return
    const cat = getCategory(record.category)
    const sign = record.type === "income" ? "+" : "-"
    const dateStr = formatDateShort(record.createdAt)
    await Spotlight.index({
      id: record.id,
      title: `${record.merchant}  ${sign}¥${formatMoney(record.amount)}`,
      contentDescription: `${cat.name} · ${dateStr}${record.note ? ` · ${record.note}` : ""}`,
      keywords: [record.merchant, cat.name, "轻账", "账单", record.type === "income" ? "收入" : "支出"],
      contentCreationDate: new Date(record.createdAt),
      parameters: { txId: record.id }
    })
  } catch {
    // Spotlight indexing is best-effort
  }
}

async function safeDeleteSpotlight(id: string) {
  try {
    if (Script.env === "widget" || typeof Spotlight === "undefined") return
    await Spotlight.delete(id)
  } catch {
    // Ignore
  }
}

export function formatDateShort(ts: number): string {
  const d = new Date(ts)
  const m = d.getMonth() + 1
  const day = d.getDate()
  const hh = String(d.getHours()).padStart(2, "0")
  const mm = String(d.getMinutes()).padStart(2, "0")
  return `${m}月${day}日 ${hh}:${mm}`
}

export function formatDayHeader(ts: number): string {
  const d = new Date(ts)
  const now = new Date()
  const todayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`
  const targetKey = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
  const yesterday = new Date(now.getTime() - 86400_000)
  const yKey = `${yesterday.getFullYear()}-${yesterday.getMonth()}-${yesterday.getDate()}`
  const weekDays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"]

  if (targetKey === todayKey) return `今天 · ${d.getMonth() + 1}月${d.getDate()}日`
  if (targetKey === yKey) return `昨天 · ${d.getMonth() + 1}月${d.getDate()}日`
  return `${d.getMonth() + 1}月${d.getDate()}日 ${weekDays[d.getDay()]}`
}
