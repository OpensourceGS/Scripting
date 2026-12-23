import { getAllCategories, getCategoriesByType } from "./categories"
import { AmountCandidateOption, CategoryId, OcrLine, OcrResult, ParsedBill, TransactionType } from "./types"

export type MerchantMemoryMap = Record<string, CategoryId>

const INCOME_KEYWORDS = [
  "收款", "已收款", "已存入", "存入零钱", "退款", "退回", "工资", "发薪",
  "奖金", "红包", "报销", "返现", "分红", "利息", "进账", "收入", "转入", "卖出"
]

const NOISE_MERCHANT_LINES = [
  /^支付成功$/,
  /^付款成功$/,
  /^交易成功$/,
  /^转账成功$/,
  /^收款成功$/,
  /^已支付$/,
  /^已收钱$/,
  /^对方已收钱$/,
  /^已存入零钱$/,
  /^已存入余额$/,
  /^已转账$/,
  /^已全额退款$/,
  /^交易关闭$/,
  /^等待付款$/,
  /^完成$/,
  /^关闭$/,
  /^返回$/,
  /^账单详情$/,
  /^交易详情$/,
  /^订单详情$/,
  /^电子小票$/,
  /^电子回单$/,
  /^收款方$/,
  /^收款方全称$/,
  /^收款人$/,
  /^付款人$/,
  /^交易对方$/,
  /^对方账户$/,
  /^对方账号$/,
  /^对方户名$/,
  /^商户全称$/,
  /^商户名称$/,
  /^商家名称$/,
  /^交易商户$/,
  /^商品说明$/,
  /^商品名称$/,
  /^商品$/,
  /^消费说明$/,
  /^支付方式$/,
  /^付款方式$/,
  /^当前状态$/,
  /^交易状态$/,
  /^交易时间$/,
  /^支付时间$/,
  /^付款时间$/,
  /^创建时间$/,
  /^转账时间$/,
  /^收款时间$/,
  /^交易单号$/,
  /^商户单号$/,
  /^转账单号$/,
  /^订单编号$/,
  /^订单号$/,
  /^交易订单号$/,
  /^流水号$/,
  /^账单编号$/,
  /^账单分类$/,
  /^账单服务$/,
  /^账单管理$/,
  /^收支类型$/,
  /^不计入收支$/,
  /^标签和备注$/,
  /^添加标签$/,
  /^添加备注$/,
  /^备注$/,
  /^记账本$/,
  /^微信支付$/,
  /^支付宝$/,
  /^云闪付$/,
  /^Apple\s*Pay$/i,
  /^扫一扫$/,
  /^收付款$/,
  /^全部账单$/,
  /^更多服务$/,
  /^联系商户$/,
  /^联系客服$/,
  /^在线客服$/,
  /^投诉$/,
  /^常见问题$/,
  /^对此订单有疑问$/,
  /^定位到聊天位置$/,
  /^查看往来记录$/,
  /^申请开发票$/,
  /^开发票$/,
  /^优惠说明$/,
  /^立减优惠$/,
  /^优惠立减$/,
  /^优惠金额$/,
  /^立减金额$/,
  /^满减优惠$/,
  /^红包抵扣$/,
  /^代金券$/,
  /^商品总价$/,
  /^商品金额$/,
  /^订单金额$/,
  /^订单总价$/,
  /^实付款$/,
  /^实付金额$/,
  /^实付$/,
  /^应付金额$/,
  /^应付$/,
  /^支付金额$/,
  /^付款金额$/,
  /^交易金额$/,
  /^消费金额$/,
  /^合计$/,
  /^总计$/,
  /^小计$/,
  /^原价$/,
  /^配送费$/,
  /^运费$/,
  /^打包费$/,
  /^包装费$/,
  /^服务费$/,
  /^税费$/,
  /^收款方备注$/,
  /^付款方留言$/,
  /^去评价$/,
  /^再来一单$/,
  /^去看看$/,
  // Payment methods & bank card lines
  /^零钱$/,
  /^零钱通$/,
  /^余额宝$/,
  /^花呗$/,
  /^借呗$/,
  /^亲属卡$/,
  /^京东白条$/,
  /^白条$/,
  /^(?:储蓄卡|信用卡|借记卡|银行卡)/,
  /(?:储蓄卡|信用卡|借记卡)\s*[（(]?\d{4}[)）]?$/,
  /^.+银行(?:储蓄卡|信用卡|借记卡)?\s*[（(]\d{4}[)）]$/,
  // Standalone category names often shown in bill detail rows
  /^(?:其他|其它|餐饮美食|餐饮|饮品|交通出行|出行|日用百货|日用|服饰装扮|购物|购物消费|生活服务|转账红包|休闲娱乐|娱乐|医疗健康|医疗|居住|旅行|学习|通讯物流|数码电器|未分类|支出|收入)$/,
  // Status bar / network / clock
  /^中国移动|^中国联通|^中国电信|^5G$|^4G$|^Wi-?Fi$/i,
  /^\d{1,2}:\d{2}$/, // status bar clock
  /^\d+%$/           // battery percentage
]

