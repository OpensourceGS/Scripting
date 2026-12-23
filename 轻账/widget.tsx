import {
  AccessoryWidgetBackground,
  Button,
  HStack,
  Image,
  Link,
  Script,
  Spacer,
  Text,
  VStack,
  Widget,
  ZStack
} from "scripting"
import { QuickLogPresetIntent } from "./app_intents"
import { DEFAULT_QUICK_PRESETS, getCategory } from "./categories"
import { getCachedWidgetSummary, getMonthSummary } from "./db"
import { formatMoney } from "./parser"
import { BudgetSummary } from "./types"

function runScriptUrl(action?: string): string {
  const name = encodeURIComponent(Script.name)
  return action
    ? `scripting://run/${name}?action=${encodeURIComponent(action)}`
    : `scripting://run/${name}`
}

function SmallWidgetView({ summary }: { summary: BudgetSummary }) {
  const pct = Math.min(1, Math.max(0, summary.ratio))
  const isOver = summary.remaining < 0

  return (
    <VStack
      alignment="leading"
      spacing={8}
      padding={14}
      frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "topLeading" }}
      widgetBackground="systemBackground"
      widgetURL={runScriptUrl()}
    >
      <HStack alignment="center">
        <Text font={11} fontWeight="semibold" foregroundStyle="secondaryLabel">
          轻账 · {Number(summary.monthKey.split("-")[1])}月
        </Text>
        <Spacer />
        <Image systemName="yensign.circle.fill" font={13} foregroundStyle="secondaryLabel" />
      </HStack>

      <Spacer />

      <VStack alignment="leading" spacing={2}>
        <Text font={10} foregroundStyle="tertiaryLabel">
          {isOver ? "已超出预算" : "预算剩余"}
        </Text>
        <Text
          font={24}
          fontWeight="bold"
          fontDesign="rounded"
          monospacedDigit
          foregroundStyle={isOver ? "systemRed" : "label"}
          lineLimit={1}
          minScaleFactor={0.7}
        >
          ¥{formatMoney(Math.abs(summary.remaining))}
        </Text>
      </VStack>

      <VStack spacing={4}>
        <HStack
          frame={{ maxWidth: "infinity", height: 5, alignment: "leading" }}
          background={{ style: "tertiarySystemFill", shape: "capsule" }}
          clipShape="capsule"
        >
          <HStack
            frame={{ width: Math.max(6, Math.round(pct * 124)), height: 5 }}
            background={{ style: isOver ? "systemRed" : "label", shape: "capsule" }}
          />
        </HStack>
        <Text font={10} monospacedDigit foregroundStyle="secondaryLabel">
          已花 ¥{formatMoney(summary.totalExpense)}
        </Text>
      </VStack>
    </VStack>
  )
}

