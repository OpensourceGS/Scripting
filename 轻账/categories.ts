import type { Color } from "scripting"
import { CategoryDef, CategoryId, QuickPreset, TransactionType } from "./types"

const CATEGORIES_STORAGE_KEY = "liteledger_categories_v1"

export const DEFAULT_CATEGORIES: CategoryDef[] = [
  {
    id: "food",
    name: "餐饮",
    icon: "fork.knife",
    color: "#FF6B35",
    type: "expense",
    keywords: [
      "餐", "饭", "面", "粉", "火锅", "烧烤", "拉面", "寿司", "烤肉", "麦当劳", "肯德基",
      "kfc", "mcdonald", "海底捞", "外婆家", "西贝", "美团外卖", "饿了么", "食堂", "早餐",
      "午餐", "晚餐", "夜宵", "便当", "汉堡", "披萨", "麻辣烫", "沙县", "米线", "粥", "菜",
      "小笼", "饺子", "烤鱼", "酸菜鱼", "炒菜", "盖饭", "快餐", "餐馆", "酒楼", "餐厅", "食府"
    ]
  },
  {
    id: "coffee",
    name: "饮品",
    icon: "cup.and.saucer.fill",
    color: "#A47148",
    type: "expense",
    keywords: [
      "咖啡", "奶茶", "星巴克", "starbucks", "瑞幸", "luckin", "manner", "库迪", "喜茶",
      "奈雪", "霸王茶姬", "茶百道", "一点点", "古茗", "蜜雪冰城", "拿铁", "美式", "茶饮",
      "果汁", "甜品", "蛋糕", "面包", "烘焙", "好利来", "鲍师傅", "喝"
    ]
  },
  {
    id: "transport",
    name: "出行",
    icon: "tram.fill",
    color: "#0A84FF",
    type: "expense",
    keywords: [
      "地铁", "公交", "打车", "滴滴", "高德", "曹操", "t3", "出租车", "网约车", "停车",
      "停车费", "加油", "中石化", "中石油", "充电", "特来电", "高铁", "火车", "12306",
      "机票", "航空", "航旅", "共享单车", "哈啰", "青桔", "美团单车", "过路费", "etc",
      "通勤", "交通", "快车", "专车", "顺风车"
    ]
  },
  {
    id: "grocery",
    name: "日用",
    icon: "basket.fill",
    color: "#34C759",
    type: "expense",
    keywords: [
      "超市", "便利店", "7-11", "711", "全家", "familymart", "罗森", "lawson", "盒马",
      "叮咚", "山姆", "sam", "costco", "永辉", "沃尔玛", "大润发", "物美", "屈臣氏",
      "名创优品", "水果", "蔬菜", "买菜", "日用品", "纸巾", "洗衣液", "水", "零食", "零食很忙"
    ]
  },
  {
    id: "shopping",
    name: "购物",
    icon: "bag.fill",
    color: "#AF52DE",
    type: "expense",
    keywords: [
      "淘宝", "天猫", "京东", "拼多多", "抖音商城", "得物", "苹果", "apple", "优衣库",
      "uniqlo", "zara", "muji", "无印良品", "宜家", "ikea", "迪卡侬", "服饰", "衣服",
      "鞋", "包", "数码", "耳机", "手机", "电脑", "化妆品", "护肤", "快递", "顺丰", "菜鸟"
    ]
  },
  {
    id: "housing",
    name: "居住",
    icon: "house.fill",
    color: "#5856D6",
    type: "expense",
    keywords: [
      "房租", "租金", "物业", "水费", "电费", "燃气", "煤气", "宽带", "话费", "充值",
      "中国移动", "中国联通", "中国电信", "国家电网", "供暖", "维修", "家政", "保洁"
    ]
  },
  {
    id: "entertainment",
    name: "娱乐",
    icon: "sparkles",
    color: "#FF2D55",
    type: "expense",
    keywords: [
      "电影", "猫眼", "淘票票", "游戏", "steam", "switch", "ps5", "会员", "icloud",
      "spotify", "netflix", "b站", "bilibili", "爱奇艺", "腾讯视频", "网易云", "qq音乐",
      "ktv", "密室", "剧本杀", "演出", "演唱会", "门票", "健身", "游泳", "球", "酒吧"
    ]
  },
  {
    id: "health",
    name: "医疗",
    icon: "cross.case.fill",
    color: "#FF3B30",
    type: "expense",
    keywords: [
      "医院", "诊所", "药店", "药房", "买药", "体检", "挂号", "看病", "牙科", "口腔",
      "医保", "大药房", "老百姓", "益丰", "海王星辰"
    ]
  },
  {
    id: "travel",
    name: "旅行",
    icon: "airplane",
    color: "#32ADE6",
    type: "expense",
    keywords: [
      "酒店", "民宿", "携程", "去哪儿", "飞猪", "同程", "亚朵", "全季", "汉庭", "华住",
      "希尔顿", "万豪", "airbnb", "景点", "旅游", "度假"
    ]
  },
  {
    id: "education",
    name: "学习",
    icon: "book.closed.fill",
    color: "#FF9500",
    type: "expense",
    keywords: [
      "书", "图书", "课程", "培训", "得到", "微信读书", "chatgpt", "claude", "openai",
      "cursor", "订阅", "软件", "app store", "考试", "学费", "文具"
    ]
  },
  {
    id: "salary",
    name: "薪资",
    icon: "banknote.fill",
    color: "#30D158",
    type: "income",
    keywords: ["工资", "薪资", "发薪", "月薪", "兼职", "稿费", "劳务", "收入"]
  },
  {
    id: "bonus",
    name: "进账",
    icon: "arrow.down.left.circle.fill",
    color: "#34C759",
    type: "income",
    keywords: ["奖金", "红包", "转账收款", "收款", "退款", "报销", "返现", "分红", "理财", "利息", "闲鱼卖出"]
  },
  {
    id: "other",
    name: "其他",
    icon: "ellipsis.circle.fill",
    color: "#8E8E93",
    type: "expense",
    keywords: []
  }
]