const EXCLUDE_AMOUNT_CONTEXT = [
  "余额", "立减", "优惠", "满减", "抵扣", "红包抵扣", "代金券", "折扣",
  "积分", "尾号", "卡号", "单号", "订单号", "编号", "电话", "手机",
  "税率", "数量", "件数", "找零", "原价"
]

const PREFERRED_AMOUNT_CONTEXT = [
  "实付", "实付款", "实际付款", "合计", "总计", "应付", "应付金额",
  "支付金额", "付款金额", "交易金额", "消费金额", "收款金额",
  "total", "amount", "paid", "subtotal", "grand total"
]

const AMOUNT_TAG_PATTERNS: Array<{ re: RegExp; tag: string }> = [
  { re: /实付款|实际付款|实付/, tag: "实付" },
  { re: /应付金额|应付/, tag: "应付" },
  { re: /合计|总计|总额/, tag: "合计" },
  { re: /小计/, tag: "小计" },
  { re: /原价|商品金额|商品总价/, tag: "原价" },
  { re: /优惠|立减|满减|抵扣|折扣/, tag: "优惠" },
  { re: /运费|配送费/, tag: "配送" },
  { re: /打包费|包装费/, tag: "打包" },
  { re: /退款|退回/, tag: "退款" },
  { re: /收款|进账|转入/, tag: "收款" },
  { re: /余额/, tag: "余额" },
  { re: /单价/, tag: "单价" }
]

/**
 * Convert simple spoken Chinese numbers (e.g., "三十五块五", "两百八", "十二元") into digits.
 */
function normalizeChineseNumbers(input: string): string {
  const digitMap: Record<string, number> = {
    零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9
  }
  const unitMap: Record<string, number> = {
    十: 10, 百: 100, 千: 1000, 万: 10000
  }

  function parseCnInt(s: string): number {
    let total = 0
    let section = 0
    let num = 0
    for (let i = 0; i < s.length; i++) {
      const ch = s[i]
      if (ch in digitMap) {
        num = digitMap[ch]
      } else if (ch in unitMap) {
        const unit = unitMap[ch]
        if (unit === 10000) {
          section = (section + num) * unit
          total += section
          section = 0
        } else {
          if (num === 0 && unit === 10) num = 1
          section += num * unit
        }
        num = 0
      }
    }
    // Handle shorthand like "两百八" -> 280, "三千五" -> 3500
    if (num > 0 && s.length >= 2) {
      const prev = s[s.length - 2]
      if (prev === "百") num *= 10
      else if (prev === "千") num *= 100
      else if (prev === "万") num *= 1000
    }
    return total + section + num
  }

  // Replace patterns like "三十五块五", "二十八元", "两百块"
  return input.replace(
    /([一二两三四五六七八九十百千万零]+)(?:[块元圆])([一二两三四五六七八九])?/g,
    (_, intPart: string, decPart?: string) => {
      const intVal = parseCnInt(intPart)
      if (intVal <= 0) return _
      if (decPart && decPart in digitMap) {
        return `${intVal}.${digitMap[decPart]}元`
      }
      return `${intVal}元`
    }
  )
}

/**
 * Parse a timestamp if present in OCR text or natural language ("昨天", "前天", ISO dates).
 */
