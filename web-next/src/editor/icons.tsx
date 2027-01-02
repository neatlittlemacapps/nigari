// The editor's icons: stroke drawings in currentColor, so they take the text
// colour of where they stand, at the menu icon size. One icon per function
// (the menu-icons rule of web/, spec 010): no two commands share one.

type P = { children: React.ReactNode };

function Icon({ children }: P) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-button-icon-size-md">
      {children}
    </svg>
  );
}

function Letters({ text }: { text: string }) {
  return (
    <span aria-hidden="true" className="font-mono text-xs font-button">
      {text}
    </span>
  );
}

export const ChevronRight = () => (
  <Icon>
    <path d="M9 6l6 6-6 6" />
  </Icon>
);
export const ChevronDown = () => (
  <Icon>
    <path d="M6 9l6 6 6-6" />
  </Icon>
);
export const ChevronLeft = () => (
  <Icon>
    <path d="M15 18l-6-6 6-6" />
  </Icon>
);
export const Plus = () => (
  <Icon>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);
export const Text = () => (
  <Icon>
    <path d="M4 7V5h16v2M9 19h6M12 5v14" />
  </Icon>
);
export const Heading1 = () => <Letters text="H1" />;
export const Heading2 = () => <Letters text="H2" />;
export const Heading3 = () => <Letters text="H3" />;
export const Bullets = () => (
  <Icon>
    <path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />
  </Icon>
);
export const Numbers = () => (
  <Icon>
    <path d="M10 6h10M10 12h10M10 18h10M4 4v4M3 18h3l-3 2h3" />
  </Icon>
);
export const Todo = () => (
  <Icon>
    <rect x="3" y="5" width="6" height="6" rx="1" />
    <path d="M4 16l2 2 3-4M13 8h8M13 16h8" />
  </Icon>
);
export const ToggleIcon = () => (
  <Icon>
    <path d="M4 6l4 3-4 3zM12 9h8M8 17h12" />
  </Icon>
);
export const Quote = () => (
  <Icon>
    <path d="M6 7h4v4c0 3-2 5-4 6M14 7h4v4c0 3-2 5-4 6" />
  </Icon>
);
export const Code = () => (
  <Icon>
    <path d="M8 8l-4 4 4 4M16 8l4 4-4 4" />
  </Icon>
);
export const TableIcon = () => (
  <Icon>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M3 10h18M3 15h18M9 4v16" />
  </Icon>
);
export const DividerIcon = () => (
  <Icon>
    <path d="M3 12h18" />
  </Icon>
);
export const ImageIcon = () => (
  <Icon>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <circle cx="9" cy="10" r="2" />
    <path d="M21 16l-5-5-9 9" />
  </Icon>
);
export const VideoIcon = () => (
  <Icon>
    <rect x="3" y="6" width="13" height="12" rx="2" />
    <path d="M16 10l5-3v10l-5-3" />
  </Icon>
);
export const AudioIcon = () => (
  <Icon>
    <path d="M9 18V6l11-2v12" />
    <circle cx="6" cy="18" r="3" />
    <circle cx="17" cy="16" r="3" />
  </Icon>
);
export const FileIcon = () => (
  <Icon>
    <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
    <path d="M14 3v6h6" />
  </Icon>
);
export const LinkIcon = () => (
  <Icon>
    <path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1" />
    <path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" />
  </Icon>
);
export const BoldIcon = () => <Letters text="B" />;
export const ItalicIcon = () => (
  <span aria-hidden="true" className="font-sans text-sm italic">
    I
  </span>
);
export const UnderlineIcon = () => (
  <span aria-hidden="true" className="font-sans text-sm underline">
    U
  </span>
);
export const StrikeIcon = () => (
  <span aria-hidden="true" className="font-sans text-sm line-through">
    S
  </span>
);
export const InlineCodeIcon = () => (
  <Icon>
    <path d="M7 8l-4 4 4 4M17 8l4 4-4 4M14 5l-4 14" />
  </Icon>
);
export const KeyboardDown = () => (
  <Icon>
    <rect x="3" y="4" width="18" height="11" rx="2" />
    <path d="M7 8h.01M11 8h.01M15 8h.01M8 12h8M9 19l3 2 3-2" />
  </Icon>
);

