import {
  Button,
  HStack,
  Image,
  ProgressView,
  Spacer,
  Text,
  TextField,
  TimelineCanvas,
  VStack,
  useMemo
} from "scripting"
import { getCategory } from "../categories"
import { formatMoney, MerchantMemoryMap, parseNaturalText } from "../parser"
import { ParsedBill } from "../types"

interface OmniInputBarProps {
  text: string
  onTextChange: (value: string) => void
  onSubmitParsed: (parsed: ParsedBill) => void
  onPickPhotoOcr: () => void
  onScanReceipt: () => void
  onToggleVoice: () => void
  isListening: boolean
  soundLevel: number
  isProcessingOcr: boolean
  memoryRules: MerchantMemoryMap
}

export function OmniInputBar({
  text,
  onTextChange,
  onSubmitParsed,
  onPickPhotoOcr,
  onScanReceipt,
  onToggleVoice,
  isListening,
  soundLevel,
  isProcessingOcr,
  memoryRules
}: OmniInputBarProps) {
  const livePreview = useMemo(() => {
    const trimmed = text.trim()
    if (!trimmed) return null
    const parsed = parseNaturalText(trimmed, memoryRules)
    if (parsed.amount == null) return null
    return parsed
  }, [text, memoryRules])

  const previewCat = livePreview ? getCategory(livePreview.category) : null

  return (
    <VStack spacing={8} padding={{ horizontal: 16, bottom: 10, top: 6 }}>
      {/* Live natural-language parse preview capsule */}
      {livePreview && previewCat ? (
        <Button
          buttonStyle="plain"
          action={() => onSubmitParsed(livePreview)}
        >
          <HStack
            spacing={8}
            padding={{ horizontal: 14, vertical: 9 }}
            background={{
              style: "regularMaterial",
              shape: "capsule"
            }}
            shadow={{ color: "rgba(0,0,0,0.08)", radius: 10, y: 4 }}
          >
            <Image
              systemName={previewCat.icon}
              font={13}
              foregroundStyle={previewCat.color}
            />
            <Text font={13} fontWeight="medium" foregroundStyle="label" lineLimit={1}>
              {livePreview.merchant}
            </Text>
            <Text font={11} foregroundStyle="secondaryLabel">
              {previewCat.name}
            </Text>
            {livePreview.splitFactor ? (
              <Text
                font={10}
                fontWeight="semibold"
                padding={{ horizontal: 6, vertical: 2 }}
                foregroundStyle="systemBlue"
                background={{ style: "rgba(10,132,255,0.12)", shape: "capsule" }}
              >
                AA/{livePreview.splitFactor}
              </Text>
            ) : null}
            <Spacer />
            <Text
              font={14}
              fontWeight="bold"
              monospacedDigit
              foregroundStyle={livePreview.type === "income" ? "systemGreen" : "label"}
            >
              {livePreview.type === "income" ? "+" : "-"}¥{formatMoney(livePreview.amount!)}
            </Text>
            <Image
              systemName="arrow.up.circle.fill"
              font={18}
              foregroundStyle="label"
            />
          </HStack>
        </Button>
      ) : null}

      {/* Voice listening live waveform banner */}
      {isListening ? (
        <HStack
          spacing={10}
          padding={{ horizontal: 14, vertical: 8 }}
          background={{
            style: "regularMaterial",
            shape: "capsule"
          }}
        >
          <TimelineCanvas
            opaque={false}
            schedule={{ minimumInterval: 1 / 30 }}
            frame={{ width: 52, height: 18 }}
            draw={(ctx, size, time) => {
              const bars = 7
              const gap = 3
              const bw = (size.width - gap * (bars - 1)) / bars
              const energy = Math.max(0.2, Math.min(1, soundLevel))
              ctx.fillStyle = "#FF3B30"
              for (let i = 0; i < bars; i++) {
                const wave = 0.45 + 0.55 * Math.abs(Math.sin(time * 7 + i * 0.85))
                const h = Math.max(3, size.height * wave * energy)
                const x = i * (bw + gap)
                const y = (size.height - h) / 2
                ctx.fillRect(x, y, bw, h)
              }
            }}
          />
          <Text font={12} fontWeight="medium" foregroundStyle="secondaryLabel" lineLimit={1}>
            {text.trim() ? text : "正在聆听，例如“星巴克36”或“拉面68 AA”"}
          </Text>
          <Spacer />
          <Button
            title="完成"
            action={onToggleVoice}
            font={12}
            fontWeight="semibold"
            foregroundStyle="systemRed"
            buttonStyle="plain"
          />
        </HStack>
      ) : null}

      {/* Main Liquid Glass Omni-Input Capsule */}
      <HStack
        spacing={8}
        padding={{ horizontal: 12, vertical: 8 }}
        background={{
          style: "ultraThinMaterial",
          shape: "capsule"
        }}
        overlay={
          <HStack
            frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
            border={{ style: "rgba(142,142,147,0.22)", width: 0.5 }}
            clipShape="capsule"
            allowsHitTesting={false}
          />
        }
        shadow={{ color: "rgba(0,0,0,0.10)", radius: 14, y: 6 }}
      >
        <TextField
          title="记一笔 · 如“咖啡 28”或“拉面 68 AA”"
          value={text}
          onChanged={onTextChange}
          submitLabel="done"
          onSubmit={() => {
            if (livePreview) onSubmitParsed(livePreview)
          }}
          font={14}
          frame={{ maxWidth: "infinity" }}
          padding={{ leading: 6 }}
        />

        {isProcessingOcr ? (
          <ProgressView controlSize="small" padding={{ horizontal: 6 }} />
        ) : livePreview ? (
          <Button
            action={() => onSubmitParsed(livePreview)}
            buttonStyle="plain"
          >
            <Image
              systemName="checkmark.circle.fill"
              font={26}
              foregroundStyle="label"
            />
          </Button>
        ) : (
          <HStack spacing={4}>
            <Button action={onToggleVoice} buttonStyle="plain">
              <Image
                systemName={isListening ? "stop.circle.fill" : "mic.fill"}
                font={16}
                foregroundStyle={isListening ? "systemRed" : "label"}
                frame={{ width: 32, height: 32 }}
                background={{
                  style: isListening ? "rgba(255,59,48,0.14)" : "tertiarySystemFill",
                  shape: "circle"
                }}
              />
            </Button>

            <Button action={onPickPhotoOcr} buttonStyle="plain">
              <Image
                systemName="photo.on.rectangle"
                font={15}
                foregroundStyle="label"
                frame={{ width: 32, height: 32 }}
                background={{
                  style: "tertiarySystemFill",
                  shape: "circle"
                }}
              />
            </Button>

            <Button action={onScanReceipt} buttonStyle="plain">
              <Image
                systemName="doc.text.viewfinder"
                font={15}
                foregroundStyle="systemBackground"
                frame={{ width: 32, height: 32 }}
                background={{
                  style: "label",
                  shape: "circle"
                }}
              />
            </Button>
          </HStack>
        )}
      </HStack>
    </VStack>
  )
}
