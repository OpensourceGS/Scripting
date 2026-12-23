import { Device, Path, Script } from "scripting"
import { CUSTOM_OCR_WORDS } from "./categories"
import { OcrBoundingBox, OcrLine, OcrResult } from "./types"

export interface NativeOcrOptions {
  /** "accurate" (0) or "fast" (1). Defaults to "accurate". */
  level?: "accurate" | "fast"
  /** Priority language codes. Defaults to ["zh-Hans", "zh-Hant", "en-US"]. */
  languages?: string[]
  /** Enable iOS 16+/18+ automatic language detection on VNRecognizeTextRequest Rev 3. */
  automaticallyDetectsLanguage?: boolean
  /** Normalized Vision ROI (origin bottom-left, 0..1). */
  regionOfInterest?: OcrBoundingBox
  /** Minimum relative text height (default 0.012 to capture fine receipt print). */
  minimumTextHeight?: number
  /** Custom vocabulary bias for receipt / payment screenshots. */
  customWords?: string[]
  /** Prompt for objcRuntime/cRuntime permissions when not yet decided (foreground only). */
  requestPermission?: boolean
}

export interface NativeVisionProbe {
  platformModule: "UIKit" | "AppKit"
  objcGranted: boolean
  cGranted: boolean
  frameworkLoaded: boolean
  currentRevision: number | null
  boundingBoxEncoding: string | null
  supportedLanguagesSample: string[]
  error?: string
}

type PlatformRuntime = {
  getClass: (name: string) => any
  objectOut: (spec: any) => any
  createObjectScope: () => {
    run: <T>(fn: () => T) => T
    keep: <T>(v: T) => T
    dispose: () => void
  }
  declareMethod: <R = any>(spec: any) => (...args: any[]) => R
}

type FfiRuntime = {
  loadFramework: (name: string) => void
  methodSignature: (
    owner: string,
    selector: string,
    kind: "class" | "instance" | "protocol" | "classProtocol"
  ) => { returns: string; parameters: string[] }
  defineStruct: (fields: Record<string, any>) => any
}

interface NativeVisionBindings {
  platform: PlatformRuntime
  ffi: FfiRuntime
  getBoundingBox: ((obs: any) => { origin: { x: number; y: number }; size: { width: number; height: number } }) | null
  setRegionOfInterest: ((req: any, rect: { origin: { x: number; y: number }; size: { width: number; height: number } }) => void) | null
  boundingBoxEncoding: string | null
}

let cachedBindings: NativeVisionBindings | null = null

/**
 * Scripting's ObjC bridge automatically converts NSArray returns into plain JS Arrays,
 * while preserving ObjC proxies for elements. Support both forms defensively.
 */
function toJsArray<T = any>(value: any): T[] {
  if (!value) return []
  if (Array.isArray(value)) return value as T[]
  if (typeof value.send === "function") {
    const count = Number(value.send("count") ?? 0)
    const items: T[] = []
    for (let i = 0; i < count; i++) {
      items.push(value.send("objectAtIndex:", i))
    }
    return items
  }
  return []
}