// Slice 3's blocks (spec 033, T046–T053).
export const CalloutIcon = () => (
  <Icon>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="M7 10h.01M10 10h7M7 14h10" />
  </Icon>
);
export const TocIcon = () => (
  <Icon>
    <path d="M4 6h16M8 12h12M12 18h8" />
  </Icon>
);
export const SubpagesIcon = () => (
  <Icon>
    <path d="M5 4v14a2 2 0 0 0 2 2h4M5 10h6" />
    <rect x="13" y="7" width="7" height="6" rx="1" />
    <rect x="13" y="16" width="7" height="6" rx="1" />
  </Icon>
);
export const BookmarkIcon = () => (
  <Icon>
    <path d="M6 3h12v18l-6-4-6 4z" />
  </Icon>
);
export const DatabaseIcon = () => (
  <Icon>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M3 10h18M9 4v16" />
  </Icon>
);
export const ColumnsIcon = () => (
  <Icon>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M12 4v16" />
  </Icon>
);
export const DiagramIcon = () => (
  <Icon>
    <rect x="3" y="3" width="7" height="6" rx="1" />
    <rect x="14" y="15" width="7" height="6" rx="1" />
    <path d="M6.5 9v3a3 3 0 0 0 3 3h4.5" />
  </Icon>
);
export const PageLinkIcon = () => (
  <Icon>
    <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
    <path d="M9 15l6-6M11 9h4v4" />
  </Icon>
);

// The block menu's functions (spec 033, T059; menuIcons.tsx pairs each
// function with one of these).
export const GripIcon = () => (
  <Icon>
    <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" />
  </Icon>
);
export const TurnIntoIcon = () => (
  <Icon>
    <path d="M4 7h13l-3-3M20 17H7l3 3" />
  </Icon>
);
export const DuplicateIcon = () => (
  <Icon>
    <rect x="8" y="8" width="12" height="12" rx="2" />
    <path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3M14 11v6M11 14h6" />
  </Icon>
);
export const CopyLinkIcon = () => (
  <Icon>
    <path d="M9 17H7a5 5 0 0 1 0-10h2M15 7h2a5 5 0 0 1 0 10h-2M8 12h8" />
  </Icon>
);
export const CommentIcon = () => (
  <Icon>
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
  </Icon>
);
export const MoveUpIcon = () => (
  <Icon>
    <path d="M12 19V5M6 11l6-6 6 6" />
  </Icon>
);
export const MoveDownIcon = () => (
  <Icon>
    <path d="M12 5v14M6 13l6 6 6-6" />
  </Icon>
);
export const DeleteIcon = () => (
  <Icon>
    <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
  </Icon>
);

// A comment's commands (spec 033 slice 6, T070); delete is the block menu's.
export const ReactIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="9" />
    <path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01" />
  </Icon>
);
export const ResolveIcon = () => (
  <Icon>
    <path d="M5 12l5 5L20 7" />
  </Icon>
);
export const ReopenIcon = () => (
  <Icon>
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5" />
  </Icon>
);
export const EditIcon = () => (
  <Icon>
    <path d="M4 20h4L19 9l-4-4L4 16v4zM13 7l4 4" />
  </Icon>
);