function MediumWidgetView({ summary }: { summary: BudgetSummary }) {
  const pct = Math.min(1, Math.max(0, summary.ratio))
  const isOver = summary.remaining < 0

  return (
    <HStack
      spacing={14}
      padding={14}
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      widgetBackground="systemBackground"
    >
      {/* Left column: Budget summary */}
      <VStack
        alignment="leading"
        spacing={6}
        frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "topLeading" }}
      >
        <HStack spacing={4} alignment="center">
          <Image systemName="yensign.circle.fill" font={13} foregroundStyle="label" />
          <Text font={12} fontWeight="semibold" foregroundStyle="secondaryLabel">
            轻账 · {Number(summary.monthKey.split("-")[1])}月
          </Text>
        </HStack>

        <Spacer />

        <Text font={10} foregroundStyle="tertiaryLabel">
          {isOver ? "超出预算" : `日均可花 ¥${formatMoney(summary.dailySafeAllowance)}`}
        </Text>
        <Text
          font={26}
          fontWeight="bold"
          fontDesign="rounded"
          monospacedDigit
          foregroundStyle={isOver ? "systemRed" : "label"}
          lineLimit={1}
          minScaleFactor={0.7}
        >
          ¥{formatMoney(summary.totalExpense)}
        </Text>

        <HStack
          frame={{ maxWidth: "infinity", height: 5, alignment: "leading" }}
          background={{ style: "tertiarySystemFill", shape: "capsule" }}
          clipShape="capsule"
        >
          <HStack
            frame={{ width: Math.max(6, Math.round(pct * 130)), height: 5 }}
            background={{ style: isOver ? "systemRed" : "label", shape: "capsule" }}
          />
        </HStack>

        <HStack spacing={6} padding={{ top: 2 }}>
          <Link url={runScriptUrl("voice")}>
            <HStack
              spacing={3}
              padding={{ horizontal: 8, vertical: 4 }}
              background={{ style: "tertiarySystemFill", shape: "capsule" }}
            >
              <Image systemName="mic.fill" font={10} foregroundStyle="label" />
              <Text font={10} fontWeight="medium" foregroundStyle="label">
                语音
              </Text>
            </HStack>
          </Link>
          <Link url={runScriptUrl("scan")}>
            <HStack
              spacing={3}
              padding={{ horizontal: 8, vertical: 4 }}
              background={{ style: "tertiarySystemFill", shape: "capsule" }}
            >
              <Image systemName="doc.text.viewfinder" font={10} foregroundStyle="label" />
              <Text font={10} fontWeight="medium" foregroundStyle="label">
                扫票
              </Text>
            </HStack>
          </Link>
        </HStack>
      </VStack>

      {/* Right column: Interactive 1-tap preset quick log */}
      <VStack spacing={7} frame={{ width: 136, maxHeight: "infinity" }}>
        {DEFAULT_QUICK_PRESETS.map((preset) => (
          <Button
            key={preset.id}
            intent={QuickLogPresetIntent({
              merchant: preset.merchant,
              amount: preset.amount,
              category: preset.category
            })}
            buttonStyle="plain"
          >
            <HStack
              spacing={6}
              padding={{ horizontal: 10, vertical: 8 }}
              frame={{ maxWidth: "infinity" }}
              background={{
                style: "secondarySystemBackground",
                shape: { type: "rect", cornerRadius: 12, style: "continuous" }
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
              <Spacer />
              <Text font={12} fontWeight="semibold" monospacedDigit foregroundStyle="secondaryLabel">
                ¥{preset.amount}
              </Text>
            </HStack>
          </Button>
        ))}
      </VStack>
    </HStack>
  )
}

function LockScreenRectView({ summary }: { summary: BudgetSummary }) {
  return (
    <VStack alignment="leading" spacing={2} widgetURL={runScriptUrl("voice")}>
      <HStack spacing={4}>
        <Image systemName="yensign.circle.fill" font={11} />
        <Text font={12} fontWeight="semibold">
          轻账 · 剩余 ¥{formatMoney(Math.max(0, summary.remaining))}
        </Text>
      </HStack>
      <Text font={11} monospacedDigit foregroundStyle="secondaryLabel">
        本月已花 ¥{formatMoney(summary.totalExpense)} / ¥{formatMoney(summary.budget)}
      </Text>
    </VStack>
  )
}

function LockScreenCircularView({ summary }: { summary: BudgetSummary }) {
  return (
    <ZStack widgetURL={runScriptUrl("voice")}>
      <AccessoryWidgetBackground />
      <VStack spacing={1}>
        <Image systemName="yensign" font={12} fontWeight="bold" />
        <Text font={11} fontWeight="bold" monospacedDigit lineLimit={1} minScaleFactor={0.6}>
          {Math.round(summary.ratio * 100)}%
        </Text>
      </VStack>
    </ZStack>
  )
}

async function run() {
  let summary: BudgetSummary
  try {
    summary = await getMonthSummary()
  } catch {
    summary = getCachedWidgetSummary()
  }
  const family = Widget.family

  const view =
    family === "accessoryCircular" ? (
      <LockScreenCircularView summary={summary} />
    ) : family === "accessoryRectangular" ? (
      <LockScreenRectView summary={summary} />
    ) : family === "systemSmall" ? (
      <SmallWidgetView summary={summary} />
    ) : (
      <MediumWidgetView summary={summary} />
    )

  Widget.present(view, {
    policy: "after",
    date: new Date(Date.now() + 1000 * 60 * 30)
  })
  Script.exit()
}

run().catch((err) => {
  console.error("轻账 Widget 渲染失败:", err)
  Script.exit()
})
