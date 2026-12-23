import {
  Button,
  HStack,
  Image,
  Intent,
  Navigation,
  NavigationStack,
  ProgressView,
  Script,
  Spacer,
  Text,
  VStack,
  useEffect,
  useState
} from "scripting"
import {
  ConfirmBillSnippetIntent,
  PENDING_BILL_KEY,
  PendingSnippetBill,
  SavedBillSnippetIntent
} from "./app_intents"
import { getCategory } from "./categories"
import { ConfirmDraft, ReceiptConfirmSheet } from "./components/ReceiptConfirmSheet"
import { addTransaction, getMerchantMemoryMap, saveReceiptImage } from "./db"
import { LedgerHaptics } from "./haptics"
import { recognizeImageFile, recognizeUIImage } from "./native_ocr"
import { formatMoney, parseNaturalText, parseOcrBill } from "./parser"
import { ParsedBill } from "./types"

interface ExtractedIntentInput {
  imagePath: string | null
  image: UIImage | null
  text: string | null
  fromShortcutParam: boolean
}

function extractInput(): ExtractedIntentInput {
  if (Intent.imagePathsParameter && Intent.imagePathsParameter.length > 0) {
    return {
      imagePath: Intent.imagePathsParameter[0],
      image: null,
      text: null,
      fromShortcutParam: false
    }
  }
  if (Intent.imagesParameter && Intent.imagesParameter.length > 0) {
    return {
      imagePath: null,
      image: Intent.imagesParameter[0],
      text: null,
      fromShortcutParam: false
    }
  }
  if (Intent.fileURLsParameter && Intent.fileURLsParameter.length > 0) {
    return {
      imagePath: Intent.fileURLsParameter[0],
      image: null,
      text: null,
      fromShortcutParam: false
    }
  }
  if (Intent.textsParameter && Intent.textsParameter.length > 0) {
    const joined = Intent.textsParameter.join(" ").trim()
    if (joined) {
      return {
        imagePath: null,
        image: null,
        text: joined,
        fromShortcutParam: false
      }
    }
  }
  if (Intent.shortcutParameter) {
    const p: any = Intent.shortcutParameter
    if (p.type === "image" && p.value) {
      return {
        imagePath: null,
        image: p.value as UIImage,
        text: null,
        fromShortcutParam: true
      }
    }
    if ((p.type === "file" || p.type === "fileURL") && typeof p.value === "string") {
      return {
        imagePath: p.value,
        image: null,
        text: null,
        fromShortcutParam: true
      }
    }
    if (p.type === "text" && typeof p.value === "string" && p.value.trim()) {
      return {
        imagePath: null,
        image: null,
        text: p.value.trim(),
        fromShortcutParam: true
      }
    }
  }
  return { imagePath: null, image: null, text: null, fromShortcutParam: false }
}

async function recognizeAndParse(
  input: ExtractedIntentInput,
  requestPermission: boolean
): Promise<{ parsed: ParsedBill | null; receiptPath: string | null }> {
  const memoryRules = await getMerchantMemoryMap()
  let parsed: ParsedBill | null = null
  let receiptPath: string | null = null

  if (input.imagePath) {
    const ocr = await recognizeImageFile(input.imagePath, {
      level: "accurate",
      automaticallyDetectsLanguage: true,
      requestPermission
    })
    parsed = parseOcrBill(ocr, memoryRules)
    const img = UIImage.fromFile(input.imagePath)
    if (img) receiptPath = await saveReceiptImage(img)
  } else if (input.image) {
    const [ocr, savedPath] = await Promise.all([
      recognizeUIImage(input.image, {
        level: "accurate",
        automaticallyDetectsLanguage: true,
        requestPermission
      }),
      saveReceiptImage(input.image)
    ])
    parsed = parseOcrBill(ocr, memoryRules)
    receiptPath = savedPath
  } else if (input.text) {
    parsed = parseNaturalText(input.text, memoryRules)
  }

  return { parsed, receiptPath }
}

function buildDraftFromParsed(
  parsed: ParsedBill | null,
  receiptPath: string | null,
  isImageInput: boolean
): ConfirmDraft {
  if (!parsed) {
    return {
      type: "expense",
      amount: null,
      category: "other",
      merchant: "",
      note: "",
      createdAt: Date.now(),
      source: isImageInput ? "ocr" : "shortcut",
      receiptPath,
      statusHint: "未能自动解析账单内容，请直接填写金额与交易对象"
    }
  }

  const candidateCount = parsed.amountCandidates?.length ?? 0
  let statusHint: string | undefined
  if (parsed.amount == null) {
    statusHint = "未自动锁定金额，请手动输入或展开下方识别原文核对"
  } else if (candidateCount > 1) {
    statusHint = `已从图中识别出 ${candidateCount} 个候选金额，可直接在下方点选切换`
  }

  return {
    type: parsed.type,
    amount: parsed.amount,
    category: parsed.category,
    merchant: parsed.merchant,
    note: parsed.note,
    createdAt: parsed.createdAt,
    source: isImageInput ? "ocr" : "shortcut",
    ocrEngine: parsed.ocrEngine ?? null,
    ocrElapsedMs: parsed.ocrElapsedMs,
    rawText: parsed.rawText,
    receiptPath,
    matchedByMemory: parsed.matchedByMemory,
    amountCandidates: parsed.amountCandidates,
    merchantCandidates: parsed.merchantCandidates,
    statusHint
  }
}