async function loadNativeBindings(requestPermission: boolean): Promise<{
  bindings: NativeVisionBindings | null
  reason?: string
}> {
  if (cachedBindings) {
    return { bindings: cachedBindings }
  }

  try {
    if (requestPermission) {
      const grants = await Script.requestAccess(["objcRuntime", "cRuntime"])
      if (!grants.includes("objcRuntime") || !grants.includes("cRuntime")) {
        const missing = [
          !grants.includes("objcRuntime") ? "objcRuntime" : "",
          !grants.includes("cRuntime") ? "cRuntime" : ""
        ]
          .filter(Boolean)
          .join(", ")
        return { bindings: null, reason: `未授予原生运行时权限 (${missing})` }
      }
    }

    const platformName = Device.isMac ? "AppKit" : "UIKit"
    const [platformMod, ffiMod] = await Promise.all([
      import(platformName) as Promise<PlatformRuntime>,
      import("FFI") as Promise<FfiRuntime>
    ])

    // Dynamically load Apple's Vision.framework via FFI
    ffiMod.loadFramework("Vision")

    // Inspect Objective-C struct encodings via FFI.methodSignature & bind CGRect struct methods
    const CGPointStruct = ffiMod.defineStruct({ x: "double", y: "double" })
    const CGSizeStruct = ffiMod.defineStruct({ width: "double", height: "double" })
    const CGRectStruct = ffiMod.defineStruct({ origin: CGPointStruct, size: CGSizeStruct })

    let boundingBoxEncoding: string | null = null
    let getBoundingBox: NativeVisionBindings["getBoundingBox"] = null
    let setRegionOfInterest: NativeVisionBindings["setRegionOfInterest"] = null

    try {
      const bbSig = ffiMod.methodSignature("VNRecognizedTextObservation", "boundingBox", "instance")
      boundingBoxEncoding = bbSig.returns
      if (boundingBoxEncoding) {
        getBoundingBox = platformMod.declareMethod({
          selector: "boundingBox",
          returns: { encoding: boundingBoxEncoding, type: CGRectStruct }
        })
      }
    } catch {
      // Fallback to direct .send("boundingBox") below
    }

    try {
      const roiSig = ffiMod.methodSignature("VNRecognizeTextRequest", "setRegionOfInterest:", "instance")
      const rectEncoding = roiSig.parameters[0]
      if (rectEncoding) {
        setRegionOfInterest = platformMod.declareMethod({
          selector: "setRegionOfInterest:",
          parameters: [{ encoding: rectEncoding, type: CGRectStruct }]
        })
      }
    } catch {
      // Optional ROI binding
    }

    cachedBindings = {
      platform: platformMod,
      ffi: ffiMod,
      getBoundingBox,
      setRegionOfInterest,
      boundingBoxEncoding
    }
    return { bindings: cachedBindings }
  } catch (err: any) {
    return {
      bindings: null,
      reason: err?.message ? String(err.message) : String(err)
    }
  }
}

/**
 * Diagnostics helper to verify ObjC Runtime + FFI + Vision.framework on device.
 */
export async function probeNativeVisionCapabilities(
  requestPermission = true
): Promise<NativeVisionProbe> {
  const platformModule = Device.isMac ? "AppKit" : "UIKit"
  let objcGranted = false
  let cGranted = false

  try {
    if (requestPermission) {
      const grants = await Script.requestAccess(["objcRuntime", "cRuntime"])
      objcGranted = grants.includes("objcRuntime")
      cGranted = grants.includes("cRuntime")
      if (!objcGranted || !cGranted) {
        return {
          platformModule,
          objcGranted,
          cGranted,
          frameworkLoaded: false,
          currentRevision: null,
          boundingBoxEncoding: null,
          supportedLanguagesSample: [],
          error: "请在脚本权限中开启 objcRuntime 与 cRuntime"
        }
      }
    }

    const { bindings, reason } = await loadNativeBindings(false)
    if (!bindings) {
      return {
        platformModule,
        objcGranted,
        cGranted,
        frameworkLoaded: false,
        currentRevision: null,
        boundingBoxEncoding: null,
        supportedLanguagesSample: [],
        error: reason
      }
    }

    const { getClass, createObjectScope, objectOut } = bindings.platform
    const scope = createObjectScope()
    try {
      return scope.run(() => {
        const VNRecognizeTextRequest = getClass("VNRecognizeTextRequest")
        const currentRevision = Number(VNRecognizeTextRequest.send("currentRevision") ?? 3)
        const req = new VNRecognizeTextRequest()
        req.send("setRevision:", currentRevision)

        const errSlot = objectOut({ className: "NSError", ownership: "autoreleasing" })
        const langsArr = req.send("supportedRecognitionLanguagesAndReturnError:", errSlot)
        const langs = toJsArray(langsArr)
          .slice(0, 10)
          .filter((item) => item != null)
          .map((item) => String(item))

        return {
          platformModule,
          objcGranted: true,
          cGranted: true,
          frameworkLoaded: true,
          currentRevision,
          boundingBoxEncoding: bindings.boundingBoxEncoding,
          supportedLanguagesSample: langs
        }
      })
    } finally {
      scope.dispose()
    }
  } catch (err: any) {
    return {
      platformModule,
      objcGranted,
      cGranted,
      frameworkLoaded: false,
      currentRevision: null,
      boundingBoxEncoding: null,
      supportedLanguagesSample: [],
      error: err?.message ? String(err.message) : String(err)
    }
  }
}

/**
 * Sort Vision OCR lines into natural reading order: top-to-bottom, left-to-right.
 * Vision coordinates use bottom-left origin (larger y = higher on screen).
 */