export const CATEGORY_COLOR_CHOICES: Color[] = [
  "#FF6B35",
  "#FF3B30",
  "#FF2D55",
  "#FF9500",
  "#A47148",
  "#34C759",
  "#30D158",
  "#00C7BE",
  "#32ADE6",
  "#0A84FF",
  "#5856D6",
  "#AF52DE"
]

export const CATEGORY_ICON_CHOICES: string[] = [
  "fork.knife",
  "cup.and.saucer.fill",
  "takeoutbag.and.cup.and.straw.fill",
  "tram.fill",
  "car.fill",
  "fuelpump.fill",
  "basket.fill",
  "bag.fill",
  "cart.fill",
  "house.fill",
  "bolt.fill",
  "wifi",
  "sparkles",
  "gamecontroller.fill",
  "film.fill",
  "dumbbell.fill",
  "cross.case.fill",
  "pills.fill",
  "airplane",
  "bed.double.fill",
  "book.closed.fill",
  "laptopcomputer",
  "pawprint.fill",
  "gift.fill",
  "heart.fill",
  "banknote.fill",
  "arrow.down.left.circle.fill",
  "ellipsis.circle.fill"
]

function cloneDefaults(): CategoryDef[] {
  return DEFAULT_CATEGORIES.map((c) => ({ ...c, keywords: [...c.keywords] }))
}

function normalizeLoadedCategories(raw: unknown): CategoryDef[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null
  const valid: CategoryDef[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (!item || typeof item !== "object") continue
    const rec = item as Record<string, unknown>
    const id = typeof rec.id === "string" ? rec.id.trim() : ""
    const name = typeof rec.name === "string" ? rec.name.trim() : ""
    const icon = typeof rec.icon === "string" ? rec.icon.trim() : ""
    const color = typeof rec.color === "string" ? (rec.color.trim() as Color) : ("#8E8E93" as Color)
    const type: TransactionType = rec.type === "income" ? "income" : "expense"
    const keywords = Array.isArray(rec.keywords)
      ? rec.keywords.filter((k): k is string => typeof k === "string" && k.trim().length > 0)
      : []
    if (!id || !name || !icon || seen.has(id)) continue
    seen.add(id)
    valid.push({ id, name, icon, color, type, keywords })
  }
  const hasExpense = valid.some((c) => c.type === "expense")
  const hasIncome = valid.some((c) => c.type === "income")
  if (!hasExpense || !hasIncome) return null
  return valid
}

let cachedCategories: CategoryDef[] | null = null

export function getAllCategories(forceReload = false): CategoryDef[] {
  if (!forceReload && cachedCategories) {
    return cachedCategories
  }
  try {
    const stored = Storage.get<CategoryDef[]>(CATEGORIES_STORAGE_KEY)
    const parsed = normalizeLoadedCategories(stored)
    if (parsed) {
      cachedCategories = parsed
      return parsed
    }
  } catch {
    // Fallback to defaults outside storage-capable contexts
  }
  cachedCategories = cloneDefaults()
  return cachedCategories
}