async function presentInteractiveImport(
  input: ExtractedIntentInput,
  precomputed?: { parsed: ParsedBill | null; receiptPath: string | null }
): Promise<string> {
  let finalMessage = "已取消记账"
  const isImageInput = Boolean(input.imagePath || input.image)

  function ShareImportModal() {
    const dismiss = Navigation.useDismiss()
    const [stage, setStage] = useState<"loading" | "confirm" | "saved" | "error">(
      precomputed ? "confirm" : "loading"
    )
    const [draft, setDraft] = useState<ConfirmDraft | null>(() =>
      precomputed
        ? buildDraftFromParsed(precomputed.parsed, precomputed.receiptPath, isImageInput)
        : null
    )
    const [savedSummary, setSavedSummary] = useState<{
      merchant: string
      amount: number
      type: "expense" | "income"
      categoryName: string
    } | null>(null)
    const [errorText, setErrorText] = useState<string>("")

    useEffect(() => {
      if (precomputed) return
      let cancelled = false
      ;(async () => {
        try {
          const result = await recognizeAndParse(input, true)
          if (cancelled) return
          const nextDraft = buildDraftFromParsed(
            result.parsed,
            result.receiptPath,
            isImageInput
          )
          LedgerHaptics.tap()
          setDraft(nextDraft)
          setStage("confirm")
        } catch (err: any) {
          if (cancelled) return
          setErrorText(err?.message ? String(err.message) : "识别账单时出现异常")
          setStage("error")
        }
      })()
      return () => {
        cancelled = true
      }
    }, [])

    if (stage === "loading") {
      return (
        <NavigationStack>
          <VStack
            alignment="center"
            spacing={18}
            padding={24}
            frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
            background="systemGroupedBackground"
            navigationTitle="轻账导入"
            navigationBarTitleDisplayMode="inline"
            toolbar={{
              cancellationAction: <Button title="取消" action={() => dismiss()} />
            }}
          >
            <Spacer />
            {input.imagePath && FileManager.existsSync(input.imagePath) ? (
              <Image
                filePath={input.imagePath}
                resizable
                scaleToFit
                frame={{ maxWidth: 220, maxHeight: 220 }}
                clipShape={{ type: "rect", cornerRadius: 16, style: "continuous" }}
                shadow={{ color: "rgba(0,0,0,0.15)", radius: 12, y: 4 }}
              />
            ) : (
              <Image
                systemName="doc.text.viewfinder"
                font={44}
                foregroundStyle="secondaryLabel"
              />
            )}

            <HStack spacing={10} alignment="center">
              <ProgressView controlSize="regular" />
              <Text font={15} fontWeight="medium" foregroundStyle="label">
                {isImageInput ? "正在识别账单截图…" : "正在解析账单文本…"}
              </Text>
            </HStack>

            <Text font={12} foregroundStyle="secondaryLabel" multilineTextAlignment="center">
              正在提取候选金额、交易对象与分类，马上就好
            </Text>
            <Spacer />
          </VStack>
        </NavigationStack>
      )
    }

    if (stage === "saved" && savedSummary) {
      return (
        <NavigationStack>
          <VStack
            alignment="center"
            spacing={14}
            padding={28}
            frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
            background="systemGroupedBackground"
          >
            <Spacer />
            <Image
              systemName="checkmark.circle.fill"
              font={56}
              foregroundStyle="systemGreen"
            />
            <Text font={20} fontWeight="bold" foregroundStyle="label">
              已记入轻账
            </Text>
            <Text
              font={28}
              fontWeight="bold"
              fontDesign="rounded"
              monospacedDigit
              foregroundStyle={savedSummary.type === "income" ? "systemGreen" : "label"}
            >
              {savedSummary.type === "income" ? "+" : "-"}¥{formatMoney(savedSummary.amount)}
            </Text>
            <Text font={14} foregroundStyle="secondaryLabel">
              {savedSummary.merchant} · {savedSummary.categoryName}
            </Text>
            <Spacer />
          </VStack>
        </NavigationStack>
      )
    }

    if (stage === "error") {
      return (
        <NavigationStack>
          <VStack
            alignment="center"
            spacing={14}
            padding={24}
            frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
            background="systemGroupedBackground"
            navigationTitle="轻账导入"
            navigationBarTitleDisplayMode="inline"
            toolbar={{
              cancellationAction: <Button title="关闭" action={() => dismiss()} />
            }}
          >
            <Spacer />
            <Image
              systemName="exclamationmark.triangle.fill"
              font={38}
              foregroundStyle="systemOrange"
            />
            <Text font={16} fontWeight="semibold" foregroundStyle="label">
              自动识别未成功
            </Text>
            <Text font={13} foregroundStyle="secondaryLabel" multilineTextAlignment="center">
              {errorText || "请手动补全金额后入账"}
            </Text>
            <Button
              title="手动填写这笔账单"
              buttonStyle="borderedProminent"
              action={() => {
                setDraft(buildDraftFromParsed(null, null, isImageInput))
                setStage("confirm")
              }}
            />
            <Spacer />
          </VStack>
        </NavigationStack>
      )
    }

    return (
      <ReceiptConfirmSheet
        draft={draft ?? buildDraftFromParsed(null, null, isImageInput)}
        onCancel={() => dismiss()}
        onSave={async (res) => {
          const saved = await addTransaction(res)
          const catName = getCategory(saved.category).name
          finalMessage = `已记入 ${saved.merchant} ${saved.type === "income" ? "+" : "-"}¥${formatMoney(saved.amount)}`
          setSavedSummary({
            merchant: saved.merchant,
            amount: saved.amount,
            type: saved.type,
            categoryName: catName
          })
          setStage("saved")
          setTimeout(() => {
            dismiss()
          }, 750)
        }}
      />
    )
  }

  await Navigation.present({
    element: <ShareImportModal />,
    modalPresentationStyle: "pageSheet"
  })

  return finalMessage
}

