import { ControlWidget, ControlWidgetButton, Script } from "scripting"
import { QuickLogPresetIntent } from "./app_intents"
import { DEFAULT_QUICK_PRESETS } from "./categories"

function run() {
  const param = (ControlWidget.parameter || "").trim().toLowerCase()
  const preset =
    DEFAULT_QUICK_PRESETS.find((p) => p.label === param || p.category === param) ??
    DEFAULT_QUICK_PRESETS[0]

  ControlWidget.present(
    <ControlWidgetButton
      intent={QuickLogPresetIntent({
        merchant: preset.merchant,
        amount: preset.amount,
        category: preset.category
      })}
      label={{
        title: `记一笔 · ${preset.label} ¥${preset.amount}`,
        systemImage: preset.icon
      }}
    />
  )
  Script.exit()
}

run()
