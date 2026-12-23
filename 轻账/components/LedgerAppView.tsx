import {
  Button,
  Device,
  Group,
  HStack,
  Image,
  Label,
  List,
  Navigation,
  NavigationStack,
  Picker,
  Rectangle,
  ScrollView,
  Section,
  Spacer,
  Text,
  VStack,
  ZStack,
  useEffect,
  useMemo,
  useRef,
  useState
} from "scripting"
import { DEFAULT_QUICK_PRESETS, getCategory } from "../categories"
import {
  addTransaction,
  CategorySpendItem,
  DailySpendPoint,
  deleteTransaction,
  ensureDbAccess,
  formatDayHeader,
  getCategoryBreakdown,
  getDailyExpenseSeries,
  getMerchantMemoryMap,
  getMonthKey,
  getMonthSummary,
  getMonthTransactions,
  getTransactionById,
  saveReceiptImage,
  setMonthlyBudget,
  updateTransaction
} from "../db"
import { LedgerHaptics } from "../haptics"
import { recognizeUIImage } from "../native_ocr"
import { formatMoney, MerchantMemoryMap, parseNaturalText, parseOcrBill, roundMoney } from "../parser"
import { BudgetSummary, ParsedBill, QuickPreset, TransactionRecord } from "../types"
import { BudgetPulseCard } from "./BudgetPulseCard"
import { InsightsView } from "./InsightsView"
import { OmniInputBar } from "./OmniInputBar"
import { ConfirmDraft, ReceiptConfirmSheet } from "./ReceiptConfirmSheet"

type ActiveTab = "ledger" | "insights"

interface LedgerAppViewProps {
  initialAction?: string | null
  initialTxId?: string | null
  isHomeScreen?: boolean
}

function shiftMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return getMonthKey(d.getTime())
}

function groupByDay(txs: TransactionRecord[]): Array<{
  dayKey: string
  title: string
  dayExpense: number
  items: TransactionRecord[]
}> {
  const map = new Map<
    string,
    { dayKey: string; title: string; dayExpense: number; items: TransactionRecord[] }
  >()
  for (const tx of txs) {
    const d = new Date(tx.createdAt)
    const key = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
    let group = map.get(key)
    if (!group) {
      group = {
        dayKey: key,
        title: formatDayHeader(tx.createdAt),
        dayExpense: 0,
        items: []
      }
      map.set(key, group)
    }
    group.items.push(tx)
    if (tx.type === "expense") group.dayExpense += tx.amount
  }
  return Array.from(map.values())
}

const EMPTY_SUMMARY: BudgetSummary = {
  monthKey: getMonthKey(),
  budget: 3000,
  totalExpense: 0,
  totalIncome: 0,
  remaining: 3000,
  ratio: 0,
  daysElapsed: new Date().getDate(),
  daysInMonth: 30,
  expectedRatio: new Date().getDate() / 30,
  dailySafeAllowance: 100
}

