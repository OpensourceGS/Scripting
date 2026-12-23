import { ControlWidget, Navigation, Script } from "scripting"
import { LedgerAppView } from "./components/LedgerAppView"

async function run() {
  const params = Script.queryParameters ?? {}
  const controlParam =
    typeof ControlWidget !== "undefined" && ControlWidget.parameter
      ? ControlWidget.parameter
      : null

  const initialAction =
    (typeof params.action === "string" ? params.action : null) ??
    (controlParam || null)
  const initialTxId = typeof params.txId === "string" ? params.txId : null

  await Navigation.present({
    element: (
      <LedgerAppView
        initialAction={initialAction}
        initialTxId={initialTxId}
        isHomeScreen={false}
      />
    ),
    modalPresentationStyle: "overFullScreen",
    swipeBackBehavior: "dismiss"
  })

  Script.exit()
}

run().catch((err) => {
  console.error("轻账启动失败:", err)
  Script.exit()
})
