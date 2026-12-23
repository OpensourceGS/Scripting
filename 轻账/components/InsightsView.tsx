import {
  BarChart,
  Button,
  Chart,
  Color,
  HStack,
  Image,
  ProgressView,
  Spacer,
  Text,
  VStack,
  useMemo,
  useState
} from "scripting"
import { CategorySpendItem, DailySpendPoint } from "../db"
import { NativeVisionProbe, probeNativeVisionCapabilities } from "../native_ocr"
import { formatMoney } from "../parser"
import { BudgetSummary } from "../types"

function pickXAxisTicks(series: DailySpendPoint[]): string[] {
  const n = series.length
  const targetTicks = n >= 10 ? 5 : Math.min(4, n)
  if (n <= targetTicks) return series.map((pt) => pt.day)
  const indices = new Set<number>([0, n - 1])
  for (let i = 1; i < targetTicks - 1; i++) {
    const idx = Math.round((i * (n - 1)) / (targetTicks - 1))
    indices.add(idx)
  }
  return Array.from(indices)
    .sort((a, b) => a - b)
    .map((i) => series[i].day)
}

interface InsightsViewProps {
  summary: BudgetSummary
  dailySeries: DailySpendPoint[]
  categoryBreakdown: CategorySpendItem[]
  onEditBudget?: () => void
}

