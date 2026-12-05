// The one import path for the unified UI library: `import { Button } from '@/components/system'`.
// Preview of everything here: /dev/system (dev only).
export { Button } from './Button/Button';
export type { ButtonProps, ButtonIntent, ButtonSize, ButtonShape, Minimize, ButtonTone, ButtonIconSize } from './Button/Button';
export { Badge } from './Badge/Badge';
export { SaveBadge } from './Badge/SaveBadge';
export type { SaveBadgeProps, SaveBadgeState } from './Badge/SaveBadge';
export type { BadgeProps, BadgeType, BadgeColor, BadgeSize } from './Badge/Badge';
export { Field } from './Field/Field';
export type { FieldProps } from './Field/Field';
export { Input } from './Input/Input';
export type { InputProps } from './Input/Input';
export { UrlFields } from './Input/UrlFields';
export type { UrlFieldsProps } from './Input/UrlFields';
export { Textarea } from './Textarea/Textarea';
export type { TextareaProps } from './Textarea/Textarea';
export { MessageComposer } from './Composer/MessageComposer';
export type { MessageComposerProps } from './Composer/MessageComposer';
export { EmojiPicker } from './Composer/EmojiPicker';
export { PhonePreview } from './Composer/PhonePreview';
export type { PhonePreviewProps, PhonePreviewMessage } from './Composer/PhonePreview';
export type { EmojiPickerProps } from './Composer/EmojiPicker';
export type { TextToken } from './Composer/TokenText';
export { normalizeUrl } from './Composer/messageFormat';
export type { MessageCapabilities } from './Composer/messageFormat';
export { Checkbox, Radio, Toggle } from './Choice/Choice';
export { ColorSwatches } from './Choice/ColorSwatches';
export type { ColorSwatchesProps } from './Choice/ColorSwatches';
export type { CheckboxProps, RadioProps, ToggleProps, ChoiceSize } from './Choice/Choice';
export { Tabs } from './Tabs/Tabs';
export type { TabsProps, TabItem } from './Tabs/Tabs';
export { Avatar, AvatarGroup, initialsOf } from './Avatar/Avatar';
export type { AvatarProps, AvatarGroupProps, AvatarSize } from './Avatar/Avatar';
export { Alert } from './Alert/Alert';
export type { AlertProps, AlertColor } from './Alert/Alert';
export { Breadcrumb, Pagination, ProgressSteps } from './Navigation/Navigation';
export type { BreadcrumbProps, Crumb, PaginationProps, ProgressStepsProps, Step } from './Navigation/Navigation';
export { ButtonGroup, Toolbar, AppWindow, PanelCard, PanelGrid, PanelStack, Sidebar, PageSection } from './Layout/Layout';
export type { ToolbarProps, AppWindowProps, AppLayer, PanelCardProps, PanelTone, SidebarGroup, SidebarItem, PageSectionProps } from './Layout/Layout';
export { Modal, Dialog, Sheet, CardStack, CloseIsland } from './Overlay/Overlay';
export type { ModalProps, DialogProps, SheetProps, StackPanel, CardStackProps, PanelHeight } from './Overlay/Overlay';
export { Surface, Island, BlurBand, FooterBand, Section, Pill, TitleDisc, TitleIsland } from './Layer/Layer';
export type { TitleIslandProps, TitleCrumb } from './Layer/Layer';
export { FilterIsland } from './Layer/FilterIsland';
export type { FilterIslandProps, FilterIslandChoices } from './Layer/FilterIsland';
export { ViewIsland, NavigationIsland, WindowOptionsIsland } from './Layer/ControlIslands';
export type { ViewIslandProps, NavigationIslandProps, WindowOptionsIslandProps } from './Layer/ControlIslands';
export type { LayerLevel, SurfaceProps } from './Layer/Layer';
export { Menu, Popover, Select, Tooltip } from './Menu/Menu';
export type { MenuItem, MenuGroup, MenuProps, PopoverProps, SelectOption, SelectProps, TooltipProps } from './Menu/Menu';
export { toast, Toaster, ToastPill, Banner, EmptyState, Skeleton, SkeletonRow, SkeletonCard, Spinner, ProgressBar, ProgressRing, TypingIndicator } from './Feedback/Feedback';
export type { BannerProps, BannerTone, EmptyStateProps, ProgressBarProps } from './Feedback/Feedback';
export { StatusPill, AiBadge, Spark, FactChip, StatCard, Table, Th, Td, Tr, CellText } from './Display/Display';
export type { Status } from './Display/Display';
export { SearchField, Slider } from './Input/SearchField';
export type { SearchFieldProps, SliderProps } from './Input/SearchField';
// The app panel that unfolds out of the control that opened it (products, data connect, handbook,
// team): layers Unfold, unchanged, plus hug / fill sizing and an optional scroll.
export { AppPanel } from './AppPanel/AppPanel';
export type { AppPanelProps, AppPanelWidth } from './AppPanel/AppPanel';
export { APP_PANEL_WIDTH } from './AppPanel/AppPanel';
// Motion: one set of presets every component uses (built on the layers springs).
export { Presence, Collapse, Swap, motionPreset, useMotionPreset, SPRING, DURATION, EASE_OUT, SlideSwap, AutoWidth, useDirection, slideVariants, SLIDE_PX } from './motion';
export type { MotionPreset, MotionSide, PresenceProps, MotionDirection } from './motion';
export { Stagger, STAGGER, STAGGER_UNFOLD } from './motion';
export { MANDATE_BUILD, MANDATE_BUILD_TOTAL_MS, ATTENTION_PULSE, SIDE_NAV, WAITING_PULSE, DEMO_POINTER, CHAPTER_SWAP, PRESENTATION } from './motion';
export type { StaggerProps } from './motion';
// A panel opened inside an app lays over it while the app steps back (App Store, Contact Center).
export { Layover, LayerPanel, LAYOVER } from './Layover/Layover';
export type { LayoverProps, LayoverDepth, LayerSpec, LayerPanelProps } from './Layover/Layover';
// One item of a list opened in place: its card glides up, its details slide down from under it.
export { Spotlight } from './Spotlight/Spotlight';
export type { SpotlightProps } from './Spotlight/Spotlight';
// The app window (appModal with a typed API): what every app opens in.
export { AppWindowBody } from './AppWindow/AppWindowBody';
export type { AppWindowBodyProps } from './AppWindow/AppWindowBody';
export { AppWindowSplit } from './AppWindow/AppWindowSplit';
export type { AppWindowSplitProps } from './AppWindow/AppWindowSplit';
export { AppFullscreen } from './AppWindow/AppFullscreen';
export type { AppFullscreenProps } from './AppWindow/AppFullscreen';
export { AppToolbar, AppToolbarFrame, WINDOW_TITLE_TINT, ToolbarIsland, ToolbarIconButton, ToolbarButton } from './AppToolbar/AppToolbar';
export type { AppToolbarProps, AppToolbarSpacing } from './AppToolbar/AppToolbar';
export { AppBottomBar, placeIslands, DEFAULT_PLACEMENT, APP_BOTTOM_BAR_HEIGHT } from './AppToolbar/placement';
export type { PlacedIsland, IslandKind, DesktopSpot, PhoneSpot, AppLayout } from './AppToolbar/placement';
export { useIsPhone, useScreenLayout, useAppLayout, PHONE_MAX_WIDTH, AppLayoutContext } from './responsive';
export type { ScreenLayout } from './responsive';
// The changing row of islands in an app's header: arrivals grow in, leavers fade, keepers slide.
export { HeaderGroup } from './Header/Header';
export type { HeaderGroupProps } from './Header/Header';
// Values, filters and choices (ui-v2 Chip, TagChip), and the tray clusters of them sit in.
export { Chip, ChipTray } from './Chip/Chip';
export type { ChipProps, ChipTone, ChipSize } from './Chip/Chip';
// Click to copy, with the "Copied" hint (ui-v2 Copyable, unchanged: it already seals secrets for Assistant).
export { Copyable, copyToClipboard } from '@/components/ui-v2/Copyable/Copyable';
// Controls by permission level: hidden or disabled-with-a-reason for people without access.
// The website's table: glass header pill with chip column names, each record its own white card.
export { RowTable, RowTableHeader, RowTableHeaderCell, RowTableBody, RowTableRow, RowTableCell, RowTablePill } from './RowTable/RowTable';
export type { RowTableProps, RowTableHeaderCellProps, RowTableBodyProps, RowTableRowProps, SortDirection } from './RowTable/RowTable';
// Menus: ActionMenu (the full one: sections, drill-down, search, checkable) and MenuPanel (a list drawn in place).
export { ActionMenu } from './Menu/ActionMenu';
export type { ActionMenuItem, ActionMenuSection, ActionMenuProps } from './Menu/ActionMenu';
export { FloatingLayer } from './Menu/FloatingLayer';
export { MenuPanel } from './Menu/MenuPanel';
export type { MenuPanelItem, MenuPanelProps } from './Menu/MenuPanel';
// Layered skeletons and the skeleton-to-content swap.
export { SkeletonPills, SkeletonFields, SkeletonSection, SkeletonPanel, Loadable } from './Feedback/Skeletons';
// From the Customer Center rebuild: drag-to-reorder lists, in-place editing, sparklines, preview strips.
export { SortableList, SortableItem, SortableHandle } from './Sortable/Sortable';
export type { SortableActivator, SortableListProps, SortableItemProps, SortableHandleProps } from './Sortable/Sortable';
export { useDraggable, useDropTarget, useReorder, useDragState, dragItemProps, dropTargetProps } from './DragDrop/DragDrop';
export type { DragItem, DraggableOptions, DropTargetOptions, ReorderOptions } from './DragDrop/DragDrop';
export { InlineEdit } from './InlineEdit/InlineEdit';
export type { InlineEditProps } from './InlineEdit/InlineEdit';
export { Sparkline } from './Sparkline/Sparkline';
export { BarChart, BarList, ChartLegend, SERIES_COLORS } from './Chart/Chart';
export { FigureRow } from './Chart/FigureRow';
export type { FigureRowProps } from './Chart/FigureRow';
export type { BarChartProps, BarListProps, BarListItem, BarPoint, ChartSeries } from './Chart/Chart';
export type { SparklineProps, SparklineTone } from './Sparkline/Sparkline';
export { PreviewStrip, PREVIEW_TILE_SIZE, PREVIEW_TILE_GAP } from './PreviewStrip/PreviewStrip';
export type { PreviewStripProps } from './PreviewStrip/PreviewStrip';
// Dates: Calendar (single or range), DatePicker field, DateRangePicker with presets and times, period selects.
export { Calendar, DatePicker, DateRangePicker, DatePeriodSelects, PeriodSelect, DEFAULT_DATE_RANGE_PRESETS } from './DatePicker/DatePicker';
export type { CalendarProps, CalendarRange, CalendarLook, DatePickerProps, DateRangePickerProps, DateRangeValue, DateRangePreset, DatePeriodSelectsProps, PeriodSelectProps } from './DatePicker/DatePicker';
// The app header's team: faces on a header island, the team panel unfolding from it.
// A card in a list that opens into its panel in place: the card rises, the panel slides down from behind it.
export { CardDrawer } from './CardDrawer/CardDrawer';
export type { CardDrawerProps } from './CardDrawer/CardDrawer';
// How every panel with scrolling content scrolls: the container is the box, the scroll runs edge to edge inside it (vertical or horizontal).
export { ScrollContainer } from './ScrollContainer/ScrollContainer';
export type { ScrollContainerProps, ScrollDirection, ScrollSpace } from './ScrollContainer/ScrollContainer';
export { Panel, Confirm } from './Panel/Panel';
export type { PanelProps, PanelForm, PanelPhoneForm, PanelSize, ConfirmProps } from './Panel/Panel';
export { TaskCard, TaskCardList } from './TaskCard/TaskCard';
export type { TaskCardProps, TaskPerson, TaskPriorityTone, TaskStatusTone } from './TaskCard/TaskCard';
export { SectionCard } from './Layout/Layout';
export type { SectionCardProps } from './Layout/Layout';
export { FieldGroup, FieldRow, FieldList, FieldAction, FieldRowLayoutContext, ListRow, RowList, NotificationItem, Timeline } from './Rows/Rows';
export type { FieldRowProps, FieldRowKind, FieldRowLayout, FieldListProps, FieldActionProps, ListRowProps, RowListGroup, NotificationItemProps, TimelineItem, TimelineGroup, TimelineTone } from './Rows/Rows';
export { StateBlock, SaveBar } from './States/States';
export type { StateBlockProps, StateKind, StateSize, SaveBarProps } from './States/States';
export { DataView, SelectionDock } from './DataView/DataView';
export type { DataViewProps, SelectionDockProps } from './DataView/DataView';
export { FilterPanel, FilterSection, ChipOptions, AppliedFilters } from './Filters/FilterPanel';
export type { FilterPanelProps, ChipOption, AppliedFilter } from './Filters/FilterPanel';
export { StatTile, StatGrid, StatStrip, AppIcon, TileCard, TileGrid } from './Tiles/Tiles';
export type { StatTileProps, StatStripItem, StatTone, AppIconProps, AppIconSize, TileCardProps } from './Tiles/Tiles';
export { IdentityIsland, IdentityIslandSkeleton } from './Layer/IdentityIsland';
export { Carousel } from './Carousel/Carousel';
export { CodeBlock } from './Code/CodeBlock';
export type { CodeBlockProps, CodeLanguage } from './Code/CodeBlock';
export { ColorPicker } from './Choice/ColorPicker';
export type { ColorPickerProps } from './Choice/ColorPicker';
export type { CarouselProps, CarouselItemSize } from './Carousel/Carousel';
export type { IdentityIslandProps } from './Layer/IdentityIsland';
export { MediaFrame } from './Tiles/MediaFrame';
export type { MediaFrameProps } from './Tiles/MediaFrame';
export { DropZone, FileTile, FileList, formatBytes } from './Upload/Upload';
export type { DropZoneProps, FileTileProps } from './Upload/Upload';
export { SettingsLayout, SideColumn } from './Settings/SettingsLayout';
export { SettingsPanel } from './Settings/SettingsPanel';
export type { SettingsPanelProps } from './Settings/SettingsPanel';
export type { SettingsLayoutProps, SideColumnProps } from './Settings/SettingsLayout';
export { Expand, useExpand, ExpandDriver } from './Expand/Expand';
export type { ExpandOptions, ExpandProps } from './Expand/Expand';
export { MorphHandoff, useRecordMorph, useTakeMorph } from './Expand/MorphHandoff';
export type { MorphSnapshot } from './Expand/MorphHandoff';
export { AnchoredReveal } from './Expand/AnchoredReveal';
export type { AnchoredRevealProps } from './Expand/AnchoredReveal';

