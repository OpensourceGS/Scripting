import {
  Button,
  Circle,
  Color,
  Form,
  Group,
  HStack,
  Image,
  Label,
  LazyVGrid,
  List,
  NavigationStack,
  Picker,
  Section,
  Spacer,
  Text,
  TextField,
  VStack,
  useState
} from "scripting"
import {
  canDeleteCategory,
  CATEGORY_COLOR_CHOICES,
  CATEGORY_ICON_CHOICES,
  deleteCategory,
  getCategoriesByType,
  resetDefaultCategories,
  upsertCategory
} from "../categories"
import { LedgerHaptics } from "../haptics"
import { CategoryDef, CategoryId, TransactionType } from "../types"

interface CategoryEditorDraft {
  id?: CategoryId
  type: TransactionType
  name: string
  icon: string
  color: Color
  keywordsText: string
}

const SIX_COL_GRID = Array.from({ length: 6 }, () => ({
  size: { type: "flexible" as const },
  spacing: 10
}))

function CategoryEditorSheet({
  draft,
  onCancel,
  onSave
}: {
  draft: CategoryEditorDraft
  onCancel: () => void
  onSave: (saved: CategoryDef) => void
}) {
  const [name, setName] = useState(draft.name)
  const [icon, setIcon] = useState(draft.icon)
  const [color, setColor] = useState<Color>(draft.color)
  const [keywordsText, setKeywordsText] = useState(draft.keywordsText)

  const canSave = name.trim().length > 0

  const handleSave = () => {
    if (!canSave) return
    const keywords = keywordsText
      .split(/[,，、\s]+/)
      .map((s) => s.trim())
      .filter(Boolean)
    const saved = upsertCategory({
      id: draft.id,
      type: draft.type,
      name: name.trim(),
      icon,
      color,
      keywords
    })
    LedgerHaptics.saved()
    onSave(saved)
  }

  return (
    <NavigationStack>
      <Form
        navigationTitle={draft.id ? "编辑分类" : "新建分类"}
        navigationBarTitleDisplayMode="inline"
        toolbar={{
          cancellationAction: <Button title="取消" action={onCancel} />,
          confirmationAction: (
            <Button
              title="保存"
              fontWeight="semibold"
              disabled={!canSave}
              action={handleSave}
            />
          )
        }}
      >
        {/* Live Preview */}
        <Section>
          <HStack spacing={14} alignment="center" padding={{ vertical: 6 }}>
            <Image
              systemName={icon}
              font={22}
              foregroundStyle="#FFFFFF"
              frame={{ width: 52, height: 52 }}
              background={{ style: color, shape: "circle" }}
              shadow={{ color: "rgba(0,0,0,0.14)", radius: 6, y: 2 }}
            />
            <VStack alignment="leading" spacing={4}>
              <Text font={17} fontWeight="semibold" foregroundStyle="label">
                {name.trim() || "未命名分类"}
              </Text>
              <Text font={12} foregroundStyle="secondaryLabel">
                {draft.type === "income" ? "收入分类" : "支出分类"} · 选定图标与配色实时预览
              </Text>
            </VStack>
            <Spacer />
          </HStack>
        </Section>

        {/* Name & Keywords */}
        <Section header={<Text>名称与自动识别</Text>}>
          <HStack>
            <Text
              font={14}
              foregroundStyle="secondaryLabel"
              frame={{ width: 56, alignment: "leading" }}
            >
              名称
            </Text>
            <TextField
              title="2～6 个字更美观，如 宠物 / 咖啡"
              value={name}
              onChanged={setName}
              font={14}
            />
          </HStack>
          <HStack>
            <Text
              font={14}
              foregroundStyle="secondaryLabel"
              frame={{ width: 56, alignment: "leading" }}
            >
              关键词
            </Text>
            <TextField
              title="逗号分隔，如 猫粮, 驱虫（可选）"
              value={keywordsText}
              onChanged={setKeywordsText}
              font={14}
            />
          </HStack>
        </Section>

        {/* Color Swatches */}
        <Section header={<Text>颜色</Text>}>
          <LazyVGrid columns={SIX_COL_GRID} spacing={12} padding={{ vertical: 6 }}>
            {CATEGORY_COLOR_CHOICES.map((c) => {
              const selected = color.toLowerCase() === c.toLowerCase()
              return (
                <Button
                  key={c}
                  buttonStyle="plain"
                  action={() => {
                    LedgerHaptics.tap()
                    setColor(c)
                  }}
                >
                  <Circle
                    fill={c}
                    frame={{ width: 34, height: 34 }}
                    overlay={
                      selected ? (
                        <Image
                          systemName="checkmark"
                          font={14}
                          fontWeight="bold"
                          foregroundStyle="#FFFFFF"
                        />
                      ) : undefined
                    }
                    scaleEffect={selected ? 1.1 : 1}
                    animation={{
                      animation: Animation.spring({ response: 0.28, dampingFraction: 0.72 }),
                      value: selected
                    }}
                  />
                </Button>
              )
            })}
          </LazyVGrid>
        </Section>

        {/* Icon Picker */}
        <Section header={<Text>图标</Text>}>
          <LazyVGrid columns={SIX_COL_GRID} spacing={12} padding={{ vertical: 6 }}>
            {CATEGORY_ICON_CHOICES.map((sym) => {
              const selected = icon === sym
              return (
                <Button
                  key={sym}
                  buttonStyle="plain"
                  action={() => {
                    LedgerHaptics.tap()
                    setIcon(sym)
                  }}
                >
                  <Image
                    systemName={sym}
                    font={17}
                    foregroundStyle={selected ? "#FFFFFF" : "label"}
                    frame={{ width: 40, height: 40 }}
                    background={{
                      style: selected ? color : "tertiarySystemFill",
                      shape: "circle"
                    }}
                    scaleEffect={selected ? 1.08 : 1}
                    animation={{
                      animation: Animation.spring({ response: 0.28, dampingFraction: 0.72 }),
                      value: selected
                    }}
                  />
                </Button>
              )
            })}
          </LazyVGrid>
        </Section>
      </Form>
    </NavigationStack>
  )
}