export function parseDateFromText(text: string, now = Date.now()): number {
  const fullDate = text.match(
    /(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})日?(?:[\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/
  )
  if (fullDate) {
    const [, y, m, d, hh = "12", mm = "00", ss = "00"] = fullDate
    const dt = new Date(
      Number(y),
      Number(m) - 1,
      Number(d),
      Number(hh),
      Number(mm),
      Number(ss)
    )
    if (!isNaN(dt.getTime()) && dt.getTime() <= now + 86400_000) {
      return dt.getTime()
    }
  }

  const mdDate = text.match(/(\d{1,2})月(\d{1,2})日(?:\s*(\d{1,2}):(\d{2}))?/)
  if (mdDate) {
    const cur = new Date(now)
    const [, m, d, hh = "12", mm = "00"] = mdDate
    const dt = new Date(cur.getFullYear(), Number(m) - 1, Number(d), Number(hh), Number(mm))
    if (!isNaN(dt.getTime())) return dt.getTime()
  }

  if (text.includes("前天")) return now - 2 * 86400_000
  if (text.includes("昨天") || text.includes("昨晚") || text.includes("昨儿")) {
    return now - 86400_000
  }
  return now
}

/**
 * Match merchant + full text against learned memory rules first, then built-in category keywords.
 */
export function inferCategory(
  merchant: string,
  fullText: string,
  type: TransactionType,
  memoryRules: MerchantMemoryMap = {}
): { category: CategoryId; matchedByMemory: boolean } {
  const normalizedMerchant = merchant.trim().toLowerCase()

  // 1. Check user's learned merchant -> category memory first
  if (normalizedMerchant) {
    for (const [key, cat] of Object.entries(memoryRules)) {
      const k = key.trim().toLowerCase()
      if (k && (normalizedMerchant.includes(k) || k.includes(normalizedMerchant))) {
        return { category: cat, matchedByMemory: true }
      }
    }
  }

  // Also check fullText against memory keys (longer keys first)
  const hay = `${merchant} ${fullText}`.toLowerCase()
  const sortedKeys = Object.keys(memoryRules).sort((a, b) => b.length - a.length)
  for (const key of sortedKeys) {
    const k = key.trim().toLowerCase()
    if (k.length >= 2 && hay.includes(k)) {
      return { category: memoryRules[key], matchedByMemory: true }
    }
  }

  // 2. Score active categories (built-in + custom)
  const candidates = getCategoriesByType(type)
  let bestCat: CategoryId = type === "income" ? (candidates[0]?.id ?? "bonus") : "other"
  let bestScore = 0

  for (const cat of candidates) {
    let score = 0
    for (const kw of cat.keywords) {
      const lowerKw = kw.toLowerCase()
      if (normalizedMerchant.includes(lowerKw)) {
        score += 3 + Math.min(lowerKw.length, 4) * 0.4
      } else if (hay.includes(lowerKw)) {
        score += 1.5 + Math.min(lowerKw.length, 4) * 0.2
      }
    }
    if (score > bestScore) {
      bestScore = score
      bestCat = cat.id
    }
  }

  // Cross-check all expense categories if no direct keyword hit
  if (bestScore === 0 && type === "expense") {
    for (const cat of getAllCategories()) {
      if (cat.type !== "expense") continue
      for (const kw of cat.keywords) {
        if (hay.includes(kw.toLowerCase())) {
          return { category: cat.id, matchedByMemory: false }
        }
      }
    }
  }

  return { category: bestCat, matchedByMemory: false }
}

function detectTransactionType(text: string): TransactionType {
  if (/(?:^|[\s\n])\+¥?\s*\d+(?:\.\d{1,2})?/.test(text)) {
    return "income"
  }
  for (const kw of INCOME_KEYWORDS) {
    if (text.includes(kw)) {
      // Avoid false positive when receipt says "不支持退款" or "红包抵扣"
      if (kw === "退款" && text.includes("不支持退款")) continue
      if (kw === "红包" && (text.includes("抵扣") || text.includes("立减"))) continue
      return "income"
    }
  }
  return "expense"
}

interface AmountCandidate {
  value: number
  score: number
  lineIndex: number
  isPositiveSign: boolean
  label?: string
  lineText: string
  isHeroSize: boolean
}

function getLineCenterY(line: OcrLine): number {
  return line.boundingBox.y + line.boundingBox.height / 2
}

function findSameRowLeftText(lines: OcrLine[], targetIdx: number): string {
  const target = lines[targetIdx]
  if (!target) return ""
  const targetY = getLineCenterY(target)
  const tol = Math.max(target.boundingBox.height, 0.018) * 0.85
  const leftParts: OcrLine[] = []
  for (let j = 0; j < lines.length; j++) {
    if (j === targetIdx) continue
    const other = lines[j]
    if (
      Math.abs(getLineCenterY(other) - targetY) <= tol &&
      other.boundingBox.x + other.boundingBox.width <= target.boundingBox.x + 0.04
    ) {
      leftParts.push(other)
    }
  }
  leftParts.sort((a, b) => a.boundingBox.x - b.boundingBox.x)
  return leftParts.map((l) => l.text.trim()).join(" ")
}

function findSameRowRightText(lines: OcrLine[], labelIdx: number): string | null {
  const lb = lines[labelIdx]
  if (!lb) return null
  const labelY = getLineCenterY(lb)
  const tol = Math.max(lb.boundingBox.height, 0.018) * 0.9
  const rightParts: OcrLine[] = []
  for (let j = 0; j < lines.length; j++) {
    if (j === labelIdx) continue
    const other = lines[j]
    if (
      Math.abs(getLineCenterY(other) - labelY) <= tol &&
      other.boundingBox.x > lb.boundingBox.x + lb.boundingBox.width * 0.35
    ) {
      rightParts.push(other)
    }
  }
  if (rightParts.length > 0) {
    rightParts.sort((a, b) => a.boundingBox.x - b.boundingBox.x)
    return rightParts.map((l) => l.text.trim()).join(" ").trim()
  }
  return null
}

function detectAmountTag(lineText: string, leftText: string, prevText: string): string | undefined {
  const primary = `${leftText} ${lineText}`
  for (const { re, tag } of AMOUNT_TAG_PATTERNS) {
    if (re.test(primary)) return tag
  }
  for (const { re, tag } of AMOUNT_TAG_PATTERNS) {
    if (re.test(prevText)) return tag
  }
  return undefined
}

/**
 * Layout-aware OCR bill parser combining Vision boundingBox geometry + receipt heuristics.
 */
export function parseOcrBill(
  ocr: OcrResult,
  memoryRules: MerchantMemoryMap = {}
): ParsedBill {
  const lines = ocr.lines
  const fullText = ocr.fullText
  const maxHeight = lines.reduce((m, l) => Math.max(m, l.boundingBox.height), 0.01)

  const candidates: AmountCandidate[] = []

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const txt = line.text.replace(/,/g, "")
    const prevTxt = i > 0 ? lines[i - 1].text : ""
    const nextTxt = i + 1 < lines.length ? lines[i + 1].text : ""
    const sameRowLeft = findSameRowLeftText(lines, i)
    const context = `${sameRowLeft} ${prevTxt} ${txt} ${nextTxt}`.toLowerCase()

    // Skip obvious status bar region (top 5% of screenshot)
    if (line.boundingBox.height > 0 && line.boundingBox.y > 0.94) continue

    // Find numeric currency patterns in this line
    const regex = /([+-])?\s*([¥￥$]|RMB|CNY)?\s*(\d{1,6}(?:\.\d{1,2})?)\s*(元|块)?/gi
    let match: RegExpExecArray | null
    while ((match = regex.exec(txt)) !== null) {
      const [rawMatch, sign, currency, numStr, unit] = match
      const val = parseFloat(numStr)
      if (!Number.isFinite(val) || val <= 0 || val > 500000) continue

      // Reject dates, times, years, percentages, card tails, long IDs
      const startIdx = match.index
      const endIdx = startIdx + rawMatch.length
      const charBefore = startIdx > 0 ? txt[startIdx - 1] : ""
      const charAfter = endIdx < txt.length ? txt[endIdx] : ""
      if (
        charBefore === ":" ||
        charAfter === ":" ||
        charBefore === "/" ||
        charAfter === "/" ||
        charAfter === "%" ||
        charAfter === "年" ||
        charAfter === "月" ||
        charAfter === "日" ||
        charAfter === "G" ||
        charAfter === "g" ||
        (charBefore === "(" && charAfter === ")" && !currency && !unit && !numStr.includes(".")) ||
        (charBefore === "（" && charAfter === "）" && !currency && !unit && !numStr.includes(".")) ||
        (val >= 1990 && val <= 2035 && !currency && !unit && !numStr.includes("."))
      ) {
        continue
      }
      // Reject if part of a long digit string (> 6 digits like order/phone numbers)
      if (/\d{7,}/.test(txt) && !currency && !unit) continue
      // Reject bank card tail numbers like "尾号 1234"
      if (/(?:尾号|卡号|单号|订单号|流水号)/.test(`${sameRowLeft} ${txt}`) && !currency && !unit) {
        continue
      }

      let score = 0

      // 1. Visual prominence from Vision boundingBox (huge signal on payment screenshots!)
      const relHeight = line.boundingBox.height / maxHeight
      const isHeroSize = relHeight >= 0.72
      if (relHeight >= 0.78) score += 6.5
      else if (relHeight >= 0.55) score += 3.5
      else if (relHeight >= 0.35) score += 1.2

      // Upper-middle band (0.35..0.88 in bottom-left Vision coords)
      if (line.boundingBox.y >= 0.35 && line.boundingBox.y <= 0.88) {
        score += 1.5
      }

      // 2. Explicit currency symbol / decimals / sign
      if (currency) score += 4.5
      if (unit) score += 2.5
      if (sign === "-" || sign === "+") score += 3.0
      if (/\.\d{2}$/.test(numStr)) score += 2.5
      else if (/\.\d{1}$/.test(numStr)) score += 1.0

      // Standalone amount line (e.g. "-38.50" or "¥28.00")
      if (rawMatch.trim().length >= txt.trim().length - 1) {
        score += 2.2
      }

      // 3. Semantic context weighting (include same-row left label!)
      const lineAndLeftLower = `${sameRowLeft} ${txt}`.toLowerCase()
      for (const kw of PREFERRED_AMOUNT_CONTEXT) {
        if (lineAndLeftLower.includes(kw)) score += 5.0
        else if (context.includes(kw)) score += 2.2
      }
      for (const bad of EXCLUDE_AMOUNT_CONTEXT) {
        if (lineAndLeftLower.includes(bad)) score -= 7.0
        else if (prevTxt.includes(bad) && !currency) score -= 2.0
      }

      const tag = detectAmountTag(txt, sameRowLeft, prevTxt)

      candidates.push({
        value: roundMoney(val),
        score,
        lineIndex: i,
        isPositiveSign: sign === "+",
        label: tag,
        lineText: txt.trim(),
        isHeroSize
      })
    }
  }

  candidates.sort((a, b) => b.score - a.score)
  const bestAmount = candidates[0] ?? null

  // Build deduplicated top candidate amounts for interactive user selection
  const amountCandidates: AmountCandidateOption[] = []
  const seenAmounts = new Set<number>()
  for (const c of candidates) {
    if (seenAmounts.has(c.value)) continue
    if (amountCandidates.length > 0 && c.score < -3) continue
    seenAmounts.add(c.value)
    amountCandidates.push({
      value: c.value,
      label: c.label ?? (c.isHeroSize ? "主金额" : undefined),
      lineText: c.lineText
    })
    if (amountCandidates.length >= 6) break
  }

  let type = detectTransactionType(fullText)
  if (bestAmount?.isPositiveSign) {
    type = "income"
  }

  const { best: merchant, candidates: merchantCandidates } = extractMerchantsFromOcr(
    lines,
    bestAmount?.lineIndex ?? -1,
    memoryRules
  )
  const { category, matchedByMemory } = inferCategory(merchant, fullText, type, memoryRules)
  const createdAt = parseDateFromText(fullText)

  const confidence = bestAmount
    ? Math.min(0.98, Math.max(0.45, 0.5 + bestAmount.score / 18))
    : 0.25

  return {
    type,
    amount: bestAmount ? roundMoney(bestAmount.value) : null,
    category,
    merchant: merchant || (type === "income" ? "收款入账" : "消费账单"),
    note: "",
    createdAt,
    confidence,
    rawText: fullText,
    ocrEngine: ocr.engine,
    ocrElapsedMs: ocr.elapsedMs,
    matchedByMemory,
    amountCandidates,
    merchantCandidates
  }
}