function sortOcrLines(lines: OcrLine[]): OcrLine[] {
  return [...lines].sort((a, b) => {
    const aCenterY = a.boundingBox.y + a.boundingBox.height / 2
    const bCenterY = b.boundingBox.y + b.boundingBox.height / 2
    const rowTolerance = Math.max(a.boundingBox.height, b.boundingBox.height) * 0.55
    if (Math.abs(aCenterY - bCenterY) > rowTolerance) {
      return bCenterY - aCenterY
    }
    return a.boundingBox.x - b.boundingBox.x
  })
}

/**
 * Run native Apple Vision OCR directly through Objective-C Runtime + FFI:
 *   FFI.loadFramework("Vision")
 *   → VNRecognizeTextRequest (Revision 3 / iOS 18+ neural engine)
 *   → VNImageRequestHandler (initWithURL:options:)
 *   → performRequests:error:
 *   → VNRecognizedTextObservation + CGRect boundingBox via FFI struct
 */
function runObjCVisionOcrOnFile(
  bindings: NativeVisionBindings,
  filePath: string,
  options: NativeOcrOptions
): OcrResult {
  const start = Date.now()
  const { getClass, objectOut, createObjectScope } = bindings.platform
  const scope = createObjectScope()

  try {
    return scope.run(() => {
      const VNRecognizeTextRequest = getClass("VNRecognizeTextRequest")
      const VNImageRequestHandler = getClass("VNImageRequestHandler")
      const NSURL = getClass("NSURL")

      const request = new VNRecognizeTextRequest()

      // Target Revision 3 (latest Vision neural text recognition on iOS 16+/18+/26+)
      const currentRevision = Number(VNRecognizeTextRequest.send("currentRevision") ?? 3)
      const targetRevision = Math.min(currentRevision, 3)
      request.send("setRevision:", targetRevision)

      // 0 = VNRequestTextRecognitionLevelAccurate, 1 = VNRequestTextRecognitionLevelFast
      request.send("setRecognitionLevel:", options.level === "fast" ? 1 : 0)
      request.send("setUsesLanguageCorrection:", true)
      request.send("setMinimumTextHeight:", options.minimumTextHeight ?? 0.012)

      // Native iOS 16+/18+ auto language detection (not always exposed in high-level wrappers)
      try {
        request.send(
          "setAutomaticallyDetectsLanguage:",
          options.automaticallyDetectsLanguage ?? true
        )
      } catch {
        // Ignore on older OS revisions
      }

      const languages = options.languages ?? ["zh-Hans", "zh-Hant", "en-US"]
      request.send("setRecognitionLanguages:", languages)

      const customWords = options.customWords ?? CUSTOM_OCR_WORDS
      if (customWords.length > 0) {
        request.send("setCustomWords:", customWords)
      }

      if (options.regionOfInterest) {
        const roi = options.regionOfInterest
        if (bindings.setRegionOfInterest) {
          bindings.setRegionOfInterest(request, {
            origin: { x: roi.x, y: roi.y },
            size: { width: roi.width, height: roi.height }
          })
        } else {
          try {
            request.send("setRegionOfInterest:", {
              x: roi.x,
              y: roi.y,
              width: roi.width,
              height: roi.height
            })
          } catch {
            // Optional ROI
          }
        }
      }

      const fileURL = NSURL.send("fileURLWithPath:", filePath)
      if (!fileURL) {
        throw new Error(`无法创建 NSURL: ${filePath}`)
      }

      // Scripting's ObjC bridge requires direct initWith... calls after alloc(), not .send("init...")
      const handler = VNImageRequestHandler.alloc().initWithURL_options(fileURL, {})
      if (!handler) {
        throw new Error("VNImageRequestHandler 初始化失败")
      }

      const errorSlot = objectOut({ className: "NSError", ownership: "autoreleasing" })
      const ok = Boolean(handler.send("performRequests:error:", [request], errorSlot))
      if (!ok) {
        const nsErr = errorSlot.read()
        const desc = nsErr ? String(nsErr.send("localizedDescription")) : "未知 Vision 错误"
        throw new Error(`VNImageRequestHandler 执行失败: ${desc}`)
      }

      const results = toJsArray(request.send("results"))
      const rawLines: OcrLine[] = []

      for (const obs of results) {
        if (!obs) continue

        const candidates = toJsArray(obs.send("topCandidates:", 1))
        const top = candidates[0] ?? null
        if (!top) continue

        const text = String(top.send("string") ?? "").trim()
        if (!text) continue

        const confidence = Number(top.send("confidence") ?? 1)
        let box: OcrBoundingBox = { x: 0, y: 0, width: 0, height: 0 }

        if (bindings.getBoundingBox) {
          const rect = bindings.getBoundingBox(obs)
          if (rect?.origin && rect?.size) {
            box = {
              x: rect.origin.x,
              y: rect.origin.y,
              width: rect.size.width,
              height: rect.size.height
            }
          }
        } else {
          try {
            const rect = obs.send("boundingBox")
            if (rect && typeof rect.x === "number") {
              box = {
                x: rect.x,
                y: rect.y,
                width: rect.width,
                height: rect.height
              }
            }
          } catch {
            // Keep zero bounding box
          }
        }

        rawLines.push({ text, confidence, boundingBox: box })
      }

      const lines = sortOcrLines(rawLines)
      return {
        engine: "native-objc-ffi",
        revision: targetRevision,
        elapsedMs: Date.now() - start,
        fullText: lines.map((l) => l.text).join("\n"),
        lines
      }
    })
  } finally {
    scope.dispose()
  }
}