export function InsightsView({
  summary,
  dailySeries,
  categoryBreakdown,
  onEditBudget = () => {}
}: InsightsViewProps) {
  const [probing, setProbing] = useState(false)
  const [probeResult, setProbeResult] = useState<NativeVisionProbe | null>(null)
  const [selectedDay, setSelectedDay] = useState<string | null>(null)

  const runProbe = async () => {
    setProbing(true)
    try {
      const res = await probeNativeVisionCapabilities(true)
      setProbeResult(res)
    } finally {
      setProbing(false)
    }
  }

  const maxDaily = dailySeries.reduce((m, d) => Math.max(m, d.amount), 0)
  const xAxisTicks = useMemo(() => pickXAxisTicks(dailySeries), [dailySeries])
  const selectedPoint = useMemo(
    () => (selectedDay ? dailySeries.find((pt) => pt.day === selectedDay) ?? null : null),
    [selectedDay, dailySeries]
  )
  const monthNum = Number(summary.monthKey.split("-")[1]) || new Date().getMonth() + 1

  return (
    <VStack spacing={16} padding={{ horizontal: 16, top: 4, bottom: 110 }}>
      {/* Daily spend BarChart card */}
      <VStack
        alignment="leading"
        spacing={12}
        padding={18}
        background={{
          style: "secondarySystemGroupedBackground",
          shape: { type: "rect", cornerRadius: 22, style: "continuous" }
        }}
      >
        <HStack>
          <VStack alignment="leading" spacing={2}>
            <Text font={15} fontWeight="semibold" foregroundStyle="label">
              近 14 日支出节奏
            </Text>
            <Text
              font={11}
              monospacedDigit
              foregroundStyle={selectedPoint ? "label" : "tertiaryLabel"}
            >
              {selectedPoint
                ? `${monthNum}月${selectedPoint.day} · 支出 ¥${formatMoney(selectedPoint.amount)}`
                : `单日峰值 ¥${formatMoney(maxDaily)} · 预算 ¥${formatMoney(summary.budget)}`}
            </Text>
          </VStack>
          <Spacer />
          <Button action={onEditBudget} buttonStyle="plain">
            <Text
              font={11}
              fontWeight="medium"
              foregroundStyle="secondaryLabel"
              padding={{ horizontal: 10, vertical: 5 }}
              background={{ style: "tertiarySystemFill", shape: "capsule" }}
            >
              调预算
            </Text>
          </Button>
        </HStack>

        {maxDaily > 0 ? (
          <Chart
            frame={{ maxWidth: "infinity", height: 176 }}
            chartXSelection={{
              valueType: "string",
              value: selectedDay,
              onChanged: (val: string | null | undefined) => setSelectedDay(val ?? null)
            }}
            chartXAxis={{
              position: "bottom",
              values: {
                type: "values",
                values: xAxisTicks
              },
              gridLine: false,
              tick: { length: 4 },
              valueLabel: {
                centered: true,
                collisionResolution: "greedy"
              }
            }}
            chartYAxis={{
              position: "leading",
              gridLine: { stroke: { lineWidth: 0.5, dash: [3, 3] } }
            }}
          >
            <BarChart
              marks={dailySeries.map((pt) => {
                const isSelected = selectedPoint != null && pt.day === selectedPoint.day
                const isPeak = selectedPoint == null && pt.amount === maxDaily && maxDaily > 0
                return {
                  label: pt.day,
                  value: pt.amount,
                  cornerRadius: 5,
                  foregroundStyle:
                    isSelected || isPeak
                      ? "label"
                      : selectedPoint != null
                        ? "rgba(142,142,147,0.28)"
                        : "rgba(142,142,147,0.45)"
                }
              })}
            />
          </Chart>
        ) : (
          <VStack
            alignment="center"
            spacing={6}
            frame={{ maxWidth: "infinity", height: 120 }}
          >
            <Image
              systemName="chart.bar"
              font={24}
              foregroundStyle="tertiaryLabel"
            />
            <Text font={12} foregroundStyle="tertiaryLabel">
              记入几笔账单后，这里会呈现你的每日消费节奏
            </Text>
          </VStack>
        )}
      </VStack>

      {/* Category breakdown card */}
      <VStack
        alignment="leading"
        spacing={14}
        padding={18}
        background={{
          style: "secondarySystemGroupedBackground",
          shape: { type: "rect", cornerRadius: 22, style: "continuous" }
        }}
      >
        <HStack>
          <Text font={15} fontWeight="semibold" foregroundStyle="label">
            分类构成
          </Text>
          <Spacer />
          <Text font={12} monospacedDigit foregroundStyle="secondaryLabel">
            共 ¥{formatMoney(summary.totalExpense)}
          </Text>
        </HStack>

        {categoryBreakdown.length === 0 ? (
          <Text font={12} foregroundStyle="tertiaryLabel" padding={{ vertical: 12 }}>
            本月暂无支出记录
          </Text>
        ) : (
          <VStack spacing={12}>
            {categoryBreakdown.map((item) => (
              <VStack key={item.category} spacing={6}>
                <HStack spacing={10} alignment="center">
                  <Image
                    systemName={item.icon}
                    font={13}
                    foregroundStyle={item.color as Color}
                    frame={{ width: 28, height: 28 }}
                    background={{
                      style: "tertiarySystemFill",
                      shape: "circle"
                    }}
                  />
                  <Text font={14} fontWeight="medium" foregroundStyle="label">
                    {item.name}
                  </Text>
                  <Text font={11} foregroundStyle="tertiaryLabel">
                    {item.count} 笔 · {Math.round(item.percent * 100)}%
                  </Text>
                  <Spacer />
                  <Text font={14} fontWeight="semibold" monospacedDigit foregroundStyle="label">
                    ¥{formatMoney(item.amount)}
                  </Text>
                </HStack>

                {/* Minimalist proportion bar */}
                <HStack
                  frame={{ maxWidth: "infinity", height: 5, alignment: "leading" }}
                  background={{ style: "tertiarySystemFill", shape: "capsule" }}
                  clipShape="capsule"
                >
                  <HStack
                    frame={{
                      width: Math.max(8, Math.round(item.percent * 260)),
                      height: 5
                    }}
                    background={{ style: item.color as Color, shape: "capsule" }}
                  />
                </HStack>
              </VStack>
            ))}
          </VStack>
        )}
      </VStack>

      {/* Native ObjC Runtime + FFI Vision OCR Diagnostics Card */}
      <VStack
        alignment="leading"
        spacing={10}
        padding={18}
        background={{
          style: "secondarySystemGroupedBackground",
          shape: { type: "rect", cornerRadius: 22, style: "continuous" }
        }}
      >
        <HStack alignment="center">
          <HStack spacing={6}>
            <Image systemName="cpu" font={14} foregroundStyle="label" />
            <Text font={14} fontWeight="semibold" foregroundStyle="label">
              原生 Vision OCR 引擎
            </Text>
          </HStack>
          <Spacer />
          <Button action={runProbe} disabled={probing} buttonStyle="plain">
            <HStack
              spacing={4}
              padding={{ horizontal: 10, vertical: 5 }}
              background={{ style: "tertiarySystemFill", shape: "capsule" }}
            >
              {probing ? (
                <ProgressView controlSize="mini" />
              ) : (
                <Image systemName="waveform.path.ecg" font={11} foregroundStyle="label" />
              )}
              <Text font={11} fontWeight="medium" foregroundStyle="label">
                {probing ? "检测中" : "自检"}
              </Text>
            </HStack>
          </Button>
        </HStack>

        <Text font={12} foregroundStyle="secondaryLabel">
          优先通过 ObjC Runtime + FFI 动态加载 Vision.framework，调用 VNRecognizeTextRequest (Rev 3) 与 CGRect 坐标布局解析账单，无权限或受限扩展环境自动回退内置 Vision。
        </Text>

        {probeResult ? (
          <VStack
            alignment="leading"
            spacing={4}
            padding={12}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
            background={{
              style: "tertiarySystemFill",
              shape: { type: "rect", cornerRadius: 12, style: "continuous" }
            }}
          >
            <Text font={11} monospaced foregroundStyle={probeResult.frameworkLoaded ? "systemGreen" : "systemOrange"}>
              {probeResult.frameworkLoaded
                ? `● 已就绪 · ${probeResult.platformModule} + FFI Vision Rev ${probeResult.currentRevision ?? 3}`
                : `○ 回退模式 · ${probeResult.error ?? "权限未开启"}`}
            </Text>
            {probeResult.boundingBoxEncoding ? (
              <Text font={10} monospaced foregroundStyle="secondaryLabel">
                boundingBox ABI: {probeResult.boundingBoxEncoding}
              </Text>
            ) : null}
            {probeResult.supportedLanguagesSample.length > 0 ? (
              <Text font={10} monospaced foregroundStyle="secondaryLabel">
                支持语言: {probeResult.supportedLanguagesSample.slice(0, 6).join(", ")}
              </Text>
            ) : null}
          </VStack>
        ) : null}
      </VStack>
    </VStack>
  )
}

export default InsightsView