function isNoiseMerchantLine(line: string): boolean {
  const trimmed = line.trim()
  if (trimmed.length < 2 || trimmed.length > 40) return true
  // Reject UI disclosure / navigation rows ending with chevron arrows (e.g. "其他 >", "餐饮美食 >")
  if (/[>›〉»＞]$/.test(trimmed)) return true
  if (/^[<‹〈«＜]/.test(trimmed)) return true
  // Reject pure numbers / money / dates / times / masked strings / long order IDs
  if (/^[+-]?[¥￥$]?\s*\d+(?:[.,]\d+)?\s*[元块]?$/.test(trimmed)) return true
  if (/^20\d{2}[-/.年]/.test(trimmed)) return true
  if (/^\d{1,2}[-/.月]\d{1,2}日?(?:\s+\d{1,2}:\d{2})?$/.test(trimmed)) return true
  if (/^\d{6,}$/.test(trimmed)) return true
  if (/^[A-Za-z0-9_-]{12,}$/.test(trimmed)) return true
  if (/\*{2,}/.test(trimmed)) return true
  for (const re of NOISE_MERCHANT_LINES) {
    if (re.test(trimmed)) return true
  }
  return false
}

const PRIMARY_MERCHANT_LABEL_INLINE =
  /^(?:商户全称|商户名称|商家名称|交易对方|收款方全称|收款方|交易商户|收款户名|对方户名|收款人|商家|门店|店铺|付款给|转账给)[:：\s]+(.+)$/