/**
 * Fallback to Scripting's built-in Vision.recognizeText when ObjC/FFI is unavailable
 * (for example, in restricted extension contexts or when runtime permission is declined).
 */
async function runBuiltinVisionFallback(
  image: UIImage,
  options: NativeOcrOptions,
  fallbackReason: string
): Promise<OcrResult> {
  const start = Date.now()
  const res = await Vision.recognizeText(image, {
    recognitionLevel: options.level ?? "accurate",
    recognitionLanguages: options.languages ?? ["zh-Hans", "zh-Hant", "en-US"],
    usesLanguageCorrection: true,
    minimumTextHeight: options.minimumTextHeight ?? 0.015,
    customWords: options.customWords ?? CUSTOM_OCR_WORDS
  })

  const lines = sortOcrLines(
    res.candidates
      .map((c) => ({
        text: c.content.trim(),
        confidence: c.confidence,
        boundingBox: c.boundingBox
      }))
      .filter((l) => l.text.length > 0)
  )

  return {
    engine: "builtin-vision",
    revision: null,
    elapsedMs: Date.now() - start,
    fullText: lines.map((l) => l.text).join("\n") || res.text,
    lines,
    fallbackReason
  }
}

/**
 * Recognize text from a local image file path using native ObjC Runtime + FFI Vision OCR first.
 */
export async function recognizeImageFile(
  filePath: string,
  options: NativeOcrOptions = {}
): Promise<OcrResult> {
  const requestPermission = options.requestPermission ?? true
  const { bindings, reason } = await loadNativeBindings(requestPermission)

  if (bindings) {
    try {
      return runObjCVisionOcrOnFile(bindings, filePath, options)
    } catch (err: any) {
      const errMsg = err?.message ? String(err.message) : String(err)
      const img = UIImage.fromFile(filePath)
      if (!img) throw err
      return runBuiltinVisionFallback(img, options, errMsg)
    }
  }

  const img = UIImage.fromFile(filePath)
  if (!img) {
    throw new Error(`无法读取图片文件: ${filePath}`)
  }
  return runBuiltinVisionFallback(img, options, reason ?? "ObjC/FFI 不可用")
}

/**
 * Recognize text from an in-memory UIImage by staging a temporary JPEG file
 * for zero-copy NSURL loading into VNImageRequestHandler.
 */
export async function recognizeUIImage(
  image: UIImage,
  options: NativeOcrOptions = {}
): Promise<OcrResult> {
  const requestPermission = options.requestPermission ?? true
  const { bindings, reason } = await loadNativeBindings(requestPermission)

  if (bindings) {
    const tmpPath = Path.join(
      FileManager.temporaryDirectory,
      `liteledger_ocr_${Date.now()}_${Math.floor(Math.random() * 10000)}.jpg`
    )
    try {
      const jpegData = image.toJPEGData(0.92)
      if (!jpegData) {
        throw new Error("UIImage 转 JPEG 失败")
      }
      await FileManager.writeAsData(tmpPath, jpegData)
      return runObjCVisionOcrOnFile(bindings, tmpPath, options)
    } catch (err: any) {
      const errMsg = err?.message ? String(err.message) : String(err)
      return runBuiltinVisionFallback(image, options, errMsg)
    } finally {
      try {
        if (FileManager.existsSync(tmpPath)) {
          FileManager.removeSync(tmpPath)
        }
      } catch {
        // Ignore cleanup failure
      }
    }
  }

  return runBuiltinVisionFallback(image, options, reason ?? "ObjC/FFI 不可用")
}
