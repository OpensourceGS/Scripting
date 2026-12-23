import {
  Button,
  HStack,
  Image,
  Spacer,
  Text,
  TimelineCanvas,
  VStack,
  useRef
} from "scripting"
import { formatMoney } from "../parser"
import { BudgetSummary } from "../types"

interface BudgetPulseCardProps {
  summary: BudgetSummary
  onEditBudget: () => void
  onSwitchMonth?: (delta: number) => void
}

export function BudgetPulseCard({
  summary,
  onEditBudget,
  onSwitchMonth
}: BudgetPulseCardProps) {
  const animState = useRef({ displayRatio: Math.min(1, summary.ratio), lastT: 0 })

  const isOver = summary.remaining < 0
  const isAhead = summary.ratio > summary.expectedRatio + 0.08
  const accentColor = isOver ? "#FF3B30" : isAhead ? "#FF9500" : "#111111"
  const statusLabel = isOver
    ? `超出 ¥${formatMoney(Math.abs(summary.remaining))}`
    : `日均可花 ¥${formatMoney(summary.dailySafeAllowance)}`

  const [year, month] = summary.monthKey.split("-")
  const monthTitle = `${Number(month)}月账本`

  return (
    <VStack
      alignment="leading"
      spacing={14}
      padding={18}
      background={{
        style: "secondarySystemGroupedBackground",
        shape: { type: "rect", cornerRadius: 22, style: "continuous" }
      }}
      overlay={
        <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }} />
      }
    >
      {/* Header row */}
      <HStack alignment="center">
        <HStack spacing={6} alignment="center">
          {onSwitchMonth ? (
            <Button
              action={() => onSwitchMonth(-1)}
              buttonStyle="plain"
            >
              <Image
                systemName="chevron.left"
                font={12}
                fontWeight="semibold"
                foregroundStyle="secondaryLabel"
                padding={{ horizontal: 4, vertical: 2 }}
              />
            </Button>
          ) : null}
          <Text font={13} fontWeight="semibold" foregroundStyle="secondaryLabel">
            {year}年 · {monthTitle}
          </Text>
          {onSwitchMonth ? (
            <Button
              action={() => onSwitchMonth(1)}
              buttonStyle="plain"
            >
              <Image
                systemName="chevron.right"
                font={12}
                fontWeight="semibold"
                foregroundStyle="secondaryLabel"
                padding={{ horizontal: 4, vertical: 2 }}
              />
            </Button>
          ) : null}
        </HStack>

        <Spacer />

        <Button action={onEditBudget} buttonStyle="plain">
          <HStack
            spacing={4}
            padding={{ horizontal: 10, vertical: 5 }}
            background={{
              style: "tertiarySystemFill",
              shape: "capsule"
            }}
          >
            <Text font={11} fontWeight="medium" foregroundStyle="secondaryLabel">
              预算 ¥{formatMoney(summary.budget)}
            </Text>
            <Image
              systemName="slider.horizontal.3"
              font={10}
              foregroundStyle="secondaryLabel"
            />
          </HStack>
        </Button>
      </HStack>

      {/* Hero amount + daily pace */}
      <HStack alignment="bottom" spacing={12}>
        <VStack alignment="leading" spacing={3}>
          <Text font={11} foregroundStyle="tertiaryLabel">
            本月已支出
          </Text>
          <HStack alignment="firstTextBaseline" spacing={2}>
            <Text font={18} fontWeight="medium" foregroundStyle="secondaryLabel">
              ¥
            </Text>
            <Text
              font={36}
              fontWeight="bold"
              fontDesign="rounded"
              monospacedDigit
              contentTransition="numericText"
              foregroundStyle="label"
            >
              {formatMoney(summary.totalExpense)}
            </Text>
          </HStack>
        </VStack>

        <Spacer />

        <VStack alignment="trailing" spacing={4}>
          <Text
            font={12}
            fontWeight="semibold"
            monospacedDigit
            foregroundStyle={isOver ? "systemRed" : isAhead ? "systemOrange" : "secondaryLabel"}
          >
            {statusLabel}
          </Text>
          {summary.totalIncome > 0 ? (
            <Text font={11} monospacedDigit foregroundStyle="systemGreen">
              收入 +¥{formatMoney(summary.totalIncome)}
            </Text>
          ) : (
            <Text font={11} monospacedDigit foregroundStyle="tertiaryLabel">
              剩余 ¥{formatMoney(Math.max(0, summary.remaining))}
            </Text>
          )}
        </VStack>
      </HStack>

      {/* Animated Budget Pace Bar via TimelineCanvas */}
      <VStack spacing={6}>
        <TimelineCanvas
          opaque={false}
          schedule={{ minimumInterval: 1 / 30 }}
          frame={{ maxWidth: "infinity", height: 18 }}
          draw={(ctx, size, time) => {
            const targetRatio = Math.max(0, Math.min(1, summary.ratio))
            const st = animState.current
            const dt = Math.min(0.05, Math.max(0, time - st.lastT))
            st.lastT = time
            st.displayRatio += (targetRatio - st.displayRatio) * Math.min(1, dt * 8)

            const barH = 8
            const barY = (size.height - barH) / 2
            const r = barH / 2
            const w = size.width

            // Track
            ctx.fillStyle = "rgba(142, 142, 147, 0.16)"
            ctx.beginPath()
            ctx.arc(r, barY + r, r, Math.PI / 2, (Math.PI * 3) / 2)
            ctx.arc(w - r, barY + r, r, -Math.PI / 2, Math.PI / 2)
            ctx.closePath()
            ctx.fill()

            // Fill bar
            const fillW = Math.max(st.displayRatio > 0.005 ? barH : 0, w * st.displayRatio)
            if (fillW > 0) {
              ctx.save()
              ctx.beginPath()
              ctx.arc(r, barY + r, r, Math.PI / 2, (Math.PI * 3) / 2)
              const rightCx = Math.max(r, fillW - r)
              ctx.arc(rightCx, barY + r, r, -Math.PI / 2, Math.PI / 2)
              ctx.closePath()
              ctx.clip()

              const grad = ctx.createLinearGradient(0, 0, fillW, 0)
              if (isOver) {
                grad.addColorStop(0, "#FF6961")
                grad.addColorStop(1, "#FF3B30")
              } else if (isAhead) {
                grad.addColorStop(0, "#FFB340")
                grad.addColorStop(1, "#FF9500")
              } else {
                grad.addColorStop(0, "rgba(120, 120, 128, 0.65)")
                grad.addColorStop(1, accentColor === "#111111" ? "label" : accentColor)
              }
              ctx.fillStyle = grad
              ctx.fillRect(0, barY, fillW, barH)

              // Subtle traveling light sheen
              const shimmerPos = ((time * 0.45) % 1.6) - 0.3
              const sx = shimmerPos * fillW
              const sheen = ctx.createLinearGradient(sx - 28, 0, sx + 28, 0)
              sheen.addColorStop(0, "rgba(255,255,255,0)")
              sheen.addColorStop(0.5, "rgba(255,255,255,0.28)")
              sheen.addColorStop(1, "rgba(255,255,255,0)")
              ctx.fillStyle = sheen
              ctx.fillRect(0, barY, fillW, barH)
              ctx.restore()
            }

            // Calendar time-pace vertical tick
            const paceX = Math.max(4, Math.min(w - 4, w * summary.expectedRatio))
            ctx.strokeStyle = "secondaryLabel"
            ctx.lineWidth = 1.5
            ctx.lineCap = "round"
            ctx.beginPath()
            ctx.moveTo(paceX, 2)
            ctx.lineTo(paceX, size.height - 2)
            ctx.stroke()
          }}
        />

        <HStack>
          <Text font={10} foregroundStyle="tertiaryLabel">
            已用 {Math.round(summary.ratio * 100)}%
          </Text>
          <Spacer />
          <Text font={10} foregroundStyle="tertiaryLabel">
            本月进度 {summary.daysElapsed}/{summary.daysInMonth} 天
          </Text>
        </HStack>
      </VStack>
    </VStack>
  )
}