async function runIntent() {
  const input = extractInput()

  if (!input.imagePath && !input.image && !input.text) {
    // Allow quick manual entry if user launched intent without payload
    const msg = await presentInteractiveImport(input, { parsed: null, receiptPath: null })
    Script.exit(Intent.text(msg))
    return
  }

  // Path 1: iPhone Share Sheet (Images / Text / FileURLs) → ALWAYS show immediate foreground UI with loading + candidate selection + saved feedback
  if (!input.fromShortcutParam) {
    const msg = await presentInteractiveImport(input)
    Script.exit(Intent.text(msg))
    return
  }

  // Path 2: Shortcuts AppIntent parameter → Try iOS 26+ SnippetIntent interactive confirmation first
  const { parsed, receiptPath } = await recognizeAndParse(input, false)

  const supportsSnippet =
    parsed != null &&
    parsed.amount != null &&
    typeof Intent.requestConfirmation === "function" &&
    typeof Intent.snippetIntent === "function" &&
    typeof IntentMemoryStorage !== "undefined"

  if (supportsSnippet && parsed && parsed.amount != null) {
    const pending: PendingSnippetBill = {
      type: parsed.type,
      amount: parsed.amount,
      category: parsed.category,
      merchant: parsed.merchant,
      note: parsed.note,
      createdAt: parsed.createdAt,
      ocrEngine: parsed.ocrEngine ?? null,
      ocrElapsedMs: parsed.ocrElapsedMs,
      receiptPath
    }
    IntentMemoryStorage.set(PENDING_BILL_KEY, pending)

    try {
      await Intent.requestConfirmation("log", ConfirmBillSnippetIntent())
      const confirmed =
        IntentMemoryStorage.get<PendingSnippetBill>(PENDING_BILL_KEY) ?? pending

      const saved = await addTransaction({
        type: confirmed.type,
        amount: confirmed.amount,
        category: confirmed.category,
        merchant: confirmed.merchant,
        note: confirmed.note,
        source: "shortcut",
        ocrEngine: confirmed.ocrEngine ?? null,
        receiptPath: confirmed.receiptPath ?? null,
        createdAt: confirmed.createdAt
      })
      IntentMemoryStorage.remove(PENDING_BILL_KEY)

      const snippetValue = Intent.snippetIntent({
        value: Intent.json({
          id: saved.id,
          merchant: saved.merchant,
          amount: saved.amount,
          category: saved.category,
          type: saved.type
        }),
        snippetIntent: SavedBillSnippetIntent({
          merchant: saved.merchant,
          amount: saved.amount,
          category: saved.category,
          type: saved.type
        })
      })
      Script.exit(snippetValue)
      return
    } catch {
      IntentMemoryStorage.remove(PENDING_BILL_KEY)
    }
  }

  // Fallback for Shortcuts Run-in-App or ambiguous/missing amount: present interactive confirmation UI
  const msg = await presentInteractiveImport(input, { parsed, receiptPath })
  Script.exit(Intent.text(msg))
}

runIntent().catch((err) => {
  console.error("轻账 Intent 执行失败:", err)
  Script.exit(Intent.text(`记账失败: ${err?.message ?? err}`))
})
