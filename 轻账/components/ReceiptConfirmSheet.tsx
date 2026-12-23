import {
  Button,
  DisclosureGroup,
  Form,
  HStack,
  Image,
  LazyVGrid,
  NavigationStack,
  Picker,
  ScrollView,
  Section,
  Spacer,
  Text,
  TextField,
  VStack,
  useState
} from "scripting"
import { getCategoriesByType } from "../categories"
import { formatDateShort } from "../db"
import { LedgerHaptics } from "../haptics"
import { formatMoney, inferCategory, roundMoney } from "../parser"
import { AmountCandidateOption, CategoryId, OcrEngineTag, TransactionType } from "../types"
import { CategoryManagerSheet } from "./CategoryManagerSheet"

const CATEGORY_GRID_COLUMNS = Array.from({ length: 4 }, () => ({
  size: { type: "flexible" as const },
  spacing: 10
}))

export interface ConfirmDraft {
  id?: string
  type: TransactionType
  amount: number | null
  category: CategoryId
  merchant: string
  note: string
  createdAt: number
  source: "ocr" | "voice" | "text" | "widget" | "manual" | "shortcut"
  ocrEngine?: OcrEngineTag | null
  ocrElapsedMs?: number
  rawText?: string
  receiptPath?: string | null
  matchedByMemory?: boolean
  amountCandidates?: AmountCandidateOption[]
  merchantCandidates?: string[]
  statusHint?: string
}

interface ReceiptConfirmSheetProps {
  draft: ConfirmDraft
  onCancel: () => void
  onSave: (result: {
    id?: string
    type: TransactionType
    amount: number
    category: CategoryId
    merchant: string
    note: string
    createdAt: number
    source: ConfirmDraft["source"]
    ocrEngine?: OcrEngineTag | null
    receiptPath?: string | null
  }) => Promise<void>
  onDelete?: (id: string) => Promise<void>
  onCategoriesChanged?: () => void
}

const PREVIEW_DRAFT: ConfirmDraft = {
  type: "expense",
  amount: 28.5,
  category: "coffee",
  merchant: "瑞幸咖啡",
  note: "",
  createdAt: Date.now(),
  source: "ocr",
  ocrEngine: "native-objc-ffi",
  ocrElapsedMs: 142,
  amountCandidates: [
    { value: 28.5, label: "实付" },
    { value: 35, label: "原价" },
    { value: 6.5, label: "优惠" }
  ],
  merchantCandidates: ["瑞幸咖啡", "生椰拿铁大杯", "瑞幸咖啡(北京)有限公司"]
}

