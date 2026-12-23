import {
  AppIntentManager,
  AppIntentProtocol,
  Button,
  HStack,
  Image,
  Spacer,
  Text,
  VStack,
  Widget
} from "scripting"
import { EXPENSE_CATEGORIES, getCategory, INCOME_CATEGORIES } from "./categories"
import { addTransaction, getMonthSummary } from "./db"
import { formatMoney } from "./parser"
import { CategoryId, OcrEngineTag, TransactionType } from "./types"

export interface PendingSnippetBill {
  type: TransactionType
  amount: number
  category: CategoryId
  merchant: string
  note: string
  createdAt: number
  ocrEngine?: OcrEngineTag | null
  ocrElapsedMs?: number
  receiptPath?: string | null
}

export const PENDING_BILL_KEY = "liteledger_pending_bill"

/**
 * Interactive Widget & Control Widget AppIntent:
 * Instantly logs a preset transaction into SQLite without opening the app.
 */
export const QuickLogPresetIntent = AppIntentManager.register({
  name: "QuickLogPresetIntent",
  protocol: AppIntentProtocol.AppIntent,
  perform: async (payload: {
    merchant: string
    amount: number
    category: CategoryId
  }) => {
    await addTransaction({
      type: "expense",
      amount: payload.amount,
      category: payload.category,
      merchant: payload.merchant,
      source: "widget"
    })
    Widget.reloadAll()
  }
})

/**
 * Switches category directly inside the iOS 26 Shortcuts SnippetIntent card.
 */
export const SwitchSnippetCategoryIntent = AppIntentManager.register({
  name: "SwitchSnippetCategoryIntent",
  protocol: AppIntentProtocol.AppIntent,
  perform: async ({ category }: { category: CategoryId }) => {
    const current = IntentMemoryStorage.get<PendingSnippetBill>(PENDING_BILL_KEY)
    if (!current) return
    IntentMemoryStorage.set(PENDING_BILL_KEY, {
      ...current,
      category
    })
  }
})

/**
 * Toggles expense/income inside the Shortcuts SnippetIntent card.
 */
export const ToggleSnippetTypeIntent = AppIntentManager.register<void>({
  name: "ToggleSnippetTypeIntent",
  protocol: AppIntentProtocol.AppIntent,
  perform: async () => {
    const current = IntentMemoryStorage.get<PendingSnippetBill>(PENDING_BILL_KEY)
    if (!current) return
    const nextType: TransactionType = current.type === "expense" ? "income" : "expense"
    const nextCat: CategoryId = nextType === "income" ? "bonus" : "food"
    IntentMemoryStorage.set(PENDING_BILL_KEY, {
      ...current,
      type: nextType,
      category: nextCat
    })
  }
})

/**
 * iOS 26+ SnippetIntent: Interactive confirmation card shown right over
 * WeChat / Alipay after Back-Tap screenshot — zero app switching!
 */
export const ConfirmBillSnippetIntent = AppIntentManager.register<void>({
  name: "ConfirmBillSnippetIntent",
  protocol: AppIntentProtocol.SnippetIntent,
  perform: async () => {
    const draft = IntentMemoryStorage.get<PendingSnippetBill>(PENDING_BILL_KEY)
    if (!draft) {
      return (
        <VStack padding={16} spacing={6}>
          <Text font={15} fontWeight="semibold">
            未能识别到金额
          </Text>
          <Text font={12} foregroundStyle="secondaryLabel">
            请尝试截取包含支付金额的账单界面
          </Text>
        </VStack>
      )
    }

    const cat = getCategory(draft.category)
    const quickCats = (draft.type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).slice(0, 6)

    return (
      <VStack alignment="leading" spacing={12} padding={16}>
        {/* Header */}
        <HStack alignment="center" spacing={10}>
          <Image
            systemName={cat.icon}
            font={16}
            foregroundStyle={cat.color}
            frame={{ width: 34, height: 34 }}
            background={{ style: "tertiarySystemFill", shape: "circle" }}
          />
          <VStack alignment="leading" spacing={2}>
            <Text font={15} fontWeight="semibold" foregroundStyle="label" lineLimit={1}>
              {draft.merchant}
            </Text>
            <Text font={11} foregroundStyle="secondaryLabel">
              {cat.name}
              {draft.ocrEngine === "native-objc-ffi"
                ? ` · Native ObjC OCR${draft.ocrElapsedMs ? ` ${draft.ocrElapsedMs}ms` : ""}`
                : draft.ocrEngine
                  ? " · Vision OCR"
                  : " · 智能解析"}
            </Text>
          </VStack>
          <Spacer />
          <Button intent={ToggleSnippetTypeIntent()} buttonStyle="plain">
            <Text
              font={22}
              fontWeight="bold"
              fontDesign="rounded"
              monospacedDigit
              foregroundStyle={draft.type === "income" ? "systemGreen" : "label"}
            >
              {draft.type === "income" ? "+" : "-"}¥{formatMoney(draft.amount)}
            </Text>
          </Button>
        </HStack>

        {/* One-tap category adjustment capsules */}
        <HStack spacing={6}>
          {quickCats.map((c) => {
            const active = c.id === draft.category
            return (
              <Button
                key={c.id}
                intent={SwitchSnippetCategoryIntent({ category: c.id })}
                buttonStyle="plain"
              >
                <HStack
                  spacing={3}
                  padding={{ horizontal: 8, vertical: 5 }}
                  background={{
                    style: active ? "label" : "tertiarySystemFill",
                    shape: "capsule"
                  }}
                >
                  <Image
                    systemName={c.icon}
                    font={10}
                    foregroundStyle={active ? "systemBackground" : c.color}
                  />
                  <Text
                    font={11}
                    fontWeight={active ? "semibold" : "regular"}
                    foregroundStyle={active ? "systemBackground" : "label"}
                  >
                    {c.name}
                  </Text>
                </HStack>
              </Button>
            )
          })}
        </HStack>
      </VStack>
    )
  }
})

/**
 * iOS 26+ SnippetIntent: Crisp confirmation receipt shown after saving.
 */
export const SavedBillSnippetIntent = AppIntentManager.register({
  name: "SavedBillSnippetIntent",
  protocol: AppIntentProtocol.SnippetIntent,
  perform: async (payload: {
    merchant: string
    amount: number
    category: CategoryId
    type: TransactionType
  }) => {
    const cat = getCategory(payload.category)
    const summary = await getMonthSummary()
    return (
      <VStack alignment="leading" spacing={10} padding={16}>
        <HStack alignment="center" spacing={10}>
          <Image
            systemName="checkmark.circle.fill"
            font={20}
            foregroundStyle="systemGreen"
          />
          <VStack alignment="leading" spacing={2}>
            <Text font={15} fontWeight="semibold" foregroundStyle="label">
              已记入 · {payload.merchant}
            </Text>
            <Text font={11} foregroundStyle="secondaryLabel">
              {cat.name} · 本月剩余预算 ¥{formatMoney(Math.max(0, summary.remaining))}
            </Text>
          </VStack>
          <Spacer />
          <Text
            font={18}
            fontWeight="bold"
            fontDesign="rounded"
            monospacedDigit
            foregroundStyle={payload.type === "income" ? "systemGreen" : "label"}
          >
            {payload.type === "income" ? "+" : "-"}¥{formatMoney(payload.amount)}
          </Text>
        </HStack>
      </VStack>
    )
  }
})