export function getCategoriesByType(type: TransactionType): CategoryDef[] {
  return getAllCategories().filter((c) => c.type === type)
}

export function saveCategories(next: CategoryDef[]): CategoryDef[] {
  const sanitized = normalizeLoadedCategories(next) ?? cloneDefaults()
  cachedCategories = sanitized
  try {
    Storage.set(CATEGORIES_STORAGE_KEY, sanitized)
  } catch {
    // Ignore storage write error
  }
  return sanitized
}

export function upsertCategory(input: {
  id?: CategoryId
  name: string
  icon: string
  color: Color
  type: TransactionType
  keywords: string[]
}): CategoryDef {
  const current = getAllCategories().map((c) => ({ ...c, keywords: [...c.keywords] }))
  const cleanName = input.name.trim()
  const cleanKeywords = input.keywords
    .map((k) => k.trim())
    .filter((k, i, arr) => k.length > 0 && arr.indexOf(k) === i)

  if (input.id) {
    const idx = current.findIndex((c) => c.id === input.id)
    if (idx >= 0) {
      const updated: CategoryDef = {
        ...current[idx],
        name: cleanName || current[idx].name,
        icon: input.icon || current[idx].icon,
        color: input.color || current[idx].color,
        type: input.type,
        keywords: cleanKeywords
      }
      current[idx] = updated
      saveCategories(current)
      return updated
    }
  }

  const newCat: CategoryDef = {
    id: `cat_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName || "新分类",
    icon: input.icon || "tag.fill",
    color: input.color || "#0A84FF",
    type: input.type,
    keywords: cleanKeywords
  }

  if (newCat.type === "expense") {
    const otherIdx = current.findIndex((c) => c.id === "other")
    if (otherIdx >= 0) {
      current.splice(otherIdx, 0, newCat)
    } else {
      current.push(newCat)
    }
  } else {
    current.push(newCat)
  }

  saveCategories(current)
  return newCat
}

export function canDeleteCategory(id: CategoryId): boolean {
  if (id === "other") return false
  const all = getAllCategories()
  const target = all.find((c) => c.id === id)
  if (!target) return false
  const sameTypeCount = all.filter((c) => c.type === target.type).length
  return sameTypeCount > 1
}

export function deleteCategory(id: CategoryId): boolean {
  if (!canDeleteCategory(id)) return false
  const next = getAllCategories().filter((c) => c.id !== id)
  saveCategories(next)
  return true
}

export function resetDefaultCategories(): CategoryDef[] {
  try {
    Storage.remove(CATEGORIES_STORAGE_KEY)
  } catch {
    // Ignore
  }
  cachedCategories = cloneDefaults()
  return cachedCategories
}

export const CATEGORIES = DEFAULT_CATEGORIES
export const EXPENSE_CATEGORIES = DEFAULT_CATEGORIES.filter((c) => c.type === "expense")
export const INCOME_CATEGORIES = DEFAULT_CATEGORIES.filter((c) => c.type === "income")

export function getCategory(id: CategoryId): CategoryDef {
  const all = getAllCategories()
  return (
    all.find((c) => c.id === id) ??
    all.find((c) => c.id === "other") ??
    all[all.length - 1] ??
    DEFAULT_CATEGORIES[DEFAULT_CATEGORIES.length - 1]
  )
}

export const DEFAULT_QUICK_PRESETS: QuickPreset[] = [
  {
    id: "preset-coffee",
    label: "咖啡",
    merchant: "咖啡",
    amount: 18,
    category: "coffee",
    icon: "cup.and.saucer.fill"
  },
  {
    id: "preset-commute",
    label: "通勤",
    merchant: "地铁通勤",
    amount: 4,
    category: "transport",
    icon: "tram.fill"
  },
  {
    id: "preset-lunch",
    label: "简餐",
    merchant: "工作餐",
    amount: 32,
    category: "food",
    icon: "fork.knife"
  }
]

export const CUSTOM_OCR_WORDS: string[] = [
  "微信支付", "支付宝", "实付款", "合计", "应付金额", "支付成功", "交易单号",
  "星巴克", "瑞幸咖啡", "Manner", "霸王茶姬", "喜茶", "盒马", "山姆",
  "美团外卖", "饿了么", "滴滴出行", "高德打车", "全家", "罗森", "7-11",
  "Apple Pay", "招商银行", "中信银行", "¥", "￥", "RMB", "CNY"
]
