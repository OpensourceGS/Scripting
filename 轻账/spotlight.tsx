import { Navigation, Script } from "scripting"
import { LedgerAppView } from "./components/LedgerAppView"

async function run() {
  const item = Spotlight.current
  const txId =
    item && item.parameters && typeof item.parameters.txId === "string"
      ? item.parameters.txId
      : null

  await Navigation.present({
    element: (
      <LedgerAppView
        initialTxId={txId}
        isHomeScreen={false}
      />
    ),
    modalPresentationStyle: "overFullScreen",
    swipeBackBehavior: "dismiss"
  })

  Script.exit()
}

run().catch((err) => {
  console.error("Spotlight 打开账单失败:", err)
  Script.exit()
})
