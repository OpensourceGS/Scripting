import { Script, useEffect, useState } from "scripting"
import { LedgerAppView } from "./components/LedgerAppView"

export default function HomeScreenLedger() {
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    const off = Script.onHomeTabEvent((event) => {
      if (event === "selected") {
        setRefreshKey((k) => k + 1)
      }
    })
    return () => off()
  }, [])

  return <LedgerAppView key={refreshKey} isHomeScreen />
}