export function ReceiptConfirmSheet({
  draft = PREVIEW_DRAFT,
  onCancel = () => {},
  onSave = async () => {},
  onDelete,
  onCategoriesChanged
}: Partial<ReceiptConfirmSheetProps>) {
  const [type, setType] = useState<TransactionType>(draft.type)
  const [amountText, setAmountText] = useState<string>(
    draft.amount != null ? String(draft.amount) : ""
  )
  const [category, setCategory] = useState<CategoryId>(draft.category)
  const [merchant, setMerchant] = useState<string>(draft.merchant)
  const [note, setNote] = useState<string>(draft.note)
  const [saving, setSaving] = useState(false)
  const [showCategoryManager, setShowCategoryManager] = useState(false)
  const [catVersion, setCatVersion] = useState(0)

  const categories = getCategoriesByType(type)
  void catVersion
  const parsedAmount = parseFloat(amountText.replace(/,/g, ""))
  const canSave = Number.isFinite(parsedAmount) && parsedAmount > 0 && !saving

  const handleTypeChange = (next: TransactionType) => {
    LedgerHaptics.tap()
    setType(next)
    const list = getCategoriesByType(next)
    if (!list.some((c) => c.id === category) && list.length > 0) {
      setCategory(list[0].id)
    }
  }

  const handleSave = async () => {
    if (!canSave) return
    setSaving(true)
    try {
      await onSave({
        id: draft.id,
        type,
        amount: parsedAmount,
        category,
        merchant: merchant.trim(),
        note: note.trim(),
        createdAt: draft.createdAt,
        source: draft.source,
        ocrEngine: draft.ocrEngine ?? null,
        receiptPath: draft.receiptPath ?? null
      })
      LedgerHaptics.saved()
    } finally {
      setSaving(false)
    }
  }

  return (
    <NavigationStack>
      <Form
        navigationTitle={draft.id ? "账单详情" : "确认入账"}
        navigationBarTitleDisplayMode="inline"
        toolbar={{
          cancellationAction: (
            <Button title="取消" action={onCancel} />
          ),
          confirmationAction: (
            <Button
              title={saving ? "保存中" : "记入"}
              fontWeight="semibold"
              disabled={!canSave}
              action={handleSave}
            />
          )
        }}
        sheet={{
          isPresented: showCategoryManager,
          onChanged: setShowCategoryManager,
          content: (
            <CategoryManagerSheet
              initialType={type}
              onClose={() => setShowCategoryManager(false)}
              onChanged={(newlyCreatedId) => {
                setCatVersion((v) => v + 1)
                const latest = getCategoriesByType(type)
                if (newlyCreatedId && latest.some((c) => c.id === newlyCreatedId)) {
                  setCategory(newlyCreatedId)
                } else if (!latest.some((c) => c.id === category) && latest.length > 0) {
                  setCategory(latest[0].id)
                }
                onCategoriesChanged?.()
              }}
            />
          )
        }}
      >
        {/* Hero amount & type */}
        <Section>
          <VStack spacing={14} padding={{ vertical: 6 }}>
            <Picker
              title="类型"
              value={type}
              onChanged={(v: string) => handleTypeChange(v as TransactionType)}
              pickerStyle="segmented"
            >
              <Text tag="expense">支出</Text>
              <Text tag="income">收入</Text>
            </Picker>

            <HStack alignment="firstTextBaseline" spacing={6} padding={{ vertical: 4 }}>
              <Text font={26} fontWeight="medium" foregroundStyle="secondaryLabel">
                ¥
              </Text>
              <TextField
                title="0.00"
                value={amountText}
                onChanged={setAmountText}
                keyboardType="decimalPad"
                font={38}
                fontWeight="bold"
                fontDesign="rounded"
                monospacedDigit
              />
            </HStack>

            {/* Multi-amount candidate selector when image has multiple numbers */}
            {draft.amountCandidates && draft.amountCandidates.length > 1 ? (
              <VStack alignment="leading" spacing={6} padding={{ top: 2 }}>
                <Text font={11} foregroundStyle="secondaryLabel">
                  识别到多个金额 · 点选切换
                </Text>
                <ScrollView
                  axes="horizontal"
                  scrollIndicator="hidden"
                  defaultScrollAnchor="leading"
                  frame={{ maxWidth: "infinity", alignment: "leading" }}
                >
                  <HStack spacing={8}>
                    {draft.amountCandidates.map((opt) => {
                      const active =
                        Number.isFinite(parsedAmount) &&
                        Math.abs(roundMoney(parsedAmount) - opt.value) < 0.005
                      return (
                        <Button
                          key={`${opt.value}-${opt.label ?? ""}`}
                          buttonStyle="plain"
                          action={() => {
                            LedgerHaptics.tap()
                            setAmountText(String(opt.value))
                          }}
                        >
                          <HStack
                            spacing={5}
                            fixedSize={{ horizontal: true, vertical: false }}
                            padding={{ horizontal: 11, vertical: 6 }}
                            background={{
                              style: active ? "label" : "tertiarySystemFill",
                              shape: "capsule"
                            }}
                          >
                            <Text
                              font={13}
                              fontWeight={active ? "semibold" : "medium"}
                              monospacedDigit
                              foregroundStyle={active ? "systemBackground" : "label"}
                            >
                              ¥{formatMoney(opt.value)}
                            </Text>
                            {opt.label ? (
                              <Text
                                font={10}
                                fontWeight="medium"
                                foregroundStyle={
                                  active ? "systemBackground" : "secondaryLabel"
                                }
                                opacity={active ? 0.85 : 1}
                              >
                                {opt.label}
                              </Text>
                            ) : null}
                          </HStack>
                        </Button>
                      )
                    })}
                  </HStack>
                </ScrollView>
              </VStack>
            ) : null}

            {draft.statusHint ? (
              <HStack
                spacing={6}
                padding={{ horizontal: 10, vertical: 6 }}
                frame={{ maxWidth: "infinity", alignment: "leading" }}
                background={{
                  style: "rgba(255,149,0,0.12)",
                  shape: { type: "rect", cornerRadius: 10, style: "continuous" }
                }}
              >
                <Image
                  systemName="info.circle.fill"
                  font={12}
                  foregroundStyle="systemOrange"
                />
                <Text font={11} foregroundStyle="systemOrange">
                  {draft.statusHint}
                </Text>
              </HStack>
            ) : null}

            {/* Recognition provenance badges */}
            {draft.ocrEngine || draft.matchedByMemory ? (
              <HStack spacing={6}>
                {draft.ocrEngine ? (
                  <HStack
                    spacing={4}
                    padding={{ horizontal: 8, vertical: 4 }}
                    background={{
                      style:
                        draft.ocrEngine === "native-objc-ffi"
                          ? "rgba(48,209,88,0.12)"
                          : "tertiarySystemFill",
                      shape: "capsule"
                    }}
                  >
                    <Image
                      systemName={
                        draft.ocrEngine === "native-objc-ffi"
                          ? "cpu"
                          : "viewfinder"
                      }
                      font={10}
                      foregroundStyle={
                        draft.ocrEngine === "native-objc-ffi"
                          ? "systemGreen"
                          : "secondaryLabel"
                      }
                    />
                    <Text
                      font={10}
                      fontWeight="medium"
                      foregroundStyle={
                        draft.ocrEngine === "native-objc-ffi"
                          ? "systemGreen"
                          : "secondaryLabel"
                      }
                    >
                      {draft.ocrEngine === "native-objc-ffi"
                        ? `Native ObjC/FFI Vision${draft.ocrElapsedMs ? ` · ${draft.ocrElapsedMs}ms` : ""}`
                        : `Vision OCR${draft.ocrElapsedMs ? ` · ${draft.ocrElapsedMs}ms` : ""}`}
                    </Text>
                  </HStack>
                ) : null}

                {draft.matchedByMemory ? (
                  <Text
                    font={10}
                    fontWeight="medium"
                    padding={{ horizontal: 8, vertical: 4 }}
                    foregroundStyle="systemBlue"
                    background={{ style: "rgba(10,132,255,0.12)", shape: "capsule" }}
                  >
                    记忆自动归类
                  </Text>
                ) : null}
                <Spacer />
              </HStack>
            ) : null}
          </VStack>
        </Section>

        {/* Category 4-column visual grid + Category Manager entry */}
        <Section
          header={
            <HStack textCase={null}>
              <Text>分类</Text>
              <Spacer />
              <Button
                buttonStyle="plain"
                action={() => {
                  LedgerHaptics.tap()
                  setShowCategoryManager(true)
                }}
              >
                <HStack spacing={4} alignment="center">
                  <Image
                    systemName="slider.horizontal.3"
                    font={11}
                    foregroundStyle="systemBlue"
                  />
                  <Text font={12} fontWeight="medium" foregroundStyle="systemBlue">
                    管理
                  </Text>
                </HStack>
              </Button>
            </HStack>
          }
        >
          <LazyVGrid
            columns={CATEGORY_GRID_COLUMNS}
            spacing={14}
            padding={{ vertical: 8 }}
          >
            {categories.map((cat) => {
              const selected = category === cat.id
              return (
                <Button
                  key={cat.id}
                  buttonStyle="plain"
                  action={() => {
                    LedgerHaptics.tap()
                    setCategory(cat.id)
                  }}
                >
                  <VStack
                    spacing={6}
                    alignment="center"
                    frame={{ maxWidth: "infinity" }}
                  >
                    <Image
                      systemName={cat.icon}
                      font={18}
                      foregroundStyle={selected ? "#FFFFFF" : cat.color}
                      frame={{ width: 44, height: 44 }}
                      background={{
                        style: selected ? cat.color : "tertiarySystemFill",
                        shape: "circle"
                      }}
                      shadow={
                        selected
                          ? { color: "rgba(0,0,0,0.16)", radius: 6, y: 2 }
                          : undefined
                      }
                      scaleEffect={selected ? 1.06 : 1}
                      animation={{
                        animation: Animation.spring({ response: 0.28, dampingFraction: 0.72 }),
                        value: selected
                      }}
                    />
                    <Text
                      font={12}
                      fontWeight={selected ? "semibold" : "regular"}
                      foregroundStyle={selected ? "label" : "secondaryLabel"}
                      lineLimit={1}
                    >
                      {cat.name}
                    </Text>
                  </VStack>
                </Button>
              )
            })}
          </LazyVGrid>
        </Section>

        {/* Merchant & Note */}
        <Section header={<Text>明细</Text>}>
          <VStack alignment="leading" spacing={8} padding={{ vertical: 2 }}>
            <HStack>
              <Text font={14} foregroundStyle="secondaryLabel" frame={{ width: 52, alignment: "leading" }}>
                商户
              </Text>
              <TextField
                title="商户或交易对象"
                value={merchant}
                onChanged={setMerchant}
                font={14}
              />
            </HStack>
            {draft.merchantCandidates && draft.merchantCandidates.length > 1 ? (
              <HStack spacing={6} alignment="center">
                <Text font={11} foregroundStyle="tertiaryLabel" frame={{ width: 52, alignment: "leading" }}>
                  候选
                </Text>
                <ScrollView
                  axes="horizontal"
                  scrollIndicator="hidden"
                  defaultScrollAnchor="leading"
                  frame={{ maxWidth: "infinity", alignment: "leading" }}
                >
                  <HStack spacing={6}>
                    {draft.merchantCandidates.map((cand) => {
                      const active = merchant.trim() === cand
                      return (
                        <Button
                          key={cand}
                          buttonStyle="plain"
                          action={() => {
                            LedgerHaptics.tap()
                            setMerchant(cand)
                            const inferred = inferCategory(cand, draft.rawText ?? "", type)
                            if (inferred.category && inferred.category !== "other") {
                              setCategory(inferred.category)
                            }
                          }}
                        >
                          <Text
                            font={11}
                            fontWeight={active ? "semibold" : "regular"}
                            foregroundStyle={active ? "systemBackground" : "secondaryLabel"}
                            fixedSize={{ horizontal: true, vertical: false }}
                            padding={{ horizontal: 9, vertical: 4 }}
                            background={{
                              style: active ? "label" : "tertiarySystemFill",
                              shape: "capsule"
                            }}
                          >
                            {cand}
                          </Text>
                        </Button>
                      )
                    })}
                  </HStack>
                </ScrollView>
              </HStack>
            ) : null}
          </VStack>
          <HStack>
            <Text font={14} foregroundStyle="secondaryLabel" frame={{ width: 52, alignment: "leading" }}>
              备注
            </Text>
            <TextField
              title="可选备注（如 AA / 报销）"
              value={note}
              onChanged={setNote}
              font={14}
            />
          </HStack>
          <HStack>
            <Text font={14} foregroundStyle="secondaryLabel" frame={{ width: 52, alignment: "leading" }}>
              时间
            </Text>
            <Text font={14} foregroundStyle="secondaryLabel" monospacedDigit>
              {formatDateShort(draft.createdAt)}
            </Text>
            <Spacer />
          </HStack>
        </Section>

        {/* Receipt preview / OCR raw text */}
        {draft.receiptPath || draft.rawText ? (
          <Section header={<Text>识别原文与凭证</Text>}>
            {draft.receiptPath && FileManager.existsSync(draft.receiptPath) ? (
              <Image
                filePath={draft.receiptPath}
                resizable
                scaleToFit
                frame={{ maxHeight: 220 }}
                clipShape={{ type: "rect", cornerRadius: 12 }}
              />
            ) : null}
            {draft.rawText ? (
              <DisclosureGroup title="查看 OCR 原文">
                <Text
                  font={12}
                  monospaced
                  foregroundStyle="secondaryLabel"
                  textSelection
                >
                  {draft.rawText}
                </Text>
              </DisclosureGroup>
            ) : null}
          </Section>
        ) : null}

        {/* Delete action when editing */}
        {draft.id && onDelete ? (
          <Section>
            <Button
              title="删除这笔账单"
              role="destructive"
              action={async () => {
                await onDelete(draft.id!)
              }}
            />
          </Section>
        ) : null}
      </Form>
    </NavigationStack>
  )
}

export default ReceiptConfirmSheet