const PRIMARY_MERCHANT_LABEL_ONLY =
  /^(?:商户全称|商户名称|商家名称|交易对方|收款方全称|收款方|交易商户|收款户名|对方户名|收款人|商家|门店|店铺)$/
const PRODUCT_LABEL_INLINE =
  /^(?:商品说明|商品名称|商品|消费说明|交易说明|订单名称)[:：\s]+(.+)$/
const PRODUCT_LABEL_ONLY =
  /^(?:商品说明|商品名称|商品|消费说明|交易说明|订单名称)$/
const SECONDARY_COUNTERPARTY_INLINE =
  /^(?:对方账户|对方账号|付款人)[:：\s]+(.+)$/
const SECONDARY_COUNTERPARTY_ONLY =
  /^(?:对方账户|对方账号|付款人)$/

interface ScoredMerchant {
  name: string
  score: number
}

function extractMerchantsFromOcr(
  lines: OcrLine[],
  amountLineIdx: number,
  memoryRules: MerchantMemoryMap
): { best: string; candidates: string[] } {
  const scored: ScoredMerchant[] = []
  const pushCandidate = (raw: string, baseScore: number) => {
    const cleaned = cleanMerchant(raw)
    if (!cleaned || isNoiseMerchantLine(cleaned)) return
    let score = baseScore
    // Slightly prefer concise, readable names (2..16 chars) over long legal entity suffixes
    if (cleaned.length >= 2 && cleaned.length <= 16) score += 1.2
    if (/(?:有限公司|有限责任公司|股份有限公司|信息技术|网络科技|电子商务)$/.test(cleaned)) {
      score -= 1.5
    }
    const lower = cleaned.toLowerCase()
    for (const key of Object.keys(memoryRules)) {
      const k = key.trim().toLowerCase()
      if (k.length >= 2 && (lower.includes(k) || k.includes(lower))) {
        score += 3.0
        break
      }
    }
    scored.push({ name: cleaned, score })
  }

  const resolveFieldValue = (labelIdx: number): string | null => {
    // 1. Prefer spatially aligned text to the right on the SAME visual row
    const sameRowRight = findSameRowRightText(lines, labelIdx)
    if (sameRowRight && !isNoiseMerchantLine(sameRowRight)) {
      return sameRowRight
    }
    // 2. Otherwise check the immediately following line if vertically close
    if (labelIdx + 1 < lines.length) {
      const cur = lines[labelIdx]
      const next = lines[labelIdx + 1]
      const verticalGap = cur.boundingBox.y - next.boundingBox.y
      const closeEnough =
        verticalGap >= -0.02 && verticalGap <= Math.max(cur.boundingBox.height, 0.022) * 3.0
      if (closeEnough && !isNoiseMerchantLine(next.text)) {
        return next.text.trim()
      }
    }
    return null
  }

  // Pass 1: Explicit key-value fields (inline or same-row spatial pairing)
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].text.trim()
    if (lines[i].boundingBox.y > 0.94) continue

    const toPayMatch = t.match(/^向\s*(.+?)\s*付款$/)
    if (toPayMatch && toPayMatch[1]) {
      pushCandidate(toPayMatch[1], 16)
      continue
    }

    const pInline = t.match(PRIMARY_MERCHANT_LABEL_INLINE)
    if (pInline && pInline[1]) {
      pushCandidate(pInline[1], 16)
      continue
    }
    if (PRIMARY_MERCHANT_LABEL_ONLY.test(t)) {
      const val = resolveFieldValue(i)
      if (val) pushCandidate(val, 16)
      continue
    }

    const prodInline = t.match(PRODUCT_LABEL_INLINE)
    if (prodInline && prodInline[1]) {
      pushCandidate(prodInline[1], 10.5)
      continue
    }
    if (PRODUCT_LABEL_ONLY.test(t)) {
      const val = resolveFieldValue(i)
      if (val) pushCandidate(val, 10.5)
      continue
    }

    const secInline = t.match(SECONDARY_COUNTERPARTY_INLINE)
    if (secInline && secInline[1]) {
      pushCandidate(secInline[1], 8.5)
      continue
    }
    if (SECONDARY_COUNTERPARTY_ONLY.test(t)) {
      const val = resolveFieldValue(i)
      if (val) pushCandidate(val, 8.5)
      continue
    }
  }

  // Pass 2: Hero header directly above the main amount (classic WeChat Pay / Alipay detail screen)
  if (amountLineIdx >= 0 && amountLineIdx < lines.length) {
    const amountLine = lines[amountLineIdx]
    const amountY = getLineCenterY(amountLine)

    for (let i = 0; i < lines.length; i++) {
      if (i === amountLineIdx) continue
      const line = lines[i]
      if (line.boundingBox.y > 0.93) continue
      const dy = getLineCenterY(line) - amountY
      // In Vision bottom-left coords, lines ABOVE the amount have positive dy
      if (dy > 0.008 && dy <= 0.16 && !isNoiseMerchantLine(line.text)) {
        const centerX = line.boundingBox.x + line.boundingBox.width / 2
        const isCentered = centerX >= 0.28 && centerX <= 0.72
        const isLeftTableLabel = line.boundingBox.x < 0.22 && line.boundingBox.width < 0.28
        if (isLeftTableLabel && !isCentered) continue
        const proximityBonus = dy <= 0.09 ? 2.0 : 0.5
        pushCandidate(line.text, (isCentered ? 14.5 : 10.5) + proximityBonus)
      }
    }
  }

  // Pass 3: Upper-half clean fallback lines (with keyword/memory boost)
  const allCats = getAllCategories()
  for (const line of lines) {
    if (line.boundingBox.y > 0.93 || line.boundingBox.y < 0.30) continue
    if (isNoiseMerchantLine(line.text)) continue
    const lower = line.text.toLowerCase()
    let hasCatKw = false
    for (const cat of allCats) {
      if (cat.keywords.some((kw) => kw.length >= 2 && lower.includes(kw.toLowerCase()))) {
        hasCatKw = true
        break
      }
    }
    pushCandidate(line.text, hasCatKw ? 6.0 : 2.5)
  }

  // Sort by score descending and deduplicate
  scored.sort((a, b) => b.score - a.score)
  const deduped: string[] = []
  const seen = new Set<string>()
  for (const item of scored) {
    const key = item.name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    deduped.push(item.name)
    if (deduped.length >= 4) break
  }

  return {
    best: deduped[0] ?? "",
    candidates: deduped
  }
}