interface CategoryManagerSheetProps {
  initialType?: TransactionType
  onClose?: () => void
  onChanged?: (newlyCreatedId?: CategoryId) => void
}

export function CategoryManagerSheet({
  initialType = "expense",
  onClose = () => {},
  onChanged = () => {}
}: CategoryManagerSheetProps) {
  const [activeType, setActiveType] = useState<TransactionType>(initialType)
  const [version, setVersion] = useState(0)
  const [editorDraft, setEditorDraft] = useState<CategoryEditorDraft | null>(null)

  const list = getCategoriesByType(activeType)
  void version

  const openAdd = () => {
    LedgerHaptics.tap()
    setEditorDraft({
      type: activeType,
      name: "",
      icon: activeType === "income" ? "banknote.fill" : "tag.fill",
      color: activeType === "income" ? "#34C759" : "#0A84FF",
      keywordsText: ""
    })
  }

  const openEdit = (cat: CategoryDef) => {
    LedgerHaptics.tap()
    setEditorDraft({
      id: cat.id,
      type: cat.type,
      name: cat.name,
      icon: cat.icon,
      color: cat.color,
      keywordsText: cat.keywords.join(", ")
    })
  }

  const handleDelete = (cat: CategoryDef) => {
    if (!canDeleteCategory(cat.id)) return
    LedgerHaptics.tap()
    const ok = deleteCategory(cat.id)
    if (ok) {
      setVersion((v) => v + 1)
      onChanged()
    }
  }

  const handleResetDefaults = async () => {
    const confirmed = await Dialog.confirm({
      title: "恢复默认分类",
      message: "将重置所有自定义名称、图标与新增分类，已有账单数据不会被删除。",
      confirmLabel: "恢复默认",
      cancelLabel: "取消"
    })
    if (!confirmed) return
    resetDefaultCategories()
    LedgerHaptics.saved()
    setVersion((v) => v + 1)
    onChanged()
  }

  return (
    <NavigationStack>
      <List
        listStyle="insetGroup"
        navigationTitle="管理分类"
        navigationBarTitleDisplayMode="inline"
        toolbar={{
          topBarLeading: <Button title="完成" fontWeight="semibold" action={onClose} />,
          principal: (
            <Picker
              title="分类类型"
              value={activeType}
              onChanged={(v: string) => {
                LedgerHaptics.tap()
                setActiveType(v as TransactionType)
              }}
              pickerStyle="segmented"
              frame={{ width: 148 }}
            >
              <Text tag="expense">支出</Text>
              <Text tag="income">收入</Text>
            </Picker>
          ),
          topBarTrailing: (
            <Button action={openAdd} buttonStyle="plain">
              <Image systemName="plus" font={16} fontWeight="semibold" foregroundStyle="label" />
            </Button>
          )
        }}
        sheet={{
          isPresented: editorDraft !== null,
          onChanged: (v) => {
            if (!v) setEditorDraft(null)
          },
          content: editorDraft ? (
            <CategoryEditorSheet
              draft={editorDraft}
              onCancel={() => setEditorDraft(null)}
              onSave={(saved) => {
                const createdId = editorDraft.id ? undefined : saved.id
                setEditorDraft(null)
                setVersion((v) => v + 1)
                onChanged(createdId)
              }}
            />
          ) : (
            <VStack />
          )
        }}
      >
        <Section
          header={
            <HStack textCase={null}>
              <Text>{activeType === "income" ? "收入分类" : "支出分类"}</Text>
              <Spacer />
              <Text font={11} foregroundStyle="tertiaryLabel">
                点击编辑 · 左滑删除
              </Text>
            </HStack>
          }
        >
          {list.map((cat) => {
            const deletable = canDeleteCategory(cat.id)
            const kwPreview =
              cat.keywords.length > 0
                ? cat.keywords.slice(0, 5).join("、") + (cat.keywords.length > 5 ? "…" : "")
                : "点击配置关键词、图标或颜色"
            return (
              <Button
                key={cat.id}
                buttonStyle="plain"
                action={() => openEdit(cat)}
                listRowInsets={{ top: 10, leading: 14, bottom: 10, trailing: 14 }}
                trailingSwipeActions={{
                  allowsFullSwipe: false,
                  actions: deletable
                    ? [
                        <Button
                          role="destructive"
                          action={() => handleDelete(cat)}
                        >
                          <Label title="删除" systemImage="trash" />
                        </Button>,
                        <Button
                          tint="systemBlue"
                          action={() => openEdit(cat)}
                        >
                          <Label title="编辑" systemImage="pencil" />
                        </Button>
                      ]
                    : [
                        <Button
                          tint="systemBlue"
                          action={() => openEdit(cat)}
                        >
                          <Label title="编辑" systemImage="pencil" />
                        </Button>
                      ]
                }}
                contextMenu={{
                  menuItems: (
                    <Group>
                      <Button
                        title="编辑分类"
                        systemImage="pencil"
                        action={() => openEdit(cat)}
                      />
                      {deletable ? (
                        <Button
                          title="删除分类"
                          systemImage="trash"
                          role="destructive"
                          action={() => handleDelete(cat)}
                        />
                      ) : null}
                    </Group>
                  )
                }}
              >
                <HStack spacing={12} alignment="center">
                  <Image
                    systemName={cat.icon}
                    font={15}
                    foregroundStyle="#FFFFFF"
                    frame={{ width: 34, height: 34 }}
                    background={{ style: cat.color, shape: "circle" }}
                  />
                  <VStack alignment="leading" spacing={2}>
                    <Text font={15} fontWeight="medium" foregroundStyle="label">
                      {cat.name}
                    </Text>
                    <Text font={11} foregroundStyle="tertiaryLabel" lineLimit={1}>
                      {kwPreview}
                    </Text>
                  </VStack>
                  <Spacer />
                  <Image
                    systemName="chevron.right"
                    font={12}
                    fontWeight="semibold"
                    foregroundStyle="tertiaryLabel"
                  />
                </HStack>
              </Button>
            )
          })}
        </Section>

        <Section>
          <Button
            title="新增分类"
            systemImage="plus.circle"
            action={openAdd}
          />
          <Button
            title="恢复默认分类"
            role="destructive"
            action={() => void handleResetDefaults()}
          />
        </Section>
      </List>
    </NavigationStack>
  )
}

export default CategoryManagerSheet