export function LedgerAppView({
  initialAction,
  initialTxId,
  isHomeScreen = false
}: LedgerAppViewProps) {
  const dismiss = Navigation.useDismiss()
  const [activeTab, setActiveTab] = useState<ActiveTab>("ledger")
  const [monthKey, setMonthKey] = useState<string>(() => getMonthKey())
  const [summary, setSummary] = useState<BudgetSummary>(EMPTY_SUMMARY)
  const [transactions, setTransactions] = useState<TransactionRecord[]>([])
  const [dailySeries, setDailySeries] = useState<DailySpendPoint[]>([])
  const [categoryBreakdown, setCategoryBreakdown] = useState<CategorySpendItem[]>([])
  const [memoryRules, setMemoryRules] = useState<MerchantMemoryMap>({})

  const [inputText, setInputText] = useState("")
  const [isListening, setIsListening] = useState(false)
  const [soundLevel, setSoundLevel] = useState(0.35)
  const [isProcessingOcr, setIsProcessingOcr] = useState(false)

  const [confirmDraft, setConfirmDraft] = useState<ConfirmDraft | null>(null)
  const [categoryRevision, setCategoryRevision] = useState(0)
  const [toastMsg, setToastMsg] = useState("")
  const [showToast, setShowToast] = useState(false)

  const latestVoiceTextRef = useRef("")
  const didHandleInitialAction = useRef(false)

  const flashToast = (msg: string) => {
    setToastMsg(msg)
    setShowToast(true)
  }

  const reloadData = async (targetMonth = monthKey) => {
    try {
      const ok = await ensureDbAccess()
      if (!ok) {
        flashToast("请在脚本权限中允许 SQLite 以读写账本")
        return
      }
      const [sum, txs, daily, breakdown, mem] = await Promise.all([
        getMonthSummary(targetMonth),
        getMonthTransactions(targetMonth),
        getDailyExpenseSeries(targetMonth),
        getCategoryBreakdown(targetMonth),
        getMerchantMemoryMap()
      ])
      setSummary(sum)
      setTransactions(txs)
      setDailySeries(daily)
      setCategoryBreakdown(breakdown)
      setMemoryRules(mem)
    } catch (err: any) {
      console.error("Reload ledger failed:", err)
    }
  }

  useEffect(() => {
    void reloadData(monthKey)
  }, [monthKey])

  // Handle deep-link / ControlWidget / Spotlight initial actions once mounted
  useEffect(() => {
    if (didHandleInitialAction.current) return
    didHandleInitialAction.current = true

    const runInitial = async () => {
      if (initialTxId) {
        const tx = await getTransactionById(initialTxId)
        if (tx) {
          setConfirmDraft({
            id: tx.id,
            type: tx.type,
            amount: tx.amount,
            category: tx.category,
            merchant: tx.merchant,
            note: tx.note,
            createdAt: tx.createdAt,
            source: tx.source,
            ocrEngine: tx.ocrEngine,
            receiptPath: tx.receiptPath
          })
          return
        }
      }
      if (initialAction === "voice") {
        void handleToggleVoice()
      } else if (initialAction === "photo") {
        void handlePickPhotoOcr()
      } else if (initialAction === "scan") {
        void handleScanReceipt()
      } else if (initialAction === "manual") {
        openBlankDraft()
      }
    }

    if (initialAction || initialTxId) {
      setTimeout(() => void runInitial(), 260)
    }
  }, [initialAction, initialTxId])

  const dayGroups = useMemo(() => groupByDay(transactions), [transactions])

  const openBlankDraft = () => {
    LedgerHaptics.tap()
    setConfirmDraft({
      type: "expense",
      amount: null,
      category: "food",
      merchant: "",
      note: "",
      createdAt: Date.now(),
      source: "manual"
    })
  }

  const handleQuickPreset = async (preset: QuickPreset) => {
    await addTransaction({
      type: "expense",
      amount: preset.amount,
      category: preset.category,
      merchant: preset.merchant,
      source: "manual"
    })
    LedgerHaptics.saved()
    flashToast(`已记入 · ${preset.merchant} ¥${preset.amount}`)
    await reloadData()
  }

  const handleSubmitNatural = async (parsed: ParsedBill) => {
    if (parsed.amount == null) return
    await addTransaction({
      type: parsed.type,
      amount: parsed.amount,
      category: parsed.category,
      merchant: parsed.merchant,
      note: parsed.note,
      source: isListening ? "voice" : "text",
      createdAt: parsed.createdAt
    })
    LedgerHaptics.saved()
    setInputText("")
    flashToast(
      `已记入 · ${parsed.merchant} ${parsed.type === "income" ? "+" : "-"}¥${formatMoney(parsed.amount)}`
    )
    await reloadData()
  }

  const handleToggleVoice = async () => {
    if (isListening) {
      setIsListening(false)
      try {
        await SpeechRecognition.stop()
      } catch {
        // ignore
      }
      const spoken = latestVoiceTextRef.current.trim()
      if (spoken) {
        const parsed = parseNaturalText(spoken, memoryRules)
        if (parsed.amount != null) {
          setConfirmDraft({
            type: parsed.type,
            amount: parsed.amount,
            category: parsed.category,
            merchant: parsed.merchant,
            note: parsed.note,
            createdAt: parsed.createdAt,
            source: "voice",
            rawText: spoken,
            matchedByMemory: parsed.matchedByMemory
          })
          setInputText("")
        }
      }
      return
    }

    latestVoiceTextRef.current = ""
    setInputText("")
    LedgerHaptics.voiceStart()

    try {
      const started = await SpeechRecognition.start({
        locale: "zh-CN",
        partialResults: true,
        addsPunctuation: false,
        preferredInput: "builtInMic",
        onResult: (result) => {
          const transcript = result.text.trim()
          if (transcript) {
            latestVoiceTextRef.current = transcript
            setInputText(transcript)
          }
          if (result.isFinal && transcript) {
            setIsListening(false)
            const parsed = parseNaturalText(transcript, memoryRules)
            if (parsed.amount != null) {
              setConfirmDraft({
                type: parsed.type,
                amount: parsed.amount,
                category: parsed.category,
                merchant: parsed.merchant,
                note: parsed.note,
                createdAt: parsed.createdAt,
                source: "voice",
                rawText: transcript,
                matchedByMemory: parsed.matchedByMemory
              })
              setInputText("")
            }
          }
        },
        onSoundLevelChanged: (lvl) => {
          const normalized = Math.max(0.18, Math.min(1, (lvl + 50) / 50))
          setSoundLevel(normalized)
        }
      })

      if (started) {
        setIsListening(true)
      } else {
        flashToast(
          SpeechRecognition.lastError?.message ?? "无法开启语音识别，请检查麦克风权限"
        )
      }
    } catch (err: any) {
      flashToast(`语音启动失败: ${err?.message ?? err}`)
    }
  }

  const processImageForOcr = async (image: UIImage) => {
    setIsProcessingOcr(true)
    try {
      const [ocr, receiptPath] = await Promise.all([
        recognizeUIImage(image, {
          level: "accurate",
          automaticallyDetectsLanguage: true,
          requestPermission: true
        }),
        saveReceiptImage(image)
      ])
      const parsed = parseOcrBill(ocr, memoryRules)
      LedgerHaptics.tap()
      setConfirmDraft({
        type: parsed.type,
        amount: parsed.amount,
        category: parsed.category,
        merchant: parsed.merchant,
        note: parsed.note,
        createdAt: parsed.createdAt,
        source: "ocr",
        ocrEngine: parsed.ocrEngine ?? ocr.engine,
        ocrElapsedMs: parsed.ocrElapsedMs ?? ocr.elapsedMs,
        rawText: parsed.rawText,
        receiptPath,
        matchedByMemory: parsed.matchedByMemory,
        amountCandidates: parsed.amountCandidates,
        merchantCandidates: parsed.merchantCandidates,
        statusHint:
          parsed.amount == null
            ? "未自动锁定金额，请手动输入或展开下方原文核对"
            : undefined
      })
    } catch (err: any) {
      flashToast(`识别失败: ${err?.message ?? err}`)
    } finally {
      setIsProcessingOcr(false)
    }
  }

  const handlePickPhotoOcr = async () => {
    LedgerHaptics.tap()
    try {
      const picked = await Photos.pickPhotos(1)
      if (!picked || picked.length === 0) return
      await processImageForOcr(picked[0])
    } catch (err: any) {
      flashToast(`选图失败: ${err?.message ?? err}`)
    }
  }

  const handleScanReceipt = async () => {
    LedgerHaptics.tap()
    if (Device.isMac) {
      // On macOS, open photo picker for receipt OCR
      await handlePickPhotoOcr()
      return
    }
    try {
      // Capture receipt photo and run our native ObjC Runtime + FFI Vision OCR pipeline
      const photo = await Photos.takePhoto()
      if (photo) {
        await processImageForOcr(photo)
        return
      }
    } catch {
      // Fallback to Vision document scanner if camera capture is cancelled/unavailable
      try {
        const docs = await Vision.scanDocument({
          recognitionLevel: "accurate",
          recognitionLanguages: ["zh-Hans", "en-US"]
        })
        const joined = docs.join("\n").trim()
        if (joined) {
          const parsed = parseOcrBill(
            {
              engine: "builtin-vision",
              revision: null,
              elapsedMs: 0,
              fullText: joined,
              lines: joined.split("\n").map((t, idx, arr) => ({
                text: t.trim(),
                confidence: 0.9,
                boundingBox: {
                  x: 0.05,
                  y: Math.max(0.05, 0.9 - (idx / Math.max(1, arr.length)) * 0.8),
                  width: 0.9,
                  height: 0.04
                }
              }))
            },
            memoryRules
          )
          setConfirmDraft({
            type: parsed.type,
            amount: parsed.amount,
            category: parsed.category,
            merchant: parsed.merchant,
            note: parsed.note,
            createdAt: parsed.createdAt,
            source: "ocr",
            ocrEngine: "builtin-vision",
            rawText: joined,
            matchedByMemory: parsed.matchedByMemory,
            amountCandidates: parsed.amountCandidates,
            merchantCandidates: parsed.merchantCandidates,
            statusHint:
              parsed.amount == null
                ? "未自动锁定金额，请手动输入或展开下方原文核对"
                : undefined
          })
        }
      } catch {
        // User cancelled
      }
    }
  }

  const handleEditBudget = async () => {
    LedgerHaptics.tap()
    const input = await Dialog.prompt({
      title: "月度预算",
      message: "设置每月目标预算金额（元）",
      defaultValue: String(summary.budget),
      placeholder: "例如 3000"
    })
    if (input == null) return
    const val = parseFloat(input.replace(/,/g, ""))
    if (Number.isFinite(val) && val >= 100) {
      await setMonthlyBudget(val)
      LedgerHaptics.saved()
      flashToast(`本月预算已设为 ¥${formatMoney(val)}`)
      await reloadData()
    }
  }

  const handleSaveDraft = async (result: {
    id?: string
    type: "expense" | "income"
    amount: number
    category: any
    merchant: string
    note: string
    createdAt: number
    source: TransactionRecord["source"]
    ocrEngine?: TransactionRecord["ocrEngine"]
    receiptPath?: string | null
  }) => {
    if (result.id) {
      await updateTransaction({
        id: result.id,
        type: result.type,
        amount: result.amount,
        category: result.category,
        merchant: result.merchant,
        note: result.note,
        source: result.source,
        ocrEngine: result.ocrEngine ?? null,
        receiptPath: result.receiptPath ?? null,
        createdAt: result.createdAt
      })
      flashToast("账单已更新")
    } else {
      await addTransaction(result)
      flashToast(
        `已记入 · ${result.merchant || getCategory(result.category).name} ¥${formatMoney(result.amount)}`
      )
    }
    setConfirmDraft(null)
    await reloadData()
  }

  const openEditDraft = (tx: TransactionRecord) => {
    LedgerHaptics.tap()
    setConfirmDraft({
      id: tx.id,
      type: tx.type,
      amount: tx.amount,
      category: tx.category,
      merchant: tx.merchant,
      note: tx.note,
      createdAt: tx.createdAt,
      source: tx.source,
      ocrEngine: tx.ocrEngine,
      receiptPath: tx.receiptPath
    })
  }

  const handleDuplicateTx = async (tx: TransactionRecord) => {
    await addTransaction({
      type: tx.type,
      amount: tx.amount,
      category: tx.category,
      merchant: tx.merchant,
      note: tx.note,
      source: "manual",
      createdAt: Date.now()
    })
    LedgerHaptics.saved()
    flashToast(
      `已再记一笔 · ${tx.merchant} ${tx.type === "income" ? "+" : "-"}¥${formatMoney(tx.amount)}`
    )
    await reloadData()
  }

  const handleSplitTx = async (tx: TransactionRecord) => {
    LedgerHaptics.tap()
    const idx = await Dialog.actionSheet({
      title: `AA 均摊 · ${tx.merchant}`,
      message: `当前金额 ¥${formatMoney(tx.amount)}，选择均摊人数：`,
      actions: [
        { label: `2 人均摊（¥${formatMoney(roundMoney(tx.amount / 2))}）` },
        { label: `3 人均摊（¥${formatMoney(roundMoney(tx.amount / 3))}）` },
        { label: `4 人均摊（¥${formatMoney(roundMoney(tx.amount / 4))}）` },
        { label: "自定义人数…" }
      ]
    })
    if (idx == null) return

    let people = 2
    if (idx === 0) people = 2
    else if (idx === 1) people = 3
    else if (idx === 2) people = 4
    else {
      const raw = await Dialog.prompt({
        title: "自定义均摊人数",
        message: `将 ¥${formatMoney(tx.amount)} 平均分摊给几人？`,
        defaultValue: "5",
        placeholder: "请输入大于 1 的整数"
      })
      if (raw == null) return
      const n = parseInt(raw.trim(), 10)
      if (!Number.isFinite(n) || n < 2 || n > 99) {
        flashToast("请输入 2～99 之间的整数人数")
        return
      }
      people = n
    }

    const perPerson = roundMoney(tx.amount / people)
    if (perPerson <= 0) {
      flashToast("均摊后金额过小，未修改")
      return
    }

    const splitTag = `AA/${people}人 (原¥${formatMoney(tx.amount)})`
    const nextNote = tx.note
      ? `${tx.note.replace(/AA\/\d+人(?:\s*\(原¥[\d.]+\))?/g, "").trim()} ${splitTag}`.trim()
      : splitTag

    await updateTransaction({
      ...tx,
      amount: perPerson,
      note: nextNote
    })
    LedgerHaptics.saved()
    flashToast(`已按 ${people} 人均摊 · ¥${formatMoney(perPerson)}`)
    await reloadData()
  }

  const handleDeleteTx = async (id: string) => {
    LedgerHaptics.tap()
    await deleteTransaction(id)
    setConfirmDraft(null)
    flashToast("已删除账单")
    await reloadData()
  }

  return (
    <NavigationStack
      background="systemGroupedBackground"
      presentationBackground="systemGroupedBackground"
      navigationContainerBackground="systemGroupedBackground"
    >
      <ZStack
        alignment="bottom"
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        background={
          <Rectangle
            fill="systemGroupedBackground"
            ignoresSafeArea
            accessibilityHidden
          />
        }
        navigationTitle="轻账"
        navigationBarTitleDisplayMode="inline"
        toolbar={{
          principal: (
            <Picker
              title="视图"
              value={activeTab}
              onChanged={(v: string) => {
                LedgerHaptics.tap()
                setActiveTab(v as ActiveTab)
              }}
              pickerStyle="segmented"
              frame={{ width: 156 }}
            >
              <Text tag="ledger">流水</Text>
              <Text tag="insights">洞察</Text>
            </Picker>
          ),
          topBarLeading: !isHomeScreen ? (
            <Button title="关闭" action={() => dismiss()} />
          ) : undefined,
          topBarTrailing: (
            <Button action={openBlankDraft} buttonStyle="plain">
              <Image systemName="plus" font={16} fontWeight="semibold" foregroundStyle="label" />
            </Button>
          )
        }}
        sheet={{
          isPresented: confirmDraft !== null,
          onChanged: (v) => {
            if (!v) setConfirmDraft(null)
          },
          content: confirmDraft ? (
            <ReceiptConfirmSheet
              draft={confirmDraft}
              onCancel={() => setConfirmDraft(null)}
              onSave={handleSaveDraft}
              onDelete={confirmDraft.id ? handleDeleteTx : undefined}
              onCategoriesChanged={() => {
                setCategoryRevision((v) => v + 1)
                void reloadData()
              }}
            />
          ) : (
            <VStack />
          )
        }}
        toast={{
          isPresented: showToast,
          onChanged: setShowToast,
          message: toastMsg,
          duration: 1.8,
          position: "top"
        }}
      >
        {activeTab === "ledger" ? (
          <List
            listStyle="insetGroup"
            listSectionSpacing={14}
            scrollContentBackground="hidden"
            scrollDismissesKeyboard="interactively"
            contentMargins={{ edges: "bottom", insets: 108, placement: "scrollContent" }}
            refreshable={async () => {
              await reloadData()
            }}
          >
            {/* Hero Budget Pulse Card */}
            <Section>
              <VStack
                key={`budget-${summary.monthKey}-${summary.totalExpense}-${summary.totalIncome}-${summary.budget}`}
                listRowInsets={{ top: 0, leading: 0, bottom: 0, trailing: 0 }}
                listRowBackground={<Rectangle fill="clear" />}
                listRowSeparator="hidden"
              >
                <BudgetPulseCard
                  summary={summary}
                  onEditBudget={handleEditBudget}
                  onSwitchMonth={(delta) => {
                    LedgerHaptics.tap()
                    setMonthKey((prev) => shiftMonthKey(prev, delta))
                  }}
                />
              </VStack>
            </Section>

            {/* One-tap minimalist quick presets */}
            <Section>
              <ScrollView
                axes="horizontal"
                scrollIndicator="hidden"
                defaultScrollAnchor="leading"
                frame={{ maxWidth: "infinity", alignment: "leading" }}
                listRowInsets={{ top: 0, leading: 0, bottom: 0, trailing: 0 }}
                listRowBackground={<Rectangle fill="clear" />}
                listRowSeparator="hidden"
              >
                <HStack spacing={8} padding={{ vertical: 2 }}>
                  {DEFAULT_QUICK_PRESETS.map((preset) => (
                    <Button
                      key={preset.id}
                      buttonStyle="plain"
                      action={() => handleQuickPreset(preset)}
                    >
                      <HStack
                        spacing={6}
                        fixedSize={{ horizontal: true, vertical: false }}
                        padding={{ horizontal: 12, vertical: 7 }}
                        background={{
                          style: "secondarySystemGroupedBackground",
                          shape: "capsule"
                        }}
                      >
                        <Image
                          systemName={preset.icon}
                          font={12}
                          foregroundStyle={getCategory(preset.category).color}
                        />
                        <Text font={12} fontWeight="medium" foregroundStyle="label">
                          {preset.label}
                        </Text>
                        <Text font={12} monospacedDigit foregroundStyle="secondaryLabel">
                          ¥{preset.amount}
                        </Text>
                      </HStack>
                    </Button>
                  ))}

                  <Button buttonStyle="plain" action={handlePickPhotoOcr}>
                    <HStack
                      spacing={5}
                      fixedSize={{ horizontal: true, vertical: false }}
                      padding={{ horizontal: 12, vertical: 7 }}
                      background={{
                        style: "secondarySystemGroupedBackground",
                        shape: "capsule"
                      }}
                    >
                      <Image systemName="viewfinder" font={12} foregroundStyle="label" />
                      <Text font={12} fontWeight="medium" foregroundStyle="label">
                        截图 OCR
                      </Text>
                    </HStack>
                  </Button>
                </HStack>
              </ScrollView>
            </Section>

            {/* Daily Grouped Transaction Stream */}
            {dayGroups.length === 0 ? (
              <Section>
                <VStack
                  alignment="center"
                  spacing={10}
                  padding={{ vertical: 36, horizontal: 16 }}
                  frame={{ maxWidth: "infinity" }}
                  listRowSeparator="hidden"
                >
                  <Image
                    systemName="sparkles"
                    font={26}
                    foregroundStyle="tertiaryLabel"
                  />
                  <Text font={15} fontWeight="semibold" foregroundStyle="label">
                    这个月还没有账单
                  </Text>
                  <Text
                    font={12}
                    foregroundStyle="secondaryLabel"
                    multilineTextAlignment="center"
                  >
                    在下方输入“星巴克 36”、按麦克风说一句，或选一张支付截图直接原生 OCR 入账
                  </Text>
                </VStack>
              </Section>
            ) : (
              dayGroups.map((group) => (
                <Section
                  key={group.dayKey}
                  header={
                    <HStack textCase={null}>
                      <Text font={12} fontWeight="semibold" foregroundStyle="secondaryLabel">
                        {group.title}
                      </Text>
                      <Spacer />
                      {group.dayExpense > 0 ? (
                        <Text font={12} monospacedDigit foregroundStyle="tertiaryLabel">
                          支出 ¥{formatMoney(group.dayExpense)}
                        </Text>
                      ) : null}
                    </HStack>
                  }
                >
                  {group.items.map((tx) => {
                    const cat = getCategory(tx.category)
                    const timeStr = new Date(tx.createdAt).toLocaleTimeString("zh-CN", {
                      hour: "2-digit",
                      minute: "2-digit",
                      hour12: false
                    })
                    return (
                      <Button
                        key={`${tx.id}-${categoryRevision}`}
                        buttonStyle="plain"
                        action={() => openEditDraft(tx)}
                        listRowInsets={{ top: 10, leading: 14, bottom: 10, trailing: 14 }}
                        leadingSwipeActions={{
                          allowsFullSwipe: false,
                          actions: [
                            <Button
                              tint="systemGreen"
                              action={() => void handleDuplicateTx(tx)}
                            >
                              <Label title="再记一笔" systemImage="plus.square.on.square" />
                            </Button>,
                            <Button
                              tint="systemBlue"
                              action={() => void handleSplitTx(tx)}
                            >
                              <Label title="AA 均摊" systemImage="person.2.fill" />
                            </Button>
                          ]
                        }}
                        trailingSwipeActions={{
                          allowsFullSwipe: true,
                          actions: [
                            <Button
                              role="destructive"
                              action={() => void handleDeleteTx(tx.id)}
                            >
                              <Label title="删除" systemImage="trash" />
                            </Button>,
                            <Button
                              tint="systemOrange"
                              action={() => openEditDraft(tx)}
                            >
                              <Label title="编辑" systemImage="pencil" />
                            </Button>
                          ]
                        }}
                        contextMenu={{
                          menuItems: (
                            <Group>
                              <Button
                                title="编辑"
                                systemImage="pencil"
                                action={() => openEditDraft(tx)}
                              />
                              <Button
                                title="再记一笔"
                                systemImage="plus.square.on.square"
                                action={() => void handleDuplicateTx(tx)}
                              />
                              <Button
                                title="AA 均摊"
                                systemImage="person.2.fill"
                                action={() => void handleSplitTx(tx)}
                              />
                              <Button
                                title="删除"
                                systemImage="trash"
                                role="destructive"
                                action={() => void handleDeleteTx(tx.id)}
                              />
                            </Group>
                          )
                        }}
                      >
                        <HStack spacing={12} alignment="center">
                          <Image
                            systemName={cat.icon}
                            font={15}
                            foregroundStyle={cat.color}
                            frame={{ width: 36, height: 36 }}
                            background={{
                              style: "tertiarySystemFill",
                              shape: "circle"
                            }}
                          />

                          <VStack alignment="leading" spacing={3}>
                            <Text
                              font={15}
                              fontWeight="medium"
                              foregroundStyle="label"
                              lineLimit={1}
                            >
                              {tx.merchant}
                            </Text>
                            <HStack spacing={6} alignment="center">
                              <Text font={11} foregroundStyle="secondaryLabel">
                                {cat.name} · {timeStr}
                              </Text>
                              {tx.ocrEngine === "native-objc-ffi" ? (
                                <Text
                                  font={9}
                                  fontWeight="semibold"
                                  padding={{ horizontal: 5, vertical: 1 }}
                                  foregroundStyle="systemGreen"
                                  background={{
                                    style: "rgba(48,209,88,0.12)",
                                    shape: "capsule"
                                  }}
                                >
                                  ObjC·OCR
                                </Text>
                              ) : tx.source === "voice" ? (
                                <Text
                                  font={9}
                                  fontWeight="medium"
                                  padding={{ horizontal: 5, vertical: 1 }}
                                  foregroundStyle="secondaryLabel"
                                  background={{
                                    style: "tertiarySystemFill",
                                    shape: "capsule"
                                  }}
                                >
                                  语音
                                </Text>
                              ) : null}
                              {tx.note ? (
                                <Text
                                  font={11}
                                  foregroundStyle="tertiaryLabel"
                                  lineLimit={1}
                                >
                                  {tx.note}
                                </Text>
                              ) : null}
                            </HStack>
                          </VStack>

                          <Spacer />

                          <Text
                            font={16}
                            fontWeight="semibold"
                            fontDesign="rounded"
                            monospacedDigit
                            foregroundStyle={
                              tx.type === "income" ? "systemGreen" : "label"
                            }
                          >
                            {tx.type === "income" ? "+" : "-"}¥{formatMoney(tx.amount)}
                          </Text>
                        </HStack>
                      </Button>
                    )
                  })}
                </Section>
              ))
            )}
          </List>
        ) : (
          <ScrollView
            scrollDismissesKeyboard="interactively"
            refreshable={async () => {
              await reloadData()
            }}
          >
            <InsightsView
              summary={summary}
              dailySeries={dailySeries}
              categoryBreakdown={categoryBreakdown}
              onEditBudget={handleEditBudget}
            />
          </ScrollView>
        )}

        {/* Floating Liquid Glass Omni-Input Capsule */}
        <OmniInputBar
          text={inputText}
          onTextChange={setInputText}
          onSubmitParsed={handleSubmitNatural}
          onPickPhotoOcr={handlePickPhotoOcr}
          onScanReceipt={handleScanReceipt}
          onToggleVoice={handleToggleVoice}
          isListening={isListening}
          soundLevel={soundLevel}
          isProcessingOcr={isProcessingOcr}
          memoryRules={memoryRules}
        />
      </ZStack>
    </NavigationStack>
  )
}