// A page's commands in the sidebar (spec 034, slice 3); rename is a
// comment's edit, duplicate and move to trash the block's.
/** `filled`: the page is a favourite (its top bar). */
export const StarIcon = ({ filled }: { filled?: boolean } = {}) => (
  <Icon>
    <path fill={filled ? 'currentColor' : undefined} d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z" />
  </Icon>
);
export const OpenInNewTabIcon = () => (
  <Icon>
    <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
  </Icon>
);
export const MoveToTopIcon = () => (
  <Icon>
    <path d="M5 4h14M12 20V9M7 13l5-5 5 5" />
  </Icon>
);
// A database's groups and columns (spec 035, slice 6).
export const GroupIcon = () => (
  <Icon>
    <path d="M4 5h16M4 12h10M4 19h16" />
  </Icon>
);
export const PeriodIcon = () => (
  <Icon>
    <rect x="4" y="5" width="16" height="15" rx="2" />
    <path d="M4 10h16M8 3v4M16 3v4" />
  </Icon>
);
export const HideIcon = () => (
  <Icon>
    <path d="M4 4l16 16M10 6.3A9 9 0 0 1 21 12a14 14 0 0 1-2.4 3M6.5 7.6A14 14 0 0 0 3 12s3.5 6 9 6a9 9 0 0 0 4-.9" />
  </Icon>
);
export const HiddenGroupsIcon = () => (
  <Icon>
    <path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z" />
    <circle cx="12" cy="12" r="2.5" />
  </Icon>
);
export const CollapseAllIcon = () => (
  <Icon>
    <path d="M7 4l5 5 5-5M7 20l5-5 5 5" />
  </Icon>
);
export const ExpandAllIcon = () => (
  <Icon>
    <path d="M7 9l5-5 5 5M7 15l5 5 5-5" />
  </Icon>
);
export const UngroupIcon = () => (
  <Icon>
    <path d="M4 5h16M4 12h6M4 19h16M14 9l6 6M20 9l-6 6" />
  </Icon>
);
// The trash's two (slice 3).
export const RestoreIcon = () => (
  <Icon>
    <path d="M9 14l-5-5 5-5M4 9h11a5 5 0 0 1 0 10h-3" />
  </Icon>
);
export const DeleteForeverIcon = () => (
  <Icon>
    <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11l4 5M14 11l-4 5" />
  </Icon>
);
/** A property's settings, and the list of them all. */
export const PropertiesIcon = () => (
  <Icon>
    <path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
    <circle cx="16" cy="7" r="3" />
    <circle cx="8" cy="17" r="3" />
  </Icon>
);
export const CalculateIcon = () => (
  <Icon>
    <path d="M17 5H7l6 7-6 7h10" />
  </Icon>
);
export const ShowIcon = () => (
  <Icon>
    <path d="M3 12c3-5 6-7 9-7s6 2 9 7c-3 5-6 7-9 7s-6-2-9-7z" />
    <circle cx="12" cy="12" r="3" />
  </Icon>
);
// A database's rows and views (spec 035, slice 8).
export const OpenIcon = () => (
  <Icon>
    <path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" />
  </Icon>
);
export const OpenInIcon = () => (
  <Icon>
    <path d="M20 13v6H5V4h6M14 4h6v6M20 4l-8 8" />
  </Icon>
);
export const SidePeekIcon = () => (
  <Icon>
    <path d="M4 5h16v14H4zM14 5v14M10 10l-2 2 2 2" />
  </Icon>
);
export const CenterPeekIcon = () => (
  <Icon>
    <path d="M4 5h16v14H4zM8 9h8v6H8z" />
  </Icon>
);
export const FullPageIcon = () => (
  <Icon>
    <path d="M6 3h12v18H6zM9 8h6M9 12h6" />
  </Icon>
);
export const RowBelowIcon = () => (
  <Icon>
    <path d="M4 5h16v5H4zM12 14v6M9 17h6" />
  </Icon>
);
export const SubItemIcon = () => (
  <Icon>
    <path d="M5 4v9h5M15 9.5v7M11.5 13h7" />
  </Icon>
);
export const SubItemsIcon = () => (
  <Icon>
    <path d="M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4" />
  </Icon>
);
export const MoveRowIcon = () => (
  <Icon>
    <path d="M12 3v18M9 6l3-3 3 3M9 18l3 3 3-3M5 12h14" />
  </Icon>
);
/** A card to another column of its board. */
export const MoveToColumnIcon = () => (
  <Icon>
    <path d="M4 20v-7a4 4 0 0 1 4-4h12M15 4l5 5-5 5" />
  </Icon>
);
/** A card to another lane of its board. */
export const MoveToLaneIcon = () => (
  <Icon>
    <path d="M4 4h7a4 4 0 0 1 4 4v12M10 15l5 5 5-5" />
  </Icon>
);
/** A row to another day of its calendar. */
export const MoveToDateIcon = () => (
  <Icon>
    <path d="M20 11V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h5M4 10h16M8 3v4M16 3v4M14 17h7M18 14l3 3-3 3" />
  </Icon>
);
/** The two ends of a bar on a timeline. */
export const ChangeEndsIcon = () => (
  <Icon>
    <path d="M4 5v14M20 5v14M8 12h8M10 9l-3 3 3 3M14 9l3 3-3 3" />
  </Icon>
);
/** Which date a timeline's bars begin with. */
export const StartDateIcon = () => (
  <Icon>
    <path d="M5 5v14M9 9h10a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H9" />
  </Icon>
);
/** And which they end with. */
export const EndDateIcon = () => (
  <Icon>
    <path d="M19 5v14M15 9H5a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h10" />
  </Icon>
);
/** Which date a calendar's rows stand by. */
export const DatePropertyIcon = () => (
  <Icon>
    <path d="M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4" />
  </Icon>
);
export const MoveLeftIcon = () => (
  <Icon>
    <path d="M19 12H5M11 6l-6 6 6 6" />
  </Icon>
);
export const MoveRightIcon = () => (
  <Icon>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </Icon>
);
export const OpenRowsInIcon = () => (
  <Icon>
    <path d="M4 5h16v14H4zM14 5v14" />
  </Icon>
);
export const QuickFiltersIcon = () => (
  <Icon>
    <path d="M13 3L5 14h6l-1 7 8-11h-6z" />
  </Icon>
);
// A keyhole, as in web/: the plain lock is a page's privacy, and the two must
// not look alike.
export const LockViewsIcon = () => (
  <Icon>
    <path d="M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4M12 16h.01" />
  </Icon>
);
export const UnlockViewsIcon = () => (
  <Icon>
    <path d="M5 11h14v10H5zM8 11V7a4 4 0 0 1 7.5-2M12 16h.01" />
  </Icon>
);
// A page's own menu and top bar (spec 037, slice 3).
export const LockIcon = () => (
  <Icon>
    <path d="M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4" />
  </Icon>
);
export const OpenLockIcon = () => (
  <Icon>
    <path d="M5 11h14v10H5zM8 11V7a4 4 0 0 1 7.5-2" />
  </Icon>
);
/** Shared to the web, or to be: a globe, as web/ has it. */
export const ShareIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3c3 2.5 4 5.5 4 9s-1 6.500-4 9c-3-2.500-4-5.500-4-9s1-6.500 4-9" />
  </Icon>
);
export const MoreIcon = () => (
  <Icon>
    {/* Rounder than the stroke: as single points they looked switched off
        beside the star and the lock. */}
    <path d="M4.25 12a.75.75 0 1 0 1.5 0a.75.75 0 1 0-1.5 0M11.25 12a.75.75 0 1 0 1.5 0a.75.75 0 1 0-1.5 0M18.25 12a.75.75 0 1 0 1.5 0a.75.75 0 1 0-1.5 0" />
  </Icon>
);
export const DescriptionIcon = () => (
  <Icon>
    <path d="M4 6h16M4 12h10M4 18h13" />
  </Icon>
);
export const HistoryIcon = () => (
  <Icon>
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l4 2" />
  </Icon>
);
export const ToCommentsIcon = () => (
  <Icon>
    <path d="M15 4H4v11l3-3h8zM18 9h3v11l-3-3h-8v-2" />
  </Icon>
);
export const FullWidthIcon = () => (
  <Icon>
    <path d="M2 12h20M6 8l-4 4 4 4M18 8l4 4-4 4" />
  </Icon>
);
export const MoveToWorkspaceIcon = () => (
  <Icon>
    <path d="M13 4h5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-5M4 12h11M11 8l4 4-4 4" />
  </Icon>
);
/** No longer a template: an outline of one. */
export const NoTemplateIcon = () => (
  <Icon>
    <path d="M4 8V5a1 1 0 0 1 1-1h3M11 4h2M16 4h3a1 1 0 0 1 1 1v3M20 11v2M20 16v3a1 1 0 0 1-1 1h-3M13 20h-2M8 20H5a1 1 0 0 1-1-1v-3M4 13v-2" />
  </Icon>
);
export const NewViewIcon = () => (
  <Icon>
    <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM17 14v6M14 17h6" />
  </Icon>
);
/** A view's layout: what kind of view it is. */
export const ViewLayoutIcon = () => (
  <Icon>
    <path d="M4 4h7v9H4zM15 4h5v5h-5zM15 13h5v7h-5zM4 17h7v3H4z" />
  </Icon>
);
/** Where a gallery's pictures come from: several, not the editor's one. */
export const CardImageIcon = () => (
  <Icon>
    <path d="M8 4h12v12H8zM8 14l4-4 4 4M4 8v12h12" />
  </Icon>
);
export const ViewSettingsIcon = () => (
  <Icon>
    <path d="M4 5h16v14H4zM4 10h16M8 14h3M14 14h2" />
  </Icon>
);
/** A chart's: what it draws, itself as a picture, and its numbers in rows. */
export const ChartSettingsIcon = () => (
  <Icon>
    <path d="M4 4v16h16M9 16v-4M13 16V7M17 16v-6" />
  </Icon>
);
export const SaveChartIcon = () => (
  <Icon>
    <path d="M4 14v6h16v-6M12 4v11M8 11l4 4 4-4" />
  </Icon>
);
export const ChartTableIcon = () => (
  <Icon>
    <path d="M4 6h8M17 6h3M4 12h8M17 12h3M4 18h8M17 18h3" />
  </Icon>
);
/** Which of a row's properties its own page shows; the eye is a view's. */
export const RowPageIcon = () => (
  <Icon>
    <path d="M5 3h14v18H5zM8 8h3M8 12h3M8 16h3M14 8h2M14 12h2M14 16h2" />
  </Icon>
);