export { Help } from './Help/Help';
export { CardHeads, CardTitle, headBand, useCardHeads } from './CardHeads/CardHeads';
export type { CardHeadStyle } from './CardHeads/CardHeads';
export type { HelpProps } from './Help/Help';
export { Branch, TreeGuides } from './Branch/Branch';
export type { TreeGuidesProps } from './Branch/Branch';
export type { BranchProps } from './Branch/Branch';

// ── Foundations (2026-11-26): surface context, layout primitives, scroll owner + chrome clearance ──
export { SurfaceContext, SurfaceProvider, SurfaceScope, useSurface, nextLevel, invertedAttr, SURFACE_FILL, SURFACE_CLASS, LEVEL_ROLE } from './foundations/surface';
export type { SurfaceLevel, SurfaceValue, SurfaceScopeProps, SurfaceRole } from './foundations/surface';
export { Stack, Inline, Grid, Box, SPACE_PX } from './foundations/layout';
export type { Space, Align, Justify, StackProps, InlineProps, GridProps, BoxProps } from './foundations/layout';
export { ScrollOwnerContext, ScrollOwner, useScrollOwner, chromeVars, CHROME_TOP, CHROME_BOTTOM } from './foundations/scroll';
// ── Vocabulary + contracts ──
export { toTone, deprecated, TONE_ALIASES } from './vocabulary';
export type { Tone, Size, Width } from './vocabulary';
export { defineContract } from './contract';
export type { ComponentContract, Category, Placement } from './contract';
// ── One layer stack (2026-11-26): z scale, Escape/outside/focus/scroll for every overlay ──
export { useLayer, LayerScope, LayerStackProvider, useLayerStackIds, LayerStackStore } from './Layers/LayerStack';
export type { LayerOptions, LayerHandle, LayerKind, DismissReason } from './Layers/LayerStack';
export { Z, layerZ } from './Layers/z';
export { LayerMirror, useLayerMirror } from './Layers/LayerMirror';
export { usePublishChrome, chromeTop, chromeBottom, chromeRootOf, CHROME_VAR } from './Layers/chrome';
export { AutoHeight, MOTION, DIM, EASE_IN } from './motion';
// ── Action island (2026-11-26): floating action/Save-Discard island and its panel-edge slot ──
export { ActionIsland, IslandLabel, SaveDiscard, useIslandSlot, IslandPortal } from './ActionIsland/ActionIsland';
export type { ActionIslandProps, ActionIslandVariant, SaveDiscardProps } from './ActionIsland/ActionIsland';
export type { IslandProps, IslandSize, IslandPad, IslandSpace, TitleDiscProps } from './Layer/Layer';
export type { ToolbarIconButtonProps, ToolbarButtonProps } from './AppToolbar/AppToolbar';
// ── Text (2026-11-26) and the single chip group ──
export { Text, Heading, textClass } from './Text/Text';
export type { TextProps, HeadingProps, TextSize, HeadingSize, TextWeight, TextTone } from './Text/Text';
export { ChoiceChips } from './Chip/ChoiceChips';
export type { ChoiceChipsProps, ChoiceChipOption } from './Chip/ChoiceChips';
export type { ChipVariant } from './Chip/Chip';
// ── Rows and panels promoted from candidates (2026-11-26) ──
export { Row, RowButton, AddNewRow, IconDisc, KeyValue, GroupLabel, FieldListContext } from './Rows/Rows';
export type { RowProps, RowButtonProps, RowContentProps, AddNewRowProps, IconDiscProps, KeyValueProps, GroupLabelProps, FieldListVariant, FieldListContextValue } from './Rows/Rows';
export { GroupTray } from './Layout/GroupTray';
export type { GroupTrayProps } from './Layout/GroupTray';
export { FoldingCard } from './Layout/Layout';
export type { FoldingCardProps } from './Layout/Layout';
// ── Labels, states, progress, data (2026-11-26) ──
export { HeroIcons } from './Hero/HeroIcons';
export type { HeroIconsProps, HeroIconsItem } from './Hero/HeroIcons';
export { Note } from './Feedback/Note';
export type { NoteProps, NoteTone } from './Feedback/Note';
export { SkeletonRows } from './States/Skeleton';
export type { SkeletonRowsProps, SkeletonRowProps, SkeletonCardProps, SkeletonRowVariant, SkeletonCardVariant } from './States/Skeleton';
export { BADGE_TONE_COLOR } from './Badge/Badge';
export type { BadgeVariant } from './Badge/Badge';
export type { AlertVariant } from './Alert/Alert';
export type { StatusPillProps } from './Display/Display';
export type { StateVariant, StateFrame } from './States/States';
export type { RowTableInset, RowTableDensity } from './RowTable/RowTable';
export { PanelGridItem } from './Layout/Layout';
export type { PanelGridItemProps } from './Layout/Layout';
export type { SelectSingleProps, SelectMultipleProps } from './Menu/Menu';
export { ChatThread } from './Composer/ChatThread';
export type { ChatThreadProps, ChatThreadMessage } from './Composer/ChatThread';
export { SideNav, SideNavAction } from './Navigation/SideNav';
export type { SideNavItem, SideNavProps } from './Navigation/SideNav';
export { StepTrail } from './Navigation/StepTrail';
export type { StepTrailStep, StepTrailState } from './Navigation/StepTrail';