function cleanMerchant(s: string): string {
  return s
    .replace(/^(?:付款给|转账给|收款方全称[:：]?|收款方[:：]?|商户全称[:：]?|商户名称[:：]?|交易对方[:：]?|商品说明[:：]?|向)\s*/g, "")
    .replace(/\s*(?:支付成功|付款成功|交易成功|已支付)$/g, "")
    .replace(/[>›〉»＞]+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 28)
}

/**
 * Natural language & voice sentence parser:
 * Examples:
 * - "星巴克 36" -> expense ¥36 · 饮品 · 星巴克
 * - "刚和朋友吃拉面花了68，AA了一半" -> expense ¥34 · 餐饮 · 拉面 (AA)
 * - "昨天打车回家 28.5" -> yesterday, expense ¥28.5 · 出行 · 打车回家
 * - "3人AA火锅240" -> expense ¥80 · 餐饮 · 火锅
 * - "发工资 15000" -> income ¥15000 · 薪资 · 发工资
 */
export function parseNaturalText(
  rawInput: string,
  memoryRules: MerchantMemoryMap = {}
): ParsedBill {
  const trimmed = rawInput.trim()
  const normalized = normalizeChineseNumbers(trimmed)
  const type = detectTransactionType(normalized)
  const createdAt = parseDateFromText(normalized)

  // Detect AA / split factor
  let splitFactor = 1
  const peopleSplit = normalized.match(/(\d+|两|二|三|四|五|六)个?人\s*(?:aa|AA|平摊|均摊)/)
  if (peopleSplit) {
    const map: Record<string, number> = { 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6 }
    splitFactor = map[peopleSplit[1]] ?? Math.max(1, parseInt(peopleSplit[1], 10) || 1)
  } else if (/(?:aa|AA|平摊|均摊|一半)/.test(normalized)) {
    splitFactor = 2
  }

  // Remove date/split tokens before extracting the primary monetary amount
  const cleanedForAmount = normalized
    .replace(/20\d{2}[-/.年]\d{1,2}[-/.月]\d{1,2}日?/g, " ")
    .replace(/\d{1,2}:\d{2}(?::\d{2})?/g, " ")
    .replace(/(\d+)个?人\s*(?:aa|AA|平摊|均摊)/g, " ")

  const amountMatches = [...cleanedForAmount.matchAll(/[+-]?\s*[¥￥$]?\s*(\d+(?:\.\d{1,2})?)\s*(?:元|块|rmb|cny)?/gi)]
  let rawAmount: number | null = null
  if (amountMatches.length > 0) {
    // Prefer the last number with currency/decimal or largest plausible number
    let bestVal = 0
    let bestScore = -1
    for (const m of amountMatches) {
      const val = parseFloat(m[1])
      if (!Number.isFinite(val) || val <= 0 || val > 500000) continue
      let s = 1
      if (/[¥￥$元块]|rmb|cny/i.test(m[0])) s += 4
      if (m[1].includes(".")) s += 2
      if (s >= bestScore) {
        bestScore = s
        bestVal = val
      }
    }
    if (bestVal > 0) rawAmount = bestVal
  }

  const finalAmount =
    rawAmount != null ? roundMoney(rawAmount / splitFactor) : null

  // Extract clean merchant / subject text
  const merchantText = cleanedForAmount
    .replace(/[+-]?\s*[¥￥$]?\s*\d+(?:\.\d{1,2})?\s*(?:元|块|rmb|cny)?/gi, " ")
    .replace(/(?:刚才|刚刚|刚|今天|昨天|前天|昨晚|花了|花费|消费|付了|支付|买了|用了|一共|总共|支付宝|微信|刷卡|付的|和朋友|跟朋友|aa了?|AA了?|平摊|均摊|一半|，|,|。|！|!)/g, " ")
    .replace(/\s+/g, " ")
    .trim()

  const { category, matchedByMemory } = inferCategory(
    merchantText,
    normalized,
    type,
    memoryRules
  )

  const noteParts: string[] = []
  if (splitFactor > 1 && rawAmount != null) {
    noteParts.push(`${splitFactor}人AA（原价 ¥${roundMoney(rawAmount)}）`)
  }

  return {
    type,
    amount: finalAmount,
    category,
    merchant: merchantText.slice(0, 24) || (type === "income" ? "入账" : "快速记账"),
    note: noteParts.join(" · "),
    createdAt,
    confidence: finalAmount != null ? 0.92 : 0.35,
    rawText: trimmed,
    matchedByMemory,
    splitFactor: splitFactor > 1 ? splitFactor : undefined
  }
}

export function roundMoney(n: number): number {
  return Math.round(n * 100) / 100
}

export function formatMoney(n: number): string {
  const abs = Math.abs(n)
  return Number.isInteger(abs) ? abs.toFixed(0) : abs.toFixed(2)
}

export function formatMoneyFull(n: number): string {
  return Math.abs(n).toFixed(2)
}
