# Team Adwings UI and design guidelines

Status: required project instructions. Version: 125. Last updated: 2026-12-30.

Read this guide before designing, implementing, changing, or reviewing application UI. Apply it alongside `AGENTS.md`, feature rules, and the installed library versions. This is a living standard, not a claim that every existing screen already complies.

Typography, hierarchy, spacing and density, color and contrast, iconography, consistency and polish, and clarity are mandatory acceptance criteria. A screen is not complete merely because it renders or uses shadcn components.

## Authority and scope

- The user's latest explicit requirements take precedence. This guide is the canonical project design standard; local skills and external inspiration support it rather than replace it.
- Use `shadcn` for composition, `ui-ux-pro-max` for applicable design guidance, and `vercel-react-best-practices` for React implementation. Use `web-design-guidelines` for a requested UI/accessibility review. Follow the Intent discovery requirements in `AGENTS.md`.
- Mobbin, Dribbble, Behance, and other references may inform a specific interaction or layout. Translate useful ideas into the existing Team Adwings system. Do not import unrelated palettes, fonts, icon sets, component libraries, or decorative effects.
- Existing screens can contain inconsistencies. Their existence does not establish a competing standard. Bring touched UI into alignment within the task's scope instead of copying its inconsistencies.
- This guide does not authorize an unrelated application-wide redesign, dependency installation, or permission change. Improve shared primitives when the requested change calls for it, with verification proportional to their reach.

## Mandatory design quality

Deliver an ultra-modern, visually polished interface from the first implementation. Use the existing components and tokens with deliberate grouping, consistent spacing, clear hierarchy, and well-resolved interaction states. Check the rendered UI at narrow and wide widths in both themes before handing it off.

| Area                   | Required result                                                                                                       | Avoid                                                                                                |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Typography             | A predictable type scale, readable Georgian text, clear title/content/metadata distinctions.                          | New fonts per feature, tiny operational text, indiscriminate bold text, clipped Georgian characters. |
| Hierarchy              | The page title establishes context, tabs establish the section, and the next useful action is obvious.                | Tabs before the title, repeated headings, several equally prominent primary actions.                 |
| Spacing and density    | Repeated elements share alignment, padding, control height, and rhythm. Data is easy to scan.                         | Arbitrary gaps, oversized empty cards, cramped rows, uneven toolbars.                                |
| Color and contrast     | Semantic tokens communicate state and remain readable in both themes. Text or accessible labels also identify status. | Hardcoded feature palettes, insufficient contrast, color as the only indicator.                      |
| Iconography            | Consistent Tabler icons reinforce meaning with predictable size and placement.                                        | Mixed icon families, decorative icons everywhere, unexplained icon-only actions.                     |
| Consistency and polish | Matching controls look and behave alike across employee, management, and admin pages.                                 | Local substitutes for shared primitives, one-off shadows, mismatched tabs or pagination.             |
| Clarity                | Concise Georgian copy, explicit actions, precise information, and honest loading/empty/error states.                  | Unnecessary descriptions, vague labels, fake success, unexplained empty screens.                     |

## Desktop and mobile design system

Keep design-system tokens and semantic typography utilities in `src/styles.css`, component size variants in `src/components/ui/*`, and usage rules in this guide. Do not duplicate raw responsive sizing classes across individual pages when a token or primitive variant exists.

### 1. Color and semantic tokens

Use the semantic light/dark CSS variables and 15 accent palettes in `src/styles.css` and `src/lib/appearance.ts`. Keep `src/styles.css` free of unused starter classes or duplicate `@theme` declarations.

### 2. Typography scale (mobile and desktop)

Use the semantic typography utilities defined in `src/styles.css` (Georgian-safe line heights, scaling at `md:` 768px). Avoid arbitrary pixel text sizes such as `text-[10px]`, `text-[11px]`, or `text-[13px]` in new or updated UI.

| Role                | Utility              | Mobile (`< 768px`)   | Desktop (`>= 768px`) | Use for                         |
| ------------------- | -------------------- | -------------------- | -------------------- | ------------------------------- |
| Page title          | `text-page-title`    | 20px / 1.3 semibold  | 24px / 1.25 semibold | Single page `h1`                |
| Section title       | `text-section-title` | 16px / 1.35 semibold | 18px / 1.35 semibold | Major section `h2`              |
| Card / dialog title | `text-card-title`    | 15px / 1.35 medium   | 16px / 1.35 medium   | Card, dialog, and sheet titles  |
| Body                | `text-body`          | 14px / 1.5 regular   | 14px / 1.5 regular   | Primary content and table cells |
| Label               | `text-label`         | 14px / 1.35 medium   | 14px / 1.35 medium   | Form labels, controls, headings |
| Caption / metadata  | `text-caption`       | 12px / 1.4 muted     | 12px / 1.4 muted     | Timestamps, secondary metadata  |
| Metric / timer      | `text-metric`        | 28px / 1.1 semibold  | 36px / 1.1 semibold  | Tabular-numeric KPIs and timers |

### 3. Icon system

Use `@tabler/icons-react` with default stroke weight and the tokenized icon scale in `src/styles.css`:

| Token       | Utility                     | Size | Use for                                                            |
| ----------- | --------------------------- | ---- | ------------------------------------------------------------------ |
| `--icon-xs` | `size-icon-xs` (`size-3`)   | 12px | Badges, `Button size="xs"`                                         |
| `--icon-sm` | `size-icon-sm` (`size-3.5`) | 14px | Mobile page tabs, compact tabs, `Button size="sm"`, metadata       |
| `--icon-md` | `size-icon-md` (`size-4`)   | 16px | Default buttons, inputs, selects, desktop tabs, alerts, navigation |
| `--icon-lg` | `size-icon-lg` (`size-5`)   | 20px | Card-title badges, prominent status indicators                     |
| `--icon-xl` | `size-icon-xl` (`size-6`)   | 24px | Empty states and hero illustrations                                |

### 4. Control height and density scale

Align interactive controls along one height ladder defined in `src/styles.css` (`--control-xs` through `--control-touch`):

| Token             | Height        | Matching controls                                                                                                                             |
| ----------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `--control-xs`    | 28px (`h-7`)  | Ultra-compact inline controls                                                                                                                 |
| `--control-sm`    | 32px (`h-8`)  | `Button size="sm"`, `SelectTrigger size="sm"`, `TabsList size="compact"`                                                                      |
| `--control-md`    | 36px (`h-9`)  | Default `Button`, `Input`, `InputGroup`, `SelectTrigger`, `Pagination`, `ContextMenuItem`, filter controls, and mobile `TabsList size="page"` |
| `--control-lg`    | 40px (`h-10`) | `Button size="lg"` / `icon-lg` for prominent actions and `TableHead`                                                                          |
| `--control-touch` | 44px (`h-11`) | Hero touch-priority CTAs (such as the attendance clock action button)                                                                         |

### 5. Shared page tabs

Use `TabsList size="page"` in `src/components/ui/tabs.tsx` for higher-level page section tabs instead of copying height, padding, font, and icon classes per feature. `size="page"` keeps 36px (`h-9`) tab triggers on both mobile and desktop (matching default `Button` height, inside a 42px outer strip), while stepping down horizontally on mobile (`< 640px`) to `px-2.5`, 12px text, and 14px icons (`px-4`, 14px text, and 16px icons at `sm+`) to prevent tab rail scrolling. Use `size="compact"` for dense inline sub-tabs (32px height, 12px text, 14px icons).

### 6. Responsive spacing and layout tokens

Use the responsive spacing tokens in `src/styles.css` (stepping up at `md:` 768px):

| Token            | Utility           | Mobile (`< 768px`) | Desktop (`>= 768px`) | Purpose                                 |
| ---------------- | ----------------- | ------------------ | -------------------- | --------------------------------------- |
| `--shell-gutter` | `p-shell-gutter`  | 16px (`1rem`)      | 32px (`2rem`)        | Main content shell padding              |
| `--section-gap`  | `gap-section-gap` | 16px (`1rem`)      | 24px (`1.5rem`)      | Major vertical page sections            |
| `--group-gap`    | `gap-group-gap`   | 12px (`0.75rem`)   | 16px (`1rem`)        | Related field or card groups            |
| `--control-gap`  | `gap-control-gap` | 8px (`0.5rem`)     | 8px (`0.5rem`)       | Adjacent controls and label/input pairs |

### 7. Breakpoint policy

- **`sm` (640px)**: Compact inline component refinement (for example, `TabsList size="page"` switching from mobile compact tabs to desktop trigger sizing, dialog max-width).
- **`md` (768px)**: Primary mobile-to-desktop layout boundary (matches the sidebar drawer threshold, shell padding, section spacing, and `Input` `text-base md:text-sm`).
- **`lg` (1024px) / `xl` (1280px)**: Multi-column dashboards, split views, and wide directory toolbars.

### 8. Mobile touch and form ergonomics

- Keep text inputs and textareas at `text-base` (16px) on mobile and `md:text-sm` (14px) on desktop to prevent iOS Safari zoom on focus.
- Keep touch targets at least 36px to 44px high on mobile; avoid shrinking primary actions below 36px (`h-9`).
- On narrow viewports, contain data tables inside horizontal scroll wrappers or provide stacked summary cards when rows carry dense metadata.

### 9. Elevation, z-index, and motion tokens

- **Shadows**: Use `shadow-card` (flat in dark mode), `shadow-popover`, `shadow-control-raised`, `shadow-control-pressed`, and `shadow-button-primary*` from `src/styles.css` rather than inline shadow strings.
- **Z-index layers**: Follow `--z-sticky` (20), `--z-header` (30), `--z-drawer` (40), `--z-overlay` (50), and `--z-toast` (60).
- **Motion durations**: Use `--duration-fast` (100ms) for micro-popovers/dialogs, `--duration-normal` (150ms) for color/hover/backdrop transitions, and `--duration-slow` (200ms) for sheets and sliding panels, always honoring `prefers-reduced-motion`.

## Employee position and system access

Keep `თანამდებობა` as employee profile data, separate from permission-bearing account roles. Creation defaults to ordinary employee access. Put `სისტემაში წვდომა` in a closed-by-default Accordion in creation and employee editing, with selected presets visible in its summary. Explain the distinction inside and expand on validation errors. Explicit access administration remains expanded. Position edits never infer or change access.

The account access editor is one wide dialog with a fixed header and footer. Roles are selectable cards with an icon and a one-line purpose. Permissions sit in the shared areas, one closed row each unless it holds an individual choice. Every permission shows a check or a dash, its source (**როლიდან: HR**, **ცალკე ჩართულია**), and a select with the fixed choices **როლის მიხედვით**, **ყოველთვის ჩართული** and **ყოველთვის გამორთული**, each explained inside the list. When a select's choices are not self-evident, explain them in the list instead of changing their labels by state. The footer counts gained and lost permissions and warns about sign-out only once something changed. Protected accounts keep their row menu, which states why its actions are unavailable.

Group weekly work-location switches under the employee schedule and show the selected location beside each working day. Use ადგილზე as the default. Put date-specific changes in a separate field group on the employee edit sheet, with the date before the work location. Show saved upcoming changes beside the recurring week on the employee profile and personal schedule.

HR, administrators and owners see two attention cards on the dashboard, every active block and this month's records awaiting review: დაწყება დაბლოკილია (red lock tile) and გადასამოწმებელი ჩანაწერები (yellow clipboard tile). Each shows one `text-metric` number with a quiet caption and a grouped inset list of up to five people on one muted surface with hairline dividers, each row a full-width link with the name, a caption and a chevron; review rows add a yellow count badge. The accent tile colour appears only while something waits: a clear card turns its tile neutral and shows one muted line with a green check. The row reuses the summary grid's four columns: the review card under the clock card, and the blocked card with the GPS card below it on the right, and both columns end on one line: the shorter side's last card stretches, with lists kept at the top and the footer link pinned to the bottom. The GPS card alone takes the full width. The GPS card is one scroll-snap row at every width, swiped on touch and dragged with the mouse on desktop, with the next tile peeking in. Stack everything on phones.

Show a blue დისტანციურად badge immediately before the status badge in the dashboard timer header, and immediately after the today's attendance status badge in the `/manage/attendance` directory, when today's effective working day is remote.

When today is selected in the `/manage/attendance` directory and an employee is a counted crew member of an open GPS job visit, show a sky GPS ზონაში badge with a map pin after the დისტანციურად badge, whatever the clock status, and a muted caption below the badges with the job title and the zone entry time. It updates live through the attendance event stream. Its status filter offers GPS ზონაში: people inside a zone now for today, and people with a counted zone visit on a past date.

On the dashboard, the დღეს ნამუშევარი card shows a GPS ზონა panel between the timer and the clock-in line: a sky map-pin tile with a soft reduced-motion-safe pulse, the ზონაშია badge, and the job title and entry time. Show status only, without a zone time counter: zone time is paid only after review. Keep the panel surface neutral like the timer panel. Show it only to hourly employees while their crew tracker is inside a job zone; it disappears when they leave.

During account activation, keep the username's typed case and replace spaces with hyphens as they are entered. Show a compact orange warning Alert below the field when a replacement occurs. Save and look up usernames in lowercase.

## Typography, hierarchy, and page structure

- Use the shared font stack from `src/styles.css`. Verify Georgian coverage and fallback rendering. Do not add a font for one page.
- Use one visible `h1` per page. The default page title treatment is `text-2xl font-semibold tracking-tight`.
- Reuse existing section/card title styles for subordinate headings. Body and table text normally use `text-sm`; `text-xs` is for secondary metadata, not primary records or instructions.
- Reserve medium/semibold weight for headings, labels, and meaningful emphasis. Use tabular numerals for comparable durations and numeric columns where appropriate.
- Keep readable line height. Allow names, Georgian labels, validation messages, and long user content to wrap deliberately. Do not truncate essential information without an accessible way to obtain it.
- Visible page headers contain the title and relevant actions, without a routine descriptive paragraph underneath. Do not add generic sentences that restate the page name.
- On a detail page, place the back link alone at the top left, above the title. When the page was opened from a list, the link returns to that list as it was left, with its filters, sorting, page and scroll position. Use `ListBackLink` on the detail page, `useListLinkState()` on the list's links, `useListScrollRestoration()` on the list page, and `state={true}` on links that stay inside the detail page. A list that scrolls inside its own panel gives it a `data-scroll-restoration-id` and passes that ID to the hook. Record the list only from the list page itself, never from a component that other pages also show. Pages without a filtered list to return to use `BackLink`. Both are the same fully rounded pill with a solid surface, a thin border and the shared raised shadow, without blur or transparency; do not restyle it per page.
- When labels, layout, and familiar controls make an interaction intuitive, omit extra instructional text. Add helper copy only to resolve real ambiguity, explain a constraint, or prevent a likely mistake. Preserve accessible names and essential context.
- Permission/scope restrictions, field help, warnings, and empty/error explanations belong beside the affected control, table, or section. Do not remove information needed to make a safe decision in the name of minimalism.
- Simple form dialogs, including the job editor, use a title-only header when the fields make the task clear. Omit routine descriptions that repeat the title; retain descriptions needed to understand consequences, permissions, or constraints. Preserve document metadata and relevant field help.
- Mark mandatory form labels with a visible `*` and expose the requirement through native or ARIA semantics. Hide the decorative asterisk from assistive technology to keep accessible names clear. Optional fields use plain labels without an optional suffix.

Required vertical order:

```text
Page title and primary actions
Higher-level section tabs
Search, filters, and contextual actions
Content or data table
Pagination and result count
```

Place the page title outside and above a route-aware tabs wrapper when that wrapper currently renders its tabs first. Do not duplicate titles inside tab panels to work around incorrect ordering.

## Spacing, density, and responsive behavior

- Reuse the existing spacing scale and shell gutters. Default page sections use `gap-6`, related groups use `gap-4`, and controls or label/input groups use `gap-2` unless an existing shared pattern specifies otherwise.
- Prefer the established 4px/8px rhythm. New arbitrary pixel values require a concrete alignment or accessibility need.
- Use the shell's content padding instead of nesting another full set of page gutters. Align headings, toolbars, tables, and pagination to common content edges.
- Keep consistent density within tables and forms. Do not make rows much taller solely to make a feature look more designed.
- Match control heights within a toolbar. Expand touch targets where needed without shrinking labels or crowding adjacent controls.
- On narrow screens, wrap toolbars in a deliberate order and contain horizontal scrolling within tables or tab rails. Do not create page-wide overflow or hide essential columns without an alternative.
- Preserve dimensions during loading. Use the existing shadcn Skeleton and Spinner with Georgian accessible status, as required by `AGENTS.md`.

## Color, contrast, and iconography

- The sidebar uses one small, diffuse accent halo behind the Team Adwings logo, fading out before the navigation starts. Do not retain diagonal rays or a full-sidebar color wash. Extend the decorative field through the inset shell's padding so no inner rectangular edge is visible, while preserving navigation spacing. Keep it behind content, hidden from assistive technology, pointer-transparent and disabled in forced-colors mode. Derive its hue from the current sidebar primary token and reduce intensity in dark mode. Use one static radial gradient with no continuous animation, pointer tracking, canvas, blur filters or additional dependencies. This branding-only decoration does not authorize accent washes on notification chrome or other content surfaces.

- Keep notification popup headers, footers, borders, header icons and idle actions neutral in both themes. Accent color identifies hover, focus, expanded/selected controls and unread icon/count state; unread-row backgrounds remain neutral. Footer links gain accent color only on hover/focus. Keep the theme selector's surrounding surface neutral and tint only its selected option. Avoid persistent decorative accent washes or shiny surfaces, especially in dark mode. Preserve body/read metadata contrast, red unread dots and existing status variants.

- Keep neutral first in the accent selector and group neighboring hues together. Sort new palette entries automatically through the shared registry, preserving the same DOM and keyboard order. Extend subtle accent treatment to selected select options and checked menu choices. Reserve broad content surfaces, headings, separators and semantic status colors for their established purposes.

- Personal accent colors are selected in გარეგნობა on `/settings/profile`, independently of light/dark/system mode. Keep the existing neutral option as the default alongside საფირონის ლურჯი, ძველი ოქროსფერი, სპილენძისფერი and ზამბახისფერი. Define new palettes only in `src/lib/appearance.ts`; see [adding appearance colors](../platform/appearance-colors.md). Use the generated semantic tokens for primary actions, links, focus and selected navigation. Preserve status, schedule and map color meanings.
- The accent registry also includes ნეფრიტის მწვანე, ევკალიპტის მწვანე, ტყის მწვანე, ღვინისფერი, მუქი ლურჯი, ინდიგო, კობალტის ლურჯი, მუქი ნარინჯისფერი and ზეთისხილისფერი. Use each palette's reviewed light/dark primary and foreground pairs for checked switches, checkboxes and radio buttons. Tint current pagination, selected table rows, calendar ranges and text selection subtly. In light mode, keep active and hover accent surfaces visibly separated from `#f7f7f7` and `#f0f0f0` surfaces (with a deeper `--sidebar-accent` tint and auto-darkened foregrounds when needed) while maintaining readable muted-text contrast. Apply a subtle top-left-to-bottom-right diagonal background gradient derived from `--primary` on the highest-level application background (`body` and `[data-slot='sidebar-inset']`, disabled in forced-colors mode). Preserve neutral's existing appearance. Verify button hover contrast as well as resting states; never recolor business-status badges to match the personal accent.

- Use semantic tokens such as `background`, `foreground`, `muted`, `muted-foreground`, `border`, `primary`, and `destructive`, plus existing badge variants. Keep foundations in `src/styles.css` and variants in shared primitives.
- Keep primary emphasis restrained. Use status colors for their established meaning rather than decorating arbitrary rows or headings.
- Verify at least 4.5:1 contrast for normal text, 3:1 for large text, and 3:1 for meaningful control boundaries and graphical indicators against adjacent colors. Check light and dark themes separately.
- Keep visible keyboard focus. Distinguish focus, hover, active, selected, and disabled states. Never remove a focus ring to make a screenshot cleaner.
- Use `@tabler/icons-react`. Let shared controls determine icon size and follow their `data-icon` convention. Match stroke weight and scale in comparable contexts.
- Hide decorative icons from assistive technology. Icon-only actions need concise Georgian accessible names and tooltips where their meaning is not obvious.
- An unread dot is a status indicator, not a numeric badge. Preserve its accessible unread meaning. Notification row dots sit beside the corresponding bell icon, as established in the notification UI.
- Bells accompanied by a red unread dot use the outline `IconBellRinging` in the sidebar, popup trigger and notification rows. Preserve the existing red dots, accessible unread labels and read-state icons.

The personal schedule uses a sky-blue daylight-to-night palette. Its today panel has soft sunlight over a blue sky at the top, fading into twilight and a dark blue star-lit bottom. Keep atmospheric layers static, decorative, behind the text, and scoped through the schedule styles in `src/styles.css`. Use dark start-time text and light end-time text, stacked on mobile. Weekday work blocks follow the same light-to-dark direction, with a brighter sky treatment for today and quiet cool accents for days off. These calendar colors describe the schedule, not attendance completion or approval. Preserve explicit today/day-off labels and readable contrast in both themes.

### Map cartography

Dark country borders use a distinct high-contrast stroke, full opacity, and a nonzero width at every zoom. Keep smaller administrative boundaries subordinate and preserve the provider filters and disputed-boundary dash patterns.

The jobs map starts with flat buildings. Its separate 3D buildings control exposes a pressed state and toggles building height without changing the camera or hiding footprints. Preserve the choice across theme/POI changes and full-screen map remounts.

Map cartography has its own reference palette, maintained in `src/components/ui/map-styles.ts`. Dark maps use the approved slate terrain (`#314256`), deep blue water (`#1c347a`), teal parks (`#00615e`), and muted gray road/building hierarchy with colored place labels. Apply the palette to geographic layers rather than tinting the canvas with a CSS filter. Map controls, search, dialogs, job markers and statuses continue to use the existing application tokens. Light map colors remain provider-owned.

Every mapped job gets a translucent violet ring at the company diameter, which defaults to 200 m. The GPS Devices map legend shows the shared diameter. GPS managers edit it in a single labeled meter input with inline validation and save explicitly. Draw the rings above building footprints and 3D buildings, keeping the top map labels and pins clear. The map tools include a geofence toggle, on by default, that preserves camera position and carries over to fullscreen. When enabled, frame the selected ring and use a stronger outlined edge. Respect reduced-motion preferences. Show the diameter in the job information card and include the ring in the jobs map legend.

## Shared components are the default

Employee management and the attendance directory belong in the management navigation group, labeled `მართვა`. The management attendance directory and employee detail use `/manage/attendance` and `/manage/attendance/$userId`. Company schedule and attendance configuration live on the dedicated `/manage/schedule` page, labeled `სამუშაო განრიგი`, with its own sidebar entry guarded by `attendance.configure`. Omit the rules shortcut from attendance and do not retain the old company-attendance/settings URL aliases. Production teams are managed at `/manage/teams`, labeled `გუნდები`, under an explicit `teams.manage` permission. Team membership is independent of attendance reviewer assignments. Attendance review uses direct employee-to-reviewer assignments. HR receives the explicit permissions for these workflows. Keep company-wide reads distinct from assigned-employee review and correction scope. Platform administration is a separate concern. Its administration group contains working account controls and explicitly requested planned pages with specific future capabilities and a planned badge. Do not show an empty administration group, simulate unavailable actions, or retain old route aliases after moving a workflow.

- Select lists open below their trigger, aligned to its start edge, and never cover it. This is the default of the shared `SelectContent`; do not pass `alignItemWithTrigger`. Without room below, the list flips above.
- Use the existing Base UI/shadcn components for buttons, inputs, fields, selects, date pickers, checkboxes, switches, tabs, tables, pagination, badges, alerts, cards, dialogs, sheets, tooltips, Skeleton, and Spinner. Inspect their actual composition APIs before use.
- Do not recreate shared controls with raw interactive HTML or add a competing UI library. Normal semantic HTML remains appropriate for page structure, text, lists, and genuine links.
- Pick the component for its behavior: navigation uses links, actions use buttons, persistent status uses a badge, persistent contextual feedback uses an alert, and a temporary action outcome uses a toast.
- Reuse variants and shared compositions instead of accumulating page-specific overrides. Add a missing variant or primitive only for a concrete need, in its shared owner, using existing tokens and accessible behavior.
- Consistency does not mean wrapping everything in a card. Use cards for coherent groups; use headings, layout, and spacing when another bordered container adds no meaning.

## Feedback: toasts, alerts, validation, and badges

Choose feedback by purpose and lifetime. These components complement one another; they are not interchangeable.

| Situation                                                                            | Required treatment                                                                                                 |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| A user-triggered save, create, update, delete, submit, or explicit refresh completes | One Georgian Sonner success toast after confirmed completion.                                                      |
| A user-triggered asynchronous action fails                                           | One safe, actionable Georgian Sonner error toast; retain a persistent form/page error when recovery needs context. |
| A field or form is invalid                                                           | Field-level and form-level validation near the input, rather than only a disappearing toast.                       |
| A page cannot load, or a workflow has a persistent restriction/warning               | A shadcn Alert near the affected content, with a real recovery action when available.                              |
| A record has a persistent state                                                      | A shadcn Badge with an established semantic color and explicit Georgian label.                                     |
| Ordinary navigation, pagination, debounced search, filtering, or background fetching | Appropriate local loading/error state, without routine success toasts.                                             |

### Announcement reading and delivery

- Omit personal read status from the management announcement table. Keep it on the employee announcement table.

- Personal `/announcements` uses a full-width TanStack Table with Georgian dates, titles, sortable publication date and read status. Omit delivery details from this view. `/manage/announcements` retains its management table and ჩვენება column.
- Banner publications show one strip at the top of the app content, above the header, most severe first with a `1 / N` pager. Tones are semantic only (ინფორმაცია blue, წარმატება green, გაფრთხილება orange, კრიტიკული red) and reuse the badge status tokens; never offer free colors. The icon is optional and chosen from the curated Tabler list in `announcement-banner.presentation.tsx`, defaulting to the tone's icon. Show a one-line excerpt, a დაწვრილებით link-styled button that opens the reader window in place (never navigates away from the current page) and a raised გასაგებია button that marks the announcement read on the server. The strip reveals and collapses through grid rows (enter 200ms, exit 150ms) and cross-fades text between banners; reduced motion keeps only the fade. Only critical banners use `role="alert"`. Publishers choose modal, banner or inbox delivery as choice cards and see a live preview of the banner.
- Managers show a login modal or active banner again with a ghost repeat icon button before the delete button in the row's final column, after a confirmation that states it reappears for people who already read it; a modal confirmation also says it covers the screen until closed. Show the latest reminder day as a caption under the type badge. Hide the action on bell-only announcements and once a banner's last day has passed.
- Managers edit a published announcement with a ghost pencil icon button, first in the row's final column. The edit sheet reuses the publishing form with the delivery choice cards disabled and an explanation below them, an optional ხელახლა ჩვენება ყველასთვის switch for modals and active banners, and a შენახვა submit button. Readers see რედაქტირებულია and the edit day after the publication date.
- Modal publications appear immediately for signed-in employees and after sign-in for others. Show one oldest-first announcement at a time with a progress indicator; new arrivals join after the open item. Closing advances the queue and allows a reminder after a later sign-in. Explicit წავიკითხე acknowledgement stops future modal reminders. Suppress the publication toast for modal announcements, and pause automatic delivery while a manual announcement reader is open.

### Toasts

- A new non-modal live announcement shows one informational Sonner toast per open app tab at the bottom right for 6 seconds, with a Georgian ნახვა action. Reconnect snapshots do not replay old announcement toasts. Keep the announcement in its directory after the toast expires; toast dismissal never marks it read. Use an accessible unread dot in personal announcement navigation, without another header icon.

- Use `toast` from `sonner` and the single app-wide `Toaster` from `#/components/ui/sonner`. Do not mount another toaster or introduce the Base UI toast manager alongside it.
- Center general Sonner toasts at the top of the viewport.
- Emit one outcome toast per action. Avoid duplicates from hooks, components, retries, rerenders, and cache invalidation.
- Omit the close button from app-wide Sonner toasts.
- Show success only after the server confirms completion. Never simulate an unavailable workflow or imply that a local draft was saved remotely.
- Say what happened and, for failures, what the user can do next. Reuse the existing green success and red error styling; do not create per-feature palettes.
- Never expose SQL errors, stack traces, tokens, or unnecessary personal data. Preserve user input after failure and vacation controls recoverable.
- Critical information, required decisions, and long-lived errors must remain available in the interface. A toast must not be their only presentation.

### Badges and status colors

Use variants from `src/components/ui/badge.tsx`. Map each feature's states to labels and variants in one feature-owned presentation mapping, reused in lists, details, and popups.

| Meaning                                            | Existing badge treatment           | Examples                                                 |
| -------------------------------------------------- | ---------------------------------- | -------------------------------------------------------- |
| Positive, active, approved, successfully completed | `green`                            | Active account, approved attendance.                     |
| Failure, rejected, blocked, suspended              | `red` or established `destructive` | Rejected record, suspended access.                       |
| Pending, awaiting review, incomplete decision      | `yellow`                           | Attendance awaiting review.                              |
| Caution or unusual condition needing attention     | `orange`                           | An established attendance deviation requiring attention. |
| Neutral metadata, draft, category, ordinary count  | `secondary` or `outline`           | Non-urgent count, neutral category.                      |

- Map actual business state, not an assumption. Recorded hours, a successful fetch, or a green check icon do not prove approval. Do not label a draft or open session completed.
- Keep colors consistent across features, labels explicit, and contrast sufficient in both themes. Never rely on color alone.
- A count is not inherently success or danger. Reserve strong color for meaningful state rather than coloring every number.
- Do not invent colors for every status. If a new semantic variant is necessary, implement it once in the shared component and verify both themes.
- Job map pins identify installation with Sky blue (#38b8ff), measurement with vivid orange and other work with Bright lavender (#ba8cff) tokens. Measurement pins and type badges use a saturated orange fill with dark readable icons and labels in both themes. Use the same saturated Sky blue and Bright lavender fills with dark readable outlines and icons in both themes. The rounded head narrows into a centered point 8px below the button body. Anchor the marker at its tip. The selected and keyboard-focused outlines follow the tapered shape with a 4px translucent white halo and a 2px dark separation. Keep a separate status badge visible on each pin so category colors do not hide completion, rejection or progress. Reuse the shared type mapping for badges and the map legend. Include type and status in accessible labels.

### Alerts

- Compose existing `Alert`, `AlertTitle`, `AlertDescription`, and `AlertAction` as appropriate. Use supported variants: `destructive` for errors, `warning` for orange cautions, `info` for relevant information, and default for neutral context. The address-lookup fallback uses a compact `warning` alert beside its field, with polite status semantics.
- Place alerts beside affected content. Keep messages concise and give a supported next step, such as retrying, correcting input, or returning to an available view.
- Automatically filled map addresses show a compact info Alert asking users to verify the street and building number. Hide it after manual address editing and when editing an existing saved job; keep the orange warning for missing or ambiguous lookup results.
- Do not substitute an inline success banner for the required action toast. Avoid decorative alerts and permanently repeated information.
- Reserve assertive announcements for urgent errors. Routine informational notes must not repeatedly interrupt screen readers; use suitable non-urgent semantics when composing them.
- Add a shared semantic variant for a genuinely missing warning treatment instead of coloring a custom page callout.

## Tables: shadcn Data Table pattern

- Application tables must follow the shadcn Data Table pattern: shared `Table`, `TableHeader`, `TableBody`, `TableRow`, `TableHead`, and `TableCell` primitives composed with installed TanStack Table behavior.
- Data Table is a composition pattern, not a requirement to install a second grid package or invent an import named `DataTable`. Reuse an existing suitable composition; extract shared behavior when repeated needs justify it.
- Use the installed TanStack Table version and types. Do not paste incompatible v8 or Radix examples into this Base UI project.
- Keep headers, row padding, borders, hover states, badges, sort indicators, and action placement consistent. Place row actions in a predictable final column; do not make every cell look like a button.
- Use the same `bg-card` table surface and bordered pagination footer across directory tables. Use the shared numbered pagination with the total and current page.
- Sortable headers must be recognizable, keyboard accessible, and explicit about direction through `aria-sort` where applicable.
- Sortable column titles use link styling with sort indicators, without a raised button surface or shadow. Keep the subtle 3D treatment for action buttons rather than table headings.
- Use Tabler's combined up/down `IconArrowsSort` beside sortable titles. Preserve `aria-sort` for the active direction. Account-access row actions belong in the final column's three-dot menu, with existing authorization and confirmation behavior.
- Align numeric comparisons consistently. Format durations, dates, statuses, and missing values with shared helpers and Georgian labels.
- Distinguish initial loading, no records, no matches, forbidden access, and failed loading. No search matches must not imply that the company has no employees.
- Overall totals must cover the full authorized filter scope, not just the currently displayed page.

## Growing lists: server data and URL state

Treat employee, attendance, timesheet, job, audit, notification archive, and comparable persisted lists as potentially growing. Pagination, search, filters, and sorting must run on the server and update TanStack Router search parameters. Bounded popup previews are not substitutes for full list pages.

- The URL represents the applied page, search query, filters, and sort. Links, refresh, direct navigation, and browser Back/Forward must reconstruct the same view.
- Keep only the in-progress search draft locally. Use TanStack Form with Zod for search/filter forms; validate the applied request again at the server boundary.
- Debounce text search with a 300ms default. Do not request on every keystroke or require a separate Search button for ordinary list search. Enter may commit immediately when useful.
- Cancel pending debounce work on unmount, navigation, or a superseding input. A stale draft must not overwrite restored URL state after Back/Forward navigation.
- Replace history for debounced text edits so every character does not become a history entry. Use normal navigation history for deliberate pagination and sort/filter changes.
- Reset to page 1 when the applied query, filters, page size, or sort changes. Preserve them when changing pages. Do not reset pagination during ordinary refetches.
- Prefer `page`, `q`, `sort`, and explicit domain filter names. New pagination URLs use one-based pages; deliberately adapt existing zero-based contracts instead of silently mixing conventions.
- Validate page bounds, query length, filters, and sort enums with feature-owned Zod schemas at route and server boundaries. Map allowed sort values to known columns; never interpolate raw URL sort values into SQL.
- Apply authorization, search, filters, sort, and pagination in persistence queries before returning records. Do not fetch an entire collection and hide unauthorized rows, filter, sort, or slice them in the browser.
- Add a stable unique tie-breaker to ordering. Counts and totals use the same authorization/filter scope as the returned rows. Use a consistent snapshot when rows and totals must agree.
- Include identity/scope and all result-affecting parameters in TanStack Query keys. Superseded requests must not replace the current view with stale results.
- Keep the search field mounted and focused while results refresh. Use skeletons for initial loading and preserve layout during subsequent fetches with an appropriate busy state.
- Handle pagination boundaries, empty results, invalid parameters, and out-of-range pages honestly. Never render active-looking navigation that cannot work.

For grouped records, paginate the meaningful group when the UI promises complete groups. A work day's attendance sessions stay together; do not split them across pages without an explicit product decision.

## Pagination: shared shadcn controls

- Use `src/components/ui/pagination.tsx`: `Pagination`, `PaginationContent`, `PaginationItem`, `PaginationLink`, `PaginationPrevious`, `PaginationNext`, and `PaginationEllipsis` as needed.
- Compose URL navigation with TanStack Router links through the project's Base UI-compatible API. Preserve applied search/filter/sort parameters in page links.
- Do not substitute unrelated Previous/Next buttons, custom numbered pills, or a second paginator implementation.
- Keep result count, active page, disabled boundaries, number range, and ellipsis behavior consistent. Use bounded page links instead of rendering every page number.
- Use Georgian accessible labels and `aria-current="page"`. Disabled controls must not navigate or remain misleadingly focusable.
- Apply the shared raised-button treatment to pagination links styled as buttons, including code that calls `buttonVariants` directly.

## Tabs: one approved appearance

Use shadcn `Tabs`, `TabsList`, `TabsTrigger`, and `TabsContent` for tabbed sections. Higher-level tabs must appear below the page's main title.

Payroll uses the same header and tab order across its tabbed pages. On narrow screens, page actions sit below the scrollable tab strip so the strip remains at the same height when actions appear or disappear.

Do not add route-changing tabs that duplicate destinations already shown as separate sidebar links. The `დასწრებები` sidebar item opens the employee directory. Selecting an employee opens one detail page with local attendance and monthly-hours tabs; both tabs keep that sidebar item active. There is no standalone company-timesheets sidebar item or route. Section tabs remain appropriate for related views that are not separately exposed in the sidebar, such as personal attendance and its correction/hour views.

The approved appearance is the existing attendance tab strip shown in the user's reference:

- One compact rounded container with a white surface in light mode (`bg-white dark:bg-muted`), subtle border, and small inset around its triggers. Inputs, textareas, input groups, and select triggers also use a white background in light mode only, and select triggers omit the raised bottom shadow in light mode while keeping dark mode unchanged.
- Match the inner trigger corners to the outer container, accounting for its border and inset; use the shared tab styles across pages.
- Consistent trigger height and horizontal padding, muted inactive text, and clear hover/focus states.
- A raised selected surface with a slight 3D edge/shadow, stronger text, and stable dimensions.
- Give every tab an appropriate Tabler icon. Selected tab text and icons are fully white, with a contrasting selected surface in both themes.
- No page-specific underline, separate button row, or alternate palette in place of this pattern. Do not use the primitive's line variant as an alternative page-level style.
- Preserve keyboard behavior, selected state, accessible names, and route-link semantics. Derive route-backed selection from the route and retain relevant filters deliberately.
- Let long tab rails scroll inside their own container without clipping focus rings or forcing page overflow.

Use `src/features/attendance/components/attendance-navigation.tsx` for the strip's appearance and `src/components/ui/tabs.tsx` for primitive behavior. The existing wrapper's title placement is not an exception to the title-first rule. Reuse or extract an appropriate shared composition instead of copying its classes into every feature.

## Buttons: shared subtle 3D treatment

- All action buttons and button-styled controls must use the restrained raised treatment from the supplied reference: a soft top highlight, lower edge, shallow shadow, and inset pressed state.
- Use `src/components/ui/button.tsx` and existing `shadow-control-raised`, `shadow-control-pressed`, and primary-button shadow tokens. Do not add custom shadow values to individual pages.
- The primary variant already owns its elevation. Other variants currently expose `depth="raised"`; use that shared treatment when composing them. A future default change belongs in the shared primitive and must be verified across variants rather than patched separately in each feature.
- Keep outline, secondary, ghost, destructive, icon, pagination, and selected-tab treatments visually related. Depth must not make every control look primary or weaken destructive meaning.
- Disabled controls lose misleading elevation. Hover and pressed states must not change dimensions or make surrounding content jump.
- Keep focus rings distinct from elevation. Respect reduced motion; avoid large scaling, springy movement, and long transitions for basic controls.
- Real text links remain links. Do not turn ordinary navigation text into a raised button merely to apply the effect.
- Async actions retain their Georgian label, dimensions, Spinner, and `aria-busy`; prevent duplicate submission and use existing Sonner outcome feedback.

## Product judgment and interaction quality

Before implementation, identify the user, their immediate task, the decision the screen supports, and the next action. Use existing task context; do not turn routine changes into a mandatory design interview. Every visible section or control should help that task or communicate necessary state.

- Prefer familiar workflows and recognizable controls. Do not invent navigation, gestures, or hidden interactions merely to make a business screen distinctive.
- Give each context a clear primary action when needed, with subordinate secondary actions. Read-only pages do not need an invented action, chart, or summary card.
- Use progressive disclosure for genuinely advanced controls. Keep common actions discoverable; do not hide essentials behind hover-only controls, unexplained icons, or unnecessary menus.
- Show applied filters and provide a clear reset. Make scope, date range and units explicit where they change data interpretation. Do not fabricate absences or conclusions from missing data.
- Keep list/detail navigation predictable. Back/Forward preserves filters, sorting, and pagination; modal dismissal restores focus to a sensible trigger or successor.
- Protect user work: retain valid input after errors, prevent duplicate submissions, and keep pending actions understandable. Warn about unsaved work only when it would actually be lost.
- Use confirmations for consequential, destructive, or product-required actions. Name the target and consequence. Do not confirm every harmless click. Offer undo only when the operation actually supports it.
- Distinguish first use, no records, no matches, insufficient access, and failure in empty states. Provide a useful permitted next step when one exists; do not invent actions the user cannot perform.
- Use specific Georgian action labels. Avoid vague labels when context is ambiguous, generic motivational copy, and implementation terminology in product flows.
- Use motion to explain state changes, not decorate every interaction. Follow existing short transitions, preserve layout stability, and respect reduced motion.
- Preserve built-in shadcn/Base UI transitions, including right-side Sheet entrance and exit, unless the user explicitly requests a motion change. Keep the primitive mounted across open and close state changes and retain its content until the closing transition completes.
- While an attendance session is running, its action button shows a violet-purple and soft white gradient with visible drifting white particles clipped inside its rounded surface. Keep the dark label and focus ring unobstructed, pause motion during submission, and use a static gradient for reduced motion. The effect follows the active session rather than scheduled hours. Retain the shared raised press feedback and a subtle hover lift.

## Visual restraint and evidence

- Avoid generic dashboard ornaments: unnecessary metric cards, oversized headings, redundant descriptions, arbitrary charts, repeated icons, decorative gradients, and nested cards without a grouping purpose.
- Improve alignment, hierarchy, spacing, feedback, and interaction behavior before adding decoration. Preserve subtle 3D controls without spreading heavy shadows to every surface.
- Do not impose arbitrary symmetry or a preset grid when content needs a different hierarchy. Let real tasks, record structure, and reading order determine the layout.
- Use realistic, explicitly labeled fixtures in isolated previews and tests. Check long Georgian names, long labels, missing values, zero records, large counts, unusual durations, and narrow screens. Never fabricate live employee records to populate a screenshot.
- Review the rendered result when UI changes. Inspect the main task flow, both themes, keyboard focus, narrow layouts, zoom, overflow, loading, and errors. Code review and passing tests alone do not establish visual quality.
- Report what was actually inspected. If visual verification is blocked, state that limitation instead of declaring the screen visually verified. Resolve material visual issues before presenting the change as complete.
- Explain design choices through concrete user benefits and tradeoffs. Modern, beautiful, professional, and clean are goals, not evidence that an implementation meets them.

## Repository references

| Concern             | Reference                                                               | Reuse                                                          |
| ------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------- |
| Foundations         | `src/styles.css`                                                        | Fonts, semantic colors, radius and elevation tokens.           |
| Component setup     | `components.json`                                                       | Base UI/shadcn style, aliases, Tabler configuration.           |
| Buttons             | `src/components/ui/button.tsx`                                          | Variants, sizes, `depth="raised"`, focus and pressed behavior. |
| Tabs                | `src/components/ui/tabs.tsx`                                            | Selection, focus and raised active styling.                    |
| Approved tab strip  | `src/features/attendance/components/attendance-navigation.tsx`          | Rounded segmented appearance; compose the title above it.      |
| Tables              | `src/components/ui/table.tsx`                                           | Shared table structure and styling.                            |
| Data table behavior | `src/features/attendance/components/company-attendance-users-table.tsx` | Installed TanStack Table composition and server sort links.    |
| Pagination          | `src/components/ui/pagination.tsx`                                      | Shared navigation primitives and composition.                  |

References are not blanket approval of every surrounding implementation. For example, an existing submit-only list search still needs the debounced URL behavior above when that search is updated.

Feedback references: `src/components/ui/sonner.tsx` owns the shared Sonner styling, `src/components/ui/badge.tsx` owns status variants, and `src/components/ui/alert.tsx` owns persistent callouts. Reuse them rather than reproducing their styling inside features.

## Review before delivery

- Check the seven mandatory quality areas on the changed screen, including narrow layouts and both themes.
- Confirm one title, higher-level tabs below it, no routine page description, consistent gutters, and aligned controls.
- Confirm Data Table composition, shared pagination, raised buttons, approved tabs, Tabler icons, and semantic tokens.
- Confirm one toast per completed/failed action, truthful success timing, consistent badge meanings, appropriate persistent alerts, and inline validation. Verify that important information remains available after a toast disappears.
- Exercise loading, refetching, empty records, no matches, validation failure, forbidden access, failed requests, and pending actions as applicable.
- For growing lists, verify debounce, filter/sort resets, stable server ordering, totals, direct URLs, refresh, Back/Forward, page boundaries, and server authorization.
- Check keyboard access, focus, contrast, accessible names, Georgian copy, zoom, overflow, and reduced motion.
- Run task-appropriate checks. Prefer behavior tests for URL state and server scope; do not add tests that only mirror styling classes. Report verification and limitations accurately.

## Updating this guide

Day-off requests use one date picker labeled `თარიღი`; vacations use separate start and end date pickers. Apply this distinction to employee submissions and reviewer date changes. Switching a vacation to a day off retains the start date as the single selected day.

When the user changes a shared UI standard, update this file instead of creating a competing design manual. Increment its version, update the date, and record the substantive decision below. Update references when files move. Carry accepted rules into shared primitives when implementing them, with verification proportional to their reach.

## Payroll configuration

Payroll tabs use compensation-specific Tabler icons in this order: **თვის ხელფასები**, **ანაზღაურება**, **ბონუსები / პრემიები / ჯარიმები** and **წესები**. Choose a payroll month with the shared month-name picker: year arrows and a three-column grid of Georgian month names, with no day grid. Choosing a month applies it immediately. Payroll filters use the compact, rounded Jobs toolbar styling and wrap within the available width. Give payroll alerts an icon that matches their severity. Show the month status in the toolbar after finalization. Use one tab and one entry sheet for bonuses, premiums and fines.

Use an 8px gap between the payroll filters and table results.

The live salaries table leads with the employee and status badges, then the salary column, bonuses, premiums, fines and a bold total. The **დღის მონაკვეთები** switch replaces the salary column with the day-part bands and shows worked hours under the total. Show the automatic rest-day bonus as a note under the bonus amount. Use a yellow badge for pending attendance reviews, orange badges for setup problems and undated lines, the secondary **მიმდინარე** badge while the month is in progress and the green **მზადაა** badge afterwards. Never imply that a live amount was paid.

### Payroll review sheet

A live salaries row opens the employee's review sheet. Its fixed header holds the avatar, name and pay term. The month stepper heads the calendar card in the body: the shared month-name picker on the start side and the previous and next arrows together on the end side, like a calendar title. The stepper changes the page's `month` search parameter, so the table behind the sheet follows, and it is disabled while a decision saves. A month change clears the week and day but keeps the half, the review filters and the scroll position; the previous month stays visible at half opacity and inert until the next one loads, so the arrows never move under the pointer mid-load. Day cards carry the same three-dot attendance menu as the attendance calendar, labelled დროის შესწორება, on the first card of each day with a correctable session; it opens the shared დასწრების ჩანაწერი sheet. Corrected hours are typed as სს:წწ, like every other duration, never decimal hours.

The summary leads with one total and one review badge for the visible scope (yellow **N გადასამოწმებელი** or green **მზადაა**). With `payroll.read.all` the total is labelled **სულ** and a row of small chips spells it out as **დასწრებით** plus **ბონუსები** and **პრემიები** minus **ჯარიმები**, leaving out kinds without lines. Without that permission, or while a part is unknown, the attendance amount leads under **დასწრებით**. Worked time and full shifts sit under the total as quiet captions. The pay bands share one bordered panel with hairline dividers; the fifth (GPS) tile spans the row on phones. The GPS tile and the GPS column show approved GPS pay as part of the total, labelled **დადასტურებული**, with waiting items named below as **მოლოდინში (N)** and kept outside it. Waiting GPS review items are muted and say **დადასტურებამდე ჯამში არ შედის**; after approval they show a normal amount and the clock-in time they replaced. The live table adds a purple **GPS მოლოდინში (N)** badge after the row status, never in place of it. Below them a collapsed card lists the scope's dated bonuses, premiums, compensations and fines with their signed amounts and net effect. Compensation lines say they belong to the final settlement and stay out of the total, and undated legacy lines appear only in the whole-month view.

The filter toolbar is the first thing in the sheet body, above the summary, and puts review status first: three chips (ყველა, გადასამოწმებელი, მზადაა) with count pills; the sheet opens on გადასამოწმებელი while anything waits, in one row at touch height on phones, with tighter padding there so all three fit at 360px. A yellow count pill marks outstanding reviews. One period select replaces the separate period tabs and week select, offering the whole month, each half and each calendar week. The type select sits beside it, followed by a reset action that is icon-only on phones. The toolbar sticks to the top of the sheet from `sm` up and scrolls away on phones.

Day cards sit on a surface a step darker than the sheet (`bg-background/70`), so they separate from it while the inset time panel stays lighter. They carry no side accent: a waiting card gets a yellow border, a voided card a muted surface, and every other state is named by a single status badge. Cards sit inside their day: each week is one grouped list on a card surface with hairline dividers, and each day is one accordion row with the date, a yellow **N გადასამოწმებელი** badge and the entry kinds on the left and extra pay over worked time on the right; a fixed-salary day without extra pay shows the time alone. One day is open at a time and its panel holds the cards on a muted surface. Inside a day the card heading names the item kind instead of repeating the date, and a session strip appears once per day; its part link opens the other day. A progress bar leads the list, and settled entries hide behind one ghost button below it while the waiting filter is on. The amount and time sit on the right. Flags appear as one compact warning Alert. Overnight session strips and band rows share one inset time panel; the strip slot stays swappable for another design. The footer joins the rate and schedule facts with history and the review action, which is primary **გადამოწმება** while an item waits and outline **კორექტირება** afterwards. The day total row is omitted because the heading already shows it, except when HR changed the amount.

Above the days, **მსგავსი შემთხვევები** shows waiting items that share a kind and reasons as smart-list tiles in a two-column grid (one column on phones; a lone last tile spans the row). The heading row adds the item and group count. Each tile is one raised outline button: the kind's icon in a yellow circle and the count as a large number on top, the kind label, each reason on its own line clamped to two lines, and a footer with the day numbers (six, then +N) and a primary **ერთად გადაწყვეტა** caption with a chevron. There is no keyboard shortcut hint in the sheet. Its dialog uses choice cards, lists the affected days as chips, requires a reason and names the count on the primary save button. The month or a half shows a borderless month calendar in the summary: weekday initials, day numbers with a status dot, a filled primary cell for the picked day, out-of-scope days faded and disabled, and a dot legend.

The adjustments table keeps each employee row one line tall: the **ჩანაწერები** cell is one quiet ghost trigger: a small list icon tile, the line count with the span of dated days under it, and a chevron that turns while open. It shows a hover and focus surface instead of a boxed button in every row. An orange badge under it gives the number of undated lines. The trigger opens a popover listing every line in date order with its kind, date, note and signed amount, with undated legacy lines last under an orange **თარიღის გარეშე** badge. The adjustments sheet shows one section per kind (bonus, premium, compensation, fine) in that order, always visible rather than split into tabs, so the whole month and any validation error stay in view. Each section has its kind's icon, line count, signed subtotal and its own **დამატება** button. Lines are compact rows of date, amount with a ₾ suffix, optional note and a remove button under shared column headings. On phones the column headings give way to a label on each field: the date and remove button share the first row, the amount and note the second, a rule separates lines, and the add buttons become icon-only so titles and subtotals never wrap. The net effect on pay sits under the sections, red when negative. Each line has a required date limited to the earning month.

Use the semantic red text token for nonzero fines in the management payroll tables. Keep zero fines neutral. Tint the employee salary directory’s `განსასაზღვრი ხელფასი` summary card when its count is above zero.

Use the compact `თვე`, `1/2` and `2/2` tabs for payroll periods and keep the choice in the URL. Show the day-part and **მხოლოდ გადასამოწმებელი** switches as rounded pills in the same toolbar. On mobile, group employee search, the month picker and sorting in the collapsed `ფილტრები` Accordion, using the Jobs filter style. Show the selected month on the trigger. Give the period tab strip and switches the full available width on mobile.

The management salary detail uses the full available content width. When the employee has no employment start date, show a warning Alert titled **დასაქმების თარიღი არ არის მითითებული** above the salary cards. In **თვის ხელფასები** the same case shows that orange badge with a plain **თარიღის დამატება** link below it. People with `employees.employment.manage` open the employees feature's own start date form from either place without leaving payroll; others see no link, and the Alert tells them that HR adds the date. The empty salary card on management pages says the salary is not defined yet; only the employee's own page asks them to contact the accountant. Give the current agreement more emphasis than the scheduled change. Show salary history as a table on wider screens and as stacked entries on narrow screens so dates, amounts and audit details remain readable.

Use the full available width on the employee's own salary page and lead with one current-pay card. Label the amount type **თანხის ტიპი**. Show the next salary change as a compact notice only when it is scheduled. Show payout totals without repeating **ხელზე ასაღები** in the desktop table and narrow statement cards. Mark each recently recorded payment with a subtle green tint and the **ახლახანს გაცემული** badge for 24 hours after recording. Keep the indicator static and let it expire while the page is open. Place salary change history in a closed-by-default shadcn Accordion and keep it open during history pagination.

On the employee's own salary page, place the **გამომუშავებული ხელფასი** card after the current agreement. Put the period tabs and month picker at the top, then the month name with a secondary **წინასწარი** or green **საბოლოო** badge and a one-line explanation. Lead with the total, then four tiles for salary, bonuses, premiums and fines. Show worked time under salary and the automatic rest-day bonus under bonuses. Follow with the day-part tiles, the dated lines (green bonus, blue premium, red fine badges with signed amounts) and a closed-by-default worked-days Accordion. Never imply that a preliminary amount was paid.

Editors see the rates tab as two columns from `xl`. On the left, one card holds the rule groups behind an internal rounded tab strip, ordered by who a rule affects: **საათობრივი** (clock-in), **GPS სამუშაოები**, **ფიქსირებული ხელფასი** and **გადამოწმების ზღვრები**. Each panel opens with one line naming who it affects. On the right, a **მოქმედი წესები** status card shows when the rules in force started and the current month. Under it, each scheduled change appears as a yellow start-month badge with only the values it changes. Editors with nothing scheduled see the header alone. Below the status card, the save panel (start month, change preview, reason and a full-width save button) stays pinned. On smaller screens the column follows the tabs. Keep hidden panels mounted so unsaved values and errors survive switching. A tab shows a blue count of its unsaved edits and a red dot when it holds a validation error. A failed save opens the tab holding the first invalid field and focuses it. On narrow cards the tabs form a 2x2 grid with short labels, and medium cards keep short labels in one row. The clock-in and GPS panels share one row layout so their columns line up: the day part with its time window, the start time and the coefficient. Column headings appear once on wide cards, and each field gets its own label on narrow ones. Daytime shows a dashed read-only **საბაზისო** token. A changed field is tinted and shows its current value. People who cannot edit see the status card with a table comparing the clock-in and GPS counters in place of the form.

`/manage/payroll/settings` was retired with payout recording and redirects to the rates tab.

| Version | Date       | Decision                                                                                                                                                                                                               |
| ------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1       | 2026-11-06 | Established mandatory design quality, shadcn Data Tables and pagination, debounced server lists with URL state, title-first approved tabs, title-only page headers, and shared subtle 3D buttons.                      |
| 2       | 2026-11-06 | Added explicit Sonner success/error feedback, semantic badge colors, persistent alerts, shared-component requirements, task-flow safeguards, visual restraint, realistic edge cases, and rendered-UI evidence.         |
| 3       | 2026-11-06 | Use link-style sortable table headings with direction indicators instead of raised button surfaces.                                                                                                                    |
| 4       | 2026-11-06 | Omit redundant instructional text from intuitive interfaces; retain helper copy only for meaningful ambiguity, constraints, or error prevention.                                                                       |
| 5       | 2026-11-06 | Use title-only headers for simple form dialogs, visible required-field asterisks with accessible semantics, and plain optional-field labels.                                                                           |
| 6       | 2026-11-06 | Added the shared orange warning Alert variant; address-lookup fallback uses its compact layout and polite status semantics.                                                                                            |
| 7       | 2026-11-06 | Show address-verification info alerts only for automatic fills; manual edits and existing saved jobs do not show this reminder.                                                                                        |
| 8       | 2026-11-07 | Give job types distinct blue/purple/neutral colors while retaining a separate status indicator and accessible labels on map pins.                                                                                      |
| 9       | 2026-11-09 | Place employees, company attendance, company timesheets, and attendance rules in team management with explicit HR access; omit empty administration navigation and obsolete route aliases.                             |
| 10      | 2026-11-09 | Expose platform account access and role permissions under administration; label planned platform pages and list concrete future capabilities without simulated controls.                                               |
| 11      | 2026-11-09 | Use the combined Tabler up/down sort icon and a three-dot menu for account-access row actions, preserving accessible sort state and protected account rules.                                                           |
| 12      | 2026-11-09 | Remove teams and team-management workflows; name management navigation for employees and retain direct employee-to-reviewer assignments.                                                                               |
| 13      | 2026-11-09 | Omit route-changing tabs that duplicate separate sidebar destinations; retain section tabs where sidebar navigation does not already expose those views.                                                               |
| 14      | 2026-11-09 | Consolidate attendance and monthly hours under the selected employee in დასწრებები; remove the standalone company-timesheets route and use local detail tabs.                                                          |
| 15      | 2026-11-09 | Use one attendance directory and employee detail for company and assigned-manager workflows; omit duplicate management attendance, exceptions, and timesheet pages while retaining scoped review controls.             |
| 16      | 2026-11-09 | Shorten the employee-management sidebar group label to მართვა.                                                                                                                                                         |
| 17      | 2026-11-09 | Move attendance rules from the sidebar to a permission-gated top-right action on დასწრებები, preserving the protected rules route. Configuration-only users can reach that action without requesting employee records. |
| 18      | 2026-11-09 | Use /manage/attendance for attendance and employee detail; replace the scheduling placeholder with the working work-schedule/settings page at /manage/schedule and remove the attendance shortcut.                     |
| 19      | 2026-11-09 | Organize employee attendance around one work date, defaulting to company-local today; use shared date controls and one table instead of repeated day cards and sorting controls.                                       |
| 20      | 2026-11-09 | Use one calendar date for day-off requests and date ranges for vacations, including reviewer date changes.                                                                                                             |
| 27      | 2026-11-10 | Use coordinated blue and purple accents for the personal schedule, with a restrained gradient for today and matching mobile colors.                                                                                    |
| 28      | 2026-11-10 | Associate the today panel start time with warm morning colors and the end time with evening blue, preserving readable text and vertical order in both themes.                                                          |
| 29      | 2026-11-10 | Use a sunlit sky-to-night today panel with quiet stars and matching daylight-to-evening weekday blocks.                                                                                                                |
| 30      | 2026-11-10 | Keep jobs-map buildings flat initially and provide an independent 3D toggle that survives map style and full-screen changes.                                                                                           |
| 31      | 2026-11-10 | Keep dark-map country borders high contrast and fully opaque across zoom levels, preserving provider boundary data and disputed-line patterns.                                                                         |
| 32      | 2026-11-10 | Use the full available width for employee profiles, matching right-side sheets for employee creation and profile editing, and რედაქტირება for the leave-balance action.                                                |
| 33      | 2026-11-10 | Use a four-second bottom-right toast for live announcements and an accessible unread navigation dot, without replaying historical alerts on reconnect.                                                                 |
| 34      | 2026-11-10 | Extend live announcement toasts to 6 seconds while retaining bottom-right placement.                                                                                                                                   |
| 35      | 2026-11-10 | Use an employee announcement reading feed, preserve the management delivery table, and queue immediate/sign-in modal announcements with next-sign-in reminders after dismissal.                                        |
| 36      | 2026-11-10 | Restore the employee announcement table while keeping delivery details exclusive to management.                                                                                                                        |
| 37      | 2026-11-11 | Remove personal read status from the management announcement table while retaining it for employees.                                                                                                                   |
| 38      | 2026-11-11 | Remove employee control over complaint visibility and recipients; route submissions through the server-owned HR workflow.                                                                                              |
| 39      | 2026-11-11 | Show complaint live toasts and persistent unread dots in the management navigation, including the collapsed group; include administrators in ordinary review delivery.                                                 |
| 40      | 2026-11-11 | Exclude closed and resolved complaints from the management unread dot while retaining unread inbox history; reopening restores eligible unread state.                                                                  |
| 41      | 2026-11-11 | Simplify complaint sheets to status and one shared comment composer, remove assignment UI and redundant metadata, and guarantee Georgian complaint dates.                                                              |
| 42      | 2026-11-11 | Omit explanatory visibility text from the complaint submission form.                                                                                                                                                   |
| 43      | 2026-11-11 | Acknowledge notifications atomically with successful review actions for the acting account only; preserve other unread complaints and recipients.                                                                      |
| 44      | 2026-11-11 | Put the complainant name and shared avatar in the first column of both complaint tables, matching employee table spacing.                                                                                              |
| 45      | 2026-11-11 | Group complaint detail sheets into a details card and one conversation card containing status controls, comment input and history.                                                                                     |
| 46      | 2026-11-11 | Open complaint details from the whole table row while preserving title links, text selection and nested control behavior.                                                                                              |
| 47      | 2026-12-08 | Show per-account complaint row dots: red ახალი საჩივარი until a reviewer opens it, sky ახალი კომენტარი for later activity by others, with a legend; add a personal complaints navigation dot.                          |
| 48      | 2026-12-08 | Default the complaint review status to განხილვაში, allow resolving new complaints directly and explain each status outcome under the select.                                                                           |
| 49      | 2026-12-08 | Warn about complaint changes only before a status change; mark live-arrived history entries from others with a 12-second ახალი badge.                                                                                  |
| 50      | 2026-12-08 | Present complaint comments as one chat card (thread oldest first, composer below) and badge entries new since the last read on both sides.                                                                             |
| 51      | 2026-12-08 | Remove ახალი from the reviewer status select for new complaints; a reviewer's first answer always changes the status.                                                                                                  |
| 121     | 2026-12-18 | Payroll review sheet: open on waiting items, list one accordion row per day with one day open, add a month calendar with status dots, a progress bar and bulk decisions by shared reason.                              |
| 122     | 2026-12-19 | Payroll review sheet: filters first in the body, the month stepper heads the calendar card and keeps the previous month dimmed while loading, similar cases become smart-list tiles, J/K shortcuts removed.            |
| 123     | 2026-12-25 | Account access editor: role cards, permission rows that state the result and its source, three fixed self-explained choices, and a footer that counts the effect before saving.                                        |

## Employee creation and day-off allowance

- Open employee creation in a right shadcn Sheet from the page action; the employee list uses the full available width. Keep the form scrollable and preserve the one-time activation-code dialog.
- Place the labeled role checkbox group in a shared shadcn Card in employee creation, employee editing and access administration. Use two columns when the card has room and one column in narrow layouts. Require at least one role and show only roles the current employee manager can select. Keep legacy owner role edits in access administration.
- Show the optional employment start date in employee creation for managers with employment-date permissions. Use the shared Georgian date picker with an empty initial value.
- Employee profiles also use the full available content width. Profile editing opens in a matching right shadcn Sheet, with the same desktop width, full width on mobile, a fixed title header, and a scrollable form. Label the leave-balance action რედაქტირება.
- Schedule settings define the starting day-off allowance (initially 3) and a toggle for calendar-year resets. Employee creation inherits the company default with an optional override. Employee profiles show remaining days and permit authorized HR adjustments through the ლიმიტების რედაქტირება dialog with grouped Day off and შვებულება fields, required red asterisks, and an optional reason. The vacation limit includes the day offs, so the profile shows it as წლიური ლიმიტი: 24, მოიცავს 3 Day off-ს. Approved day offs consume one day from both balances; vacations consume the combined vacation balance.

## Schedule settings organization

- Group `/manage/schedule` into the rounded tabs განრიგი, დასვენება და შვებულება, and დასწრების წესები below the page title. Show one settings group at a time and preserve unsaved form values while switching tabs. Keep each form save action beside its own content.
- Keep settings cards concise: use clear labels and at most a short, decision-relevant helper. Avoid introductory paragraphs that repeat the fields. Preserve essential consequences such as annual reset timing and continued attendance tracking. Bound narrow policy forms rather than stretching them across the page.

- The personal vacation page shows დასვენების დღეები in a compact blue shadcn Badge and available paid შვებულება in a purple Badge, measured in working days. Show the included day offs as a muted (3 Day off) at the end of the შვებულება chip and before 24 / 24 on the dashboard Day off და შვებულება card, with screen-reader text მოიცავს 3 Day off-ს. Do not add a separate explanatory line. Omit other annual-limit, reset-date, and approval-deduction explanations from this summary.

- The allowance settings tab includes the annual paid-vacation default, initially 24 working days and never below 24. January 1 adds each employee annual vacation allowance while preserving unused days. Keep the vacation addition separate from the day-off reset toggle.
- Do not request a change reason when saving company leave limits, attendance warning thresholds, or attendance reviewer assignments. Record these changes in the audit log with an automatic reason.
- Security policy settings and device approval, rejection, and revocation dialogs have no reason textarea. Retain actor, target, status changes, and automatic descriptions in the audit log.
- Admins, owners, and HR can explicitly approve their own pending browser through the existing device review confirmation dialog, using `attendance.devices.approve.self` alongside device-management permission. Label the row action `საკუთარი მოწყობილობის დადასტურება`; never approve automatically on sign-in. Keep other self-review actions restricted. Record self-approval in the audit log and preserve IP, Passkey, account-status, and current-permission checks.
- Account security uses a bounded layout with the current browser summary before the device history Data Table and a compact password Card. Show device approval and Passkey status separately. When required by company policy, offer the same Passkey setup directly on the clock screen; enrollment must retain HR approval and must never automatically record attendance. Start native enrollment only after the employee selects its action.
- The clock setup prompt contains a contextual Alert and a `მოწყობილობის აქტივაციის მოთხოვნა` button for every new browser, including the first. Sign-in automatically identifies the browser but never submits an HR activation request. Clicking the action submits it; afterward show a disabled `მოთხოვნა გაგზავნილია` button while HR review is pending. In Passkey mode, also offer `Passkey-ის დამატება` after the activation request when no key is saved. Omit browser identity, device-state badges, and configuration links from the clock prompt. The full device summary belongs on account security. Reapplication is explicit for rejected and revoked browsers, with existing keys retained.
- Token-only verification never asks employees to create a key or enter a browser name. Newly identified inactive browsers do not appear in the HR request list or device history until an employee requests activation; they remain visible in their own current-browser summary. Use two switches labeled `ტოკენით გადამოწმება` and `დამატებითი გადამოწმება (Passkey)`. Passkey adds to token verification and is unavailable until token verification is enabled. Turning token verification off also turns Passkey off; turning token verification back on leaves Passkey off. IP rules apply independently. When enabled, Passkey requires both checks and never falls back to token-only verification.
- Bound security settings to a readable content width, with separate Cards for verification settings and network access. Default new policies to automatic browser approval with Passkeys off. Use compact setting descriptions and a right-aligned save action. Device management opens with all devices and uses rounded status tabs, including active registrations with a revocation action. Its Type column reflects the active server policy: blue `Token`, purple `Token + Passkey`, or a secondary `გამორთულია` Badge. Show saved credential presence separately; a retained Passkey must not make a token-only activation appear to require Passkey.

## Sick leave

- Use leave as the umbrella feature. Personal navigation is არყოფნა and management navigation is არყოფნების მართვა. The request type ბიულეტენი means დროებითი შრომისუუნარობა.
- Sick leave opens with a start date and displays მიმდინარე until an end is recorded. Use a local shadcn dialog to record ბიულეტენის ბოლო დღე. Keep diagnosis optional and unnecessary, retain the shared HR review flow, and show sick-leave-specific dashboard and work-confirmation copy. Preserve day-off and paid-vacation badges without introducing a sick-leave allowance.
- Leave forms with an end date show one info Alert under the dates stating that the end date is itself a day of leave and naming the first day after it (`lastLeaveDayNote`). Approved rows on `/manage/leave` offer **შესწორება**, which opens a local dialog for the dates only.

## Complaint submission

Employees submit the complaint topic, description and category. Do not expose visibility or recipient selectors to employees. The server routes new complaints to HR, administrators and the owner; supervisors receive access only after explicit assignment. Do not show explanatory visibility text in the submission form.

Omit the visibility and assignee columns from the employee complaint table. Retain the underlying access and assignment rules and the management table's review context.

Complaint live notifications use one generic six-second Sonner toast with a view action and an accessible unread red dot beside the management complaint entry and its collapsed management group. Restore unread state on reconnect without historical toast replay. The management dot counts only unread active complaints. Closing or resolving a complaint removes it from that dot, while unread notification history remains in the bell. Toast dismissal and bell read controls do not mark a complaint read; only opening its detail sheet does.

Complaint tables mark unread rows with a status dot on the top-right corner of the complainant avatar, using the shared AvatarBadge with a card-colored ring, never a numeric badge. A red (`bg-destructive`) dot labelled ახალი საჩივარი marks a complaint the reviewer has never opened. A sky (`bg-badge-sky`) dot labelled ახალი კომენტარი marks a reply, status change or reassignment by someone else since that account last opened the complaint. Each dot is decorative inside the hidden avatar, with a Georgian screen-reader label beside the complainant name; the title link keeps its plain name. Show a compact legend above the pagination for the dot kinds present on the page and hide it when nothing is unread. Management rows follow the navigation dot: completed complaints and the reviewer's own changes never light them. The employee table shows the sky dot on their own complaints, including completed ones, and the personal საჩივრები navigation entry shows a red dot while any own complaint has unread reviewer activity. Receipts are per account and server-side; lists, loaders and prefetches never acknowledge, and all tabs reconcile through the complaints live topic.

Complaint sheets use a consistent medium width, a fixed title header and a padded scrollable body. Keep the original complaint, one status-and-comment review form, and a compact conversation/history. The review status select defaults to განხილვაში, never offers ახალი for a new complaint, and shows a short Georgian description under it of what saving will do, so მოგვარებული (fixed) and დახურული (ended without a fix) are never confused. Do not interrupt a comment-only draft with a stale-data warning; show it only before a status change, with the action გასაგებია. Entries from other people that are new since the reader's last visit, or arrive live, carry only a sky-blue dot (matching the list's ახალი კომენტარი dot) on the bubble's top-right corner, with hidden Georgian text ახალი for screen readers and no visible badge. It fades in (static under reduced motion) and disappears after 12 seconds. Both sheets show comments as a chat: one card with the thread read oldest to newest, Georgian day separators and the composer at the bottom. Own messages sit right in a subtle accent-tinted bubble without an avatar; other people's messages sit left in a muted bubble with avatar and name shown once per consecutive run. Bubbles show only the time; the full date is in the time tooltip and the day separator. Status-change comments appear as ordinary messages without a status badge inside the bubble; the sheet header shows the current status. Registration is a centred pill. Omit action menus, reviewer assignment controls, redundant visibility/assignee metadata and duplicate comment forms. Employee detail has one comment field. Display complaint timestamps with explicit Georgian month names and company-local 24-hour time; do not rely on browser Georgian ICU support. Show history pagination only when multiple pages are needed.

Successful complaint review actions mark existing notifications for the acting account and that complaint read and advance that account's read receipt. Clear that account's management dot when no other active complaint is unread for it. Preserve other recipients and unread complaints, and show the dot again for new replies.

Personal and management complaint tables put the complainant first, using the existing employee avatar plus full-name composition. Show the profile image when present and Georgian initials otherwise. Match the employee tables for column padding and row density.

Both management and employee complaint detail sheets use two shared shadcn Cards: the first groups title, description, author, date and status/category details; the second holds the comment thread followed by the composer and status controls (when authorized). Keep the conversation inside one card rather than separating its form from its entries.

Complaint table rows open the detail sheet when clicked on non-interactive content. Preserve real title links for keyboard access and native new-tab behavior. Ignore modified clicks, text selection and nested interactive controls; retain semantic table rows and use the title link as the keyboard target.

## Job details

Editing job details and reopening completed or rejected jobs belong to the job's stored creator and administrators/owners with the explicit `jobs.edit.all` permission. Hide these actions for other users, including other supervisors and sales managers, and repeat ownership/permission checks on the server. Keep production completion and assigned-worker progress available. Reopening retains its required reason and audit history and clears the assignee without changing the creator. In the jobs relationship filter, offer `ყველა სამუშაო`, `ჩემზე მინიჭებული` and `ჩემთან დაკავშირებული`. The related option includes jobs created by or currently assigned to the signed-in account across map/list results and counts; retain the assignment-only option's existing meaning.

Creating and editing a job require an explicitly selected valid calendar deadline, with a visible required marker and inline Georgian validation. Enforce it in both forms and their server schemas. Historical undated jobs remain readable, but saving an edit requires a date. Required date pickers do not offer a clear action. Job modals use the shared dialog's default blurred backdrop.

Completed job pins are shown by default in green. Offer a completed-work toggle in the map controls card to hide or show them, retaining the job-type icon and a matching legend entry. Other jobs use the Tabler briefcase icon. Group map controls in a shadcn Card at the upper right, collapsed by default. Put the expand/shrink map action first at the top of the opened card. Its top-left handle slides the card right to collapse it, keeping the handle visible. Use a subtle 200ms transform transition, honor reduced motion and make collapsed tools inert and hidden from assistive technology.

Map icon controls use the opaque `outline-solid` button variant, with a solid popover surface in both themes and the shared raised treatment. Search starts collapsed as a search icon. Opening reveals the mounted field to the right from this fixed origin; closing retracts it to the left in 200ms without scaling text or losing the query. Return focus to the opening button on collapse, make hidden fields inert and respect reduced motion. The map legend uses one Card with a titled header, responsive groups for job types, workflow states and attention indicators, and a separate GPS footer when authorized. Show job types, the office, completed jobs and GPS states as smaller copies of their real map pins, with the same shape, colors and icon, never as generic swatches. The GPS group also explains the dashed line from a moved pin to its real position. Preserve all category colors and indicator meanings.

Active map-layer toggles, including objects, use the primary button variant. Map HTML markers, popups and controls inherit the app's existing `--font-sans` family without loading additional font files. Keep the basemap's glyph fonts for canvas-rendered street and place labels. Prepare the initial jobs camera as soon as results are ready, before the basemap loads, and attach markers only after the map's load event so pins do not float over its loading state. If results arrive after map load, center them smoothly. The show-all-jobs action uses MapLibre's built-in 500ms eased camera transition, with instant positioning for reduced motion. Do not add per-frame React updates or recreate markers for camera movement; live result updates preserve the viewer's camera.

Creating or editing a job requires a trimmed, nonempty address, even when exact
map coordinates are supplied. Mark the field required and show its Georgian
validation error inline. Failed address lookup still permits manual entry;
coordinates never substitute for the readable address.

Job forms validate on the first submit attempt, then revalidate on change.
Untouched fields stay free of validation errors before submission, including
during address suggestions. A late suggestion must clear a submitted address
error when it supplies a valid value.

Job notifications show the job title, creator, address and any deadline in the
bell popup and inbox. Preserve readable line breaks and safe bounded previews.
Their links open the exact job in list-view details, with its title in the sheet
header and its visible row highlighted through the shared selected-row state.

New jobs refresh authorized lists and maps through the existing shared live connection,
respecting the viewer's filters. At `/admin/settings/notifications`, notification
administrators select which roles receive all job events: creation, detail edits
and status changes. Use a labeled shadcn Checkbox group with an explicit Save
action. Production specialists, supervisors, sales managers, administrators and
owners are selected by default; an empty selection disables all job notifications.
Notify active accounts in any selected role once per event, excluding inactive
employees. Administrators and owners also receive their own job actions in the
inbox when selected; retain their existing action toast instead of duplicating it
with a live notification toast. Other roles do not receive their own actions.
Role selection never changes job visibility or grants job
permissions. Preserve Georgian outcome toasts and atomic before/after audits.

Group job information, nonempty instructions and change history in separate cards in both the map panel and list sheet. The information card shows location, the job creator's name under სამუშაო დაამატა and deadline. Omit the responsible-person row from this card; retain execution ownership and permissions internally. The planned employee crew remains in its own card. Keep the next permitted progress action visible, and place editing, directions and other permitted transitions in an accessible actions menu. Show the latest three history entries by default and let users expand the remaining loaded entries. Do not repeat the latest change in the information card.

Assignment-change history shows exactly two lines: შემსრულებლები: followed by the saved employee count, then GPS: followed by the saved device name or არ არის მითითებული. Omit team information and sentence-ending punctuation from this summary. Format existing entries from their immutable assignment snapshots without rewriting their audit evidence.

In job history, a status transition back to pending reads `თავიდან დაგეგმილი`; the current pending status remains `დაგეგმილი`. Keep creation and editing labels distinct. Timeline dots and their outgoing line segments use the existing semantic foreground colors: blue for creation and starting travel, orange for arrival, violet for reopening, red for rejection and green for completion. Detail edits stay neutral. Use a quieter tint of each dot color for its connector and omit the connector after the last visible event. Keep labels, actor, date and reasons readable so color is supplementary, and share this presentation between the map panel and list sheet.

Jobs filters use fully rounded pill controls, including search, the date range, selects and clear action. Keep filter controls 36px high (`h-control-md`) on both mobile and desktop, with compact 12px mobile trigger text (`text-xs md:text-sm`), 14px mobile icons (`size-icon-sm md:size-icon-md`), and 8px spacing (`gap-control-gap`) between controls inside the collapsed mobile `ფილტრები` accordion and desktop toolbar. Apply this same compact 36px mobile filter-control sizing consistently across filtered pages. Preserve complete Georgian option labels, iOS focus-zoom-safe text input sizing (`text-base md:text-sm`), and the shared raised control treatment. Use a 12px gap between the filter block and map/list results.

The attendance status filter gives every option, and the closed filter, a small icon tile in the tone of that status's badge in the table; the text stays neutral, and statuses without a colored badge stay gray. Keep the tile colors on the highlighted option. Do not add colored tiles to sorting or other filters whose options are not statuses.

GPS device cards stay compact. They lead with a round badge in the colors of the tracker's map pin (emerald live, dashed amber stale, muted when off or without a position) and with the same short label, then the name with the identifier and phone below it. A badge appears only when the tracker is off or has no position; the pin color and last contact date cover its age, with the age kept for screen readers. Battery, speed and satellites share one quiet muted strip above a single last contact row. Coordinates belong to the history page. The top right corner holds bare history and three-dot menu icons without borders or backgrounds; the menu has **რედაქტირება** and the red **წაშლა** action, and viewers without management access see no menu. Pressing the card body scales it slightly, without movement under reduced motion. Explain a single field with `InfoPopover plain` beside its label: only the info icon shows, without a button frame.

Tell trackers apart on a map by a short label inside the pin, never by a color per device: pin colors already mean live or stale, the corner dot means battery, and job pins own the remaining hues. The label is the last number in the device name (at most three digits), or the first letters of its first two words. Tracker pins that would overlap spread sideways into a row in their left-to-right order; each moved pin has its own dashed line and dot, in that pin's color, leading back to its real position. The lines curve below the pins, deeper for a larger shift, so lines to one spot stay apart, and the row closes as the map zooms in. On the Jobs map, trackers also move aside for job, office and found-address pins, which always keep their exact place; among tightly packed jobs without a nearby gap a tracker stays at its real position. Selecting a tracker centers its moved pin and lowers it on short maps, so the whole popup fits on phones. A hovered or keyboard-focused marker rises above every other marker on all maps, so its label is never covered, while markers and popups stay below the map controls.

GPS device history puts its filters (date range pill, minimum stop select and clear action) in the Jobs filter style below the page title, inside the collapsed `ფილტრები` accordion on mobile. The minimum stop select reads **მინ. გაჩერება: N წთ** and explains inside its list that shorter pauses count as part of the trip. There are no Last 3 Days or Last 7 Days shortcuts and no raw report table. The route map uses the Jobs map proportions and the shared collapsible `MapToolRail` (expand to a full-screen dialog, fit route, places, 3D buildings, stop markers, zoom), with the trips and stops timeline as the right-hand panel. The playback bar floats over the bottom of the map as a translucent panel from `sm`, leaving the attribution corner clear, and sits below the map on phones. Period stat cards and then telemetry and diagnostics follow below the map. Selecting a timeline entry or a numbered stop marker moves playback to its start; during playback the active entry stays visible inside the timeline without scrolling the page.

Use one Jobs dropdown on the map and list for standard sort choices, upcoming deadlines and overdue work. Show the active deadline option in the trigger. Selecting a sort choice restores the previous creation-date range.

The jobs date-range popover is compact: 512px wide on desktop with two 32px-cell months and one full-width month on mobile. Place the title and month shortcuts in one header row, tighten week spacing, and group whole-month selection with the selected range. Keep the calendar inside a centering wrapper so Field's full-width child rule cannot stretch its day cells. Preserve readable Georgian labels, larger mobile footer actions and viewport-bounded scrolling when space is limited.

## Notification acknowledgement

The notifications page stacks the mark-all-read and delete-all actions in separate full-width rows on mobile, with single-line labels. Desktop keeps them side by side. Both filter tabs share the full content width on mobile and use the compact strip on desktop. Each notification places its icon, timestamp and actions above its full-width title and description. On desktop, show direct read/unread and delete buttons with transparent backgrounds at rest and the shared shadcn ghost hover style. Keep both states flat. Preserve visible focus rings, Georgian accessible names and tooltips. Below the application shell's 768 px mobile breakpoint, use a three-dot shadcn dropdown menu with the same actions. Mobile menu triggers have no background or shadow, including when open or hovered, while retaining their touch target and focus ring. Both layouts retain delete confirmation, Georgian labels, pending feedback and keyboard access. Preserve the compact notification bell preview layout.

A notification about another person shows that person's name on its own line below the title, with a user icon and a screen-reader prefix თანამშრომელი. The server resolves both the name and the target page at read time and omits them when the reader can no longer open that person's records; the recipient never sees their own name repeated. A notification with a target page is one stretched link covering the whole card, in both the bell preview and /notifications. Opening it marks only that notification read without a success toast, closes the bell preview and refreshes the unread count; a failure shows an error toast. Notifications without a page stay plain text. Row read/unread and delete buttons stay above the stretched link.

The notification bell toolbar uses ყველა შეტყობინების ნანახად მონიშვნა and marks all of the signed-in account's unread notifications read, including older pages. Its enabled state follows the full unread count. The bell dot remains only while unread notifications exist; row controls continue to mark individual entries.

## Attendance directory navigation

The management device table shows the latest decision actor and timestamp together in a `გადაწყვეტილება მიიღო` column, alongside the existing status. Pending requests show that a decision is awaited; never infer a reviewer from the employee identity or current viewer. Preserve approval, rejection, revocation, and self-approval attribution from the persisted decision fields.

The attendance clock enforces an 18-hour combined limit for its retained work date, excluding clocked-out gaps and preserving the total across midnight. When a closed workday reaches the limit, disable another check-in for that date and show a persistent warning Alert explaining why. Automatic checkout is provisional and remains subject to review.

Clicking non-interactive content anywhere in an employee attendance directory row opens /manage/attendance/$userId. Keep semantic table rows and real employee/detail links for keyboard and native new-tab navigation. Ignore modified clicks, text selections and nested interactive controls.

## Weekly employee attendance

The employee detail attendance tab at `/manage/attendance/$userId` defaults to the full current company-local Monday-to-Sunday week and supports a full calendar-month view. Reuse the shared calendar control with previous week, next week and მიმდინარე კვირა actions. In the week view the date button opens a week picker: hovering or focusing a day highlights its whole Monday-Sunday row and the selected week shows as a range. In the month view it opens the shared month-name picker (year arrows and Georgian month names, no day grid); choosing a month stores its first day as `date`, and future months stay disabled. Day cards add a yellow გადასამოწმებელია badge when a session that day was closed automatically and awaits a decision, or is still open beyond its allowed length. Show the complete date range, one session table ordered by check-in time newest first and weekly totals. Today's latest session appears above earlier sessions; past weeks also use newest-first ordering. Preserve validated date URL state, independent hours-tab filters, authorized review controls and overnight session ownership. Missing days are not fabricated absence records.

## Attendance correction transparency

HR, admins and owners can correct other employees' attendance company-wide through an explicit correction permission. Supervisors retain assignment-based correction scope. Show correction and approval controls independently; company-wide correction rights do not imply approval rights. HR, admins and owners may correct their own attendance only with the explicit attendance.correct.self permission. They may approve or reject their own attendance only with the explicit attendance.review.self permission, using the same review controls; retain optional reasons, corrected markers, pending review and atomic before/after audits. Employees see a read-only, paginated correction history on their own attendance page, with exact before/after check-in and checkout times including seconds, editor, reason and change timestamp. Preserve every edit, including repeated changes. Use shared Cards and pagination, Georgian labels, and the existing SSE connection to refresh the history.

Do not show a separate correction requests tab while employee-submitted requests are unavailable. Keep correction history on the attendance page.

On the personal attendance page, show Tabler icons in the work clock and recent attendance card titles. Put correction history in a closed-by-default shadcn Accordion with a history icon and a right-aligned chevron. Keep it open during history pagination.

Display each personal attendance correction in a card with its work date and editor in the header. Group the exact before and after values by check-in and checkout. Give both after values the same inset surface and font weight. Keep the reason and edit timestamp in the footer.

## Attendance correction sheet

Time corrections and attendance decisions share one right-side shadcn Sheet titled დასწრების ჩანაწერი, full width on mobile and matching the employee sheet width on desktop. Its header shows the employee name and work date. A single რედაქტირება action opens it from the session table, and a three-dot actions menu on each editable calendar day card opens it too (one item per session, named by its times, when the day has several). Keep a fixed title header and scrollable body. Show a დროის შესწორება Card with date/time fields, optional reason and save/cancel actions to correctors, a გადაწყვეტილება Card (approve or reject, an overtime checkbox that appears only with the actual time outside the schedule, an optional შენიშვნა and its own save action) to reviewers, and a change history Card. A decided session shows its status badge in the decision Card instead of the form. Date fields use the shared Georgian shadcn Calendar with separately labeled time inputs. Keep the check-in date fixed to its retained work date and permit overnight checkout dates. Omit duplicate current/original-time summaries and explanatory paragraphs. Preserve field errors, required markers, keyboard access and pending-save protection. Correcting and deciding save separately because a correction returns the session to review. There is no separate review dialog.

## Timezone presentation

Do not display routine timezone names, labels, footnotes or tooltips in the application. Continue using the configured or historically retained timezone for calculations, date selection, validation and formatting. Keep the company schedule's timezone selector as a functional configuration control, without repeating its value elsewhere.

Display full dates with Georgian month names, for example 10 ნოემბერი, 2026. Retain times and seconds where relevant, and keep machine-readable date values unchanged.

## Employee session details

Keep personal working-hours rows as daily summaries. Mark days containing attendance corrections and provide a სესიები action opening a right-side, read-only shadcn Sheet. Show every clock-in/out as its own Card with exact current timestamps, seconds and status. Mark corrected sessions individually and show the original value beneath each changed time. Preserve overnight dates and paginate sessions server-side, with the selected day and page in validated URL state. Read only the signed-in employee's sessions. Use the existing SSE connection to refresh open details after corrections; show no timezone labels or edit controls.

Attendance and working-hours lists and session sheets omit waiting-for-review badges. Keep corrected, active, approved, rejected and meaningful deviation indicators. Pending state still governs review actions, filtering and operational totals; do not infer approval from the absence of a badge.

## Sidebar group navigation

Personal-space and management sections use static shadcn SidebarGroupLabel titles with their links always visible on desktop and mobile. Section titles do not collapse or open popups. Reserve animated Accordion expansion for navigation items with actual nested children. Administration retains its desktop hover/click popup and mobile Accordion. Preserve permission filtering, active destinations and accessible unread indicators. Accordion transitions and popup animations respect reduced motion.

## Application loading layout

Application updates preserve unsaved work. Production checks for a new release
on registration, every five minutes while online and visible, and on focus or
reconnection. Keep the existing Georgian update prompt and require confirmation
before reloading. HTML responses remain private and uncached; versioned assets
retain their own cache policy. Development removes only this app's service
worker and named caches, without clearing cookies, account settings or unrelated
site storage.

Private-route reload fallbacks reserve the responsive inset shell, sidebar width, header height and content gutters with shared shadcn Skeleton primitives. Keep the authenticated shell mounted while page data loads. Dashboard route and data fallbacks reuse the attendance overview skeleton and its widget grid. Public route fallbacks remain separate. Announce loading once in Georgian, hide decorative placeholders and respect reduced motion; never mount private subscriptions or sample employee records to measure loading layouts.

The management attendance directory shows employee name, company-maintained job position and username, with a link to attendance details. Omit lifetime session counts and the account-status column. Display არ არის მითითებული for missing positions. This directory selects employees; period-based attendance records and worked-hour totals belong in their attendance detail views.

The attendance directory also shows today's recorded attendance state and the latest check-in date/time. An open session, including an overnight one, means სამუშაოზეა. A session belonging to today's company work date means დაფიქსირებულია; no record means არ დაფიქსირებულა, never inferred absence. Attendance-only facts require attendance read permission even for timesheet reviewers. Refresh visible directory data every minute.

Employee attendance detail uses an avatar/name/position/username header, with one attendance workspace and no separate attendance/hour tabs. Attendance shows weekly recorded-time, recorded-day and late-start-day summaries and a seven-day activity strip based only on real sessions. Empty days are not absence. Keep week/month controls above period summaries and history below. Assisted clock actions open in a right-side shadcn Sheet with its default transitions; retain reasons, confirmations and server authorization. Historical corrections continue to use the existing correction Sheet.

Employee attendance uses one page for period totals and detailed sessions, with validated week/month URL state. Existing timesheet bookmarks open the matching month for attendance readers. Summary-only reviewers keep their authorized monthly hour-summary workspace on the same route without a tab strip or detailed session access. Keep historical correction and assisted-action Sheets.

The seven-column attendance activity grid runs Monday through Sunday. Offset the first day of a month to its weekday column, leaving preceding cells blank without inventing out-of-month records. Compact narrow-screen lists retain chronological order.

Correction reasons and attendance decision notes are optional; blank ones still retain the full actor/timestamp/before-and-after audit. Manual attendance entry uses a separate attendance.record.manage permission for administrators, owners and HR, and stays separate from device-verified punches. Its Sheet shows employee identity, check-in date/time, an off-by-default checkout Switch and optional note. Enabled checkout requires a valid later time. Reject future times, overlaps and daily-limit violations; mark entries as ხელით აღრიცხული and leave them pending review unless a reviewer of that employee turns on დადასტურება შენახვისას for a finished entry.

## Account code issuance

Activation-code and password-recovery-code issuance allow an empty reason.
Keep the plain reason label and audit every issuance with its actor, target and
timestamp even when no reason is supplied. Account suspension and restoration
continue to require a reason.

## Network access error documents

Network-blocked document requests show a centered, Georgian Team Adwings error card with the correct 403 status and guidance to use an allowed network or contact an administrator. Access-check failures show a separate 503 message and retry action. These pre-app documents use shadcn Card/Button, Tabler icons and self-contained fallback CSS because application assets may also be blocked. They work without JavaScript, respect the system color scheme and expose no session, IP or database details. API and server-function failures keep their plain-text response contract and all errors remain private and uncached.

Error pages distinguish sign-in, permission, missing-resource, rate-limit, temporary-service, and unexpected failures where a safe status is available. Show Georgian recovery guidance and support references for unexpected failures. Diagnostic console records contain only generated reference IDs, UTC timestamps, source, status, and explicitly allowed technical categories. Never log raw errors, stacks, request URLs, tokens, SQL, IP addresses, or employee details. Expected 404s and permission denials do not need error-level logs. Offline guidance must clarify that writes require a connection.

## Job crew assignment

Both the jobs map details panel and list detail Sheet use the same assignment Card. Show individual employees first with readable names and job titles; show the GPS device below them and omit team information from this summary Card. Use a text-only summary action so it fits beside the single-line heading; retain wrapping only as a fallback for exceptionally narrow widths. Administrators, owners and production supervisors can open the complete draft using დამატება. The modal is titled სამუშაოზე დამატება and uses დამატებული თანამშრომლები for its selected list. Force the shared blurred backdrop when the modal is nested over the expanded map. Keep GPS in its own visible first section. Device picker rows show the configured phone number when present and the GPS identifier below the device name in small muted text, preserving leading zeroes. Employee selection follows the teams picker: avatars, explicit დამატება buttons, debounced name/username/job-title search, an immediate role-filter popover with production specialists selected initially, result counts and a bounded list with internal scrolling and server pagination. Place team selection in the initially collapsed დამატებითი პარამეტრები Accordion. Use Georgian labels and one Save action. Selecting a team adds its current eligible members without duplicates; users can adjust individuals before saving. Removing a team leaves the selected employees. Later team roster edits do not silently alter a saved job crew. Closed jobs retain a read-only crew until reopened. Preserve drafts after failures, require current-assignment review after revision conflicts and retain the Dialog through close transitions.

## Production teams

When an account with assignment rights creates a job, the ახალი სამუშაო dialog ends with a bordered სამუშაოზე დამატება group below the instructions. It shows the shared GPS device picker first, then the შემსრულებლები count with a raised დამატება action opening the employee picker in a popover. Selected people use the same removable crew rows as the assignment dialog. Omit team selection and hide the group from managers without assignment rights and when editing.

Use the jobs map for future crew locations. `/manage/teams` owns team names, specialist rosters, optional leaders and deactivation. Transfers explicitly identify the previous team and preserve history. Teams with members must be emptied before deactivation. Device configuration and GPS tracking are separate workflows.

Version 70 (2026-11-17): Added the authorized production-team management workflow and navigation.

Version 71 (2026-11-17): Employee navigation uses a single-person icon; teams retain the multi-person icon. Team creation and management share one right-side sheet with a fixed header/footer and scrollable sections. Employees already in another team show an orange team badge. Adding them opens a local confirmation dialog identifying the employee and previous team. Confirmation adds them to the draft; the transfer takes effect only when the team is saved.

Version 72 (2026-11-17): Team creation and editing use one complete draft containing the name, roster and optional leader. One footer Save commits all changes atomically. Member selection, transfers, leader changes and deactivation remain local until Save; cancellation discards the draft.

Version 73 (2026-11-17): Team sheets group team information, selected members and employee selection in shared shadcn cards. The specialist picker loads 20 active eligible employees initially, supports debounced name/username and job-title filters, and loads further pages near the end of its scroll area. Keep a keyboard-accessible load-more/retry fallback and preserve the existing single-save draft.

Version 74 (2026-11-17): The team employee picker starts with production specialists selected and offers a labeled checkbox group for Employee, Production Supervisor and Sales Manager roles. Roles combine with name and job-title filters and restart infinite results at page one. HR and platform-administration accounts remain excluded even when they hold another selectable role.

Version 75 (2026-11-17): Place employee role checkboxes in a shadcn filter popover with an icon trigger and selected-role count. Keep name search and job-title inputs compact, icon-assisted and individually clearable, with accessible Georgian labels.

Team member search uses one input matching employee name, username or job title on the server, combined with the separate role filter.

Team member role filters apply on checkbox changes without a Done or Apply button. Keep the default-reset action and the popover's standard outside-click, Escape and trigger-toggle dismissal.

Version 76 (2026-11-17): Preserve the teams directory while an editor loads. Team removal and deactivation use destructive styling and Tabler icons; permanent deletion requires a clear confirmation, retains an audit snapshot and releases members. Disabled teams can be restored. Team history uses the shared collapsible with a Tabler disclosure icon.

## Job pin attention indicators

Unfinished jobs due tomorrow in Asia/Tbilisi show a separate crimson calendar marker, with ვადამდე 1 დღე in the map legend. Overdue job pins show a red exclamation mark in the same position. Use the same icon in the legend and on overdue badges in cards, the list and job details. Keep category colors and workflow status markers visible. New jobs retain a vivid red (#dc2626) ახალი badge with white text, matching across pins, cards, table titles and the legend, per account until that account successfully opens details. List cards and table titles show the same unread badge. The jobs sidebar red dot follows any unread job across the full authorized scope, independently of current filters or notification-role subscriptions. Persist receipts server-side and refresh all tabs through the existing jobs live topic. Queries, loaders, prefetches and context menus never acknowledge a job. Historical jobs before this feature are excluded; new jobs are unread for every authorized account until viewed.

Pulse the whole new pin with a subtle 2.5-second scale/opacity animation for the first five minutes after creation. Scale around the pointed tip so its map anchor stays stationary. Stop after acknowledgement and keep the pin static for reduced motion. Place the new tag 28px above the pin body, leaving a small clear gap above the deadline indicator. When job pins overlap at any zoom, draw the selected job above all other jobs, then jobs with both new and deadline indicators, new jobs, jobs with a deadline indicator and ordinary jobs. Apply priority to the outer MapLibre marker container so neighboring pins cannot cover these indicators. Unread labels continue after the pulse expires. Avoid replaying a full five-minute pulse on reload.

Version 101 (2026-12-02): Standardized the desktop and mobile design system across all 9 pillars in `src/styles.css` (control height, icon size, responsive spacing, elevation, z-index, and motion tokens plus semantic typography utilities) and shared primitives (`TabsList` `page`/`compact` sizes, `Button` `md`/`icon-md`, `SelectTrigger` `sm` aligned to `h-8`, and tokenized `Card` shadow), and removed unused starter CSS rules.

Version 102 (2026-12-02): Standardized mobile filter controls across Jobs and upcoming pages to compact 36px (`h-control-md`) height with `text-xs md:text-sm` triggers, `size-icon-sm md:size-icon-md` icons, and `gap-control-gap` spacing.

Version 103 (2026-12-02): Standardized default control height globally to `h-9` (36px) across `Button`, `Input`, `InputGroup`, `SelectTrigger`, `Pagination`, and `ContextMenuItem`, reserving `size="lg"` (`h-10`, 40px) for prominent actions and `h-11` (44px) for hero CTAs.

Version 104 (2026-12-02): Matched `TabsList size="page"` mobile trigger height to the standardized 36px (`h-9`) button height while keeping compact horizontal mobile padding, 12px text, and 14px icons.

Version 105 (2026-12-08): Job creation includes a სამუშაოზე დამატება group for GPS and employee selection when the creator can assign crews.

Version 106 (2026-12-09): Redesigned the payroll review sheet: a month stepper in its header bound to the page URL, a total that spells out attendance pay, bonuses, premiums and fines, the scope's manual lines in a collapsed card, a status-first filter toolbar with three status chips and one combined period select, and day cards with one badge, an inset time panel and a rounded gutter bracket chaining the days of an overnight session. The decision reason is optional and a corrected hour count can fill the amount.

Version 107 (2026-12-10): The rates editor gives GPS its own full-width card with band start times, evening, night and rest-day percentages and the allowance. GPS amounts across payroll are marked **ცნობისთვის** and kept out of totals.

Version 108 (2026-12-10): Approved GPS pay counts in totals and replaces overlapping clock-in time. Waiting GPS stays muted with a **მოლოდინში** count and a purple badge; the **ცნობისთვის** label is retired.

Version 109 (2026-12-10): The rates tab groups rules by who they affect, aligns the clock-in and GPS band tables, marks edited groups with a count badge, pins the save panel beside the editor and replaces the long rules sidebar with a compact status card. View-only people get a clock-in and GPS comparison table.

Version 110 (2026-12-10): The rates editor puts its rule groups in one card behind an internal tab strip with per-tab edit counts and error dots, and moves the status card into the right column above the pinned save panel, so the page fits on one screen.

Version 111 (2026-12-11): Announcements gain a banner delivery mode: a semantic-tone strip above the app header with an optional curated icon, an optional last day, a pager for several banners and server-side read confirmation. Publishers pick the delivery as choice cards and see a live banner preview.

Version 112 (2026-12-11): GPS device history replaces its paginated report table and range shortcuts with Jobs-style filters, period stat cards, route playback and a trips and stops timeline.

Version 113 (2026-12-11): GPS device history adopts the Jobs map layout: a shared collapsible map tool rail with full-screen expansion, the timeline as a right panel, a floating playback bar and stat cards below the map.

Version 114 (2026-12-11): Page-wide rules such as data retention are explained by a small round outline info button beside the page title (`InfoPopover`), opening a popover with an icon title and short paragraphs. The notifications page states the 30-day automatic deletion and GPS device history states the six-month route retention.

Version 115 (2026-12-11): Managers can show a login modal or active banner again from its management row after confirmation; the latest reminder day appears under the type badge.

Version 116 (2026-12-11): Managers can edit a published announcement's text and banner settings from its management row; the delivery type stays locked and readers see when it was edited.

Version 117 (2026-12-11): The banner's დაწვრილებით opens the reader window over the current page instead of navigating to the announcements page.

Version 118 (2026-12-11): File exports use a raised outline **ექსპორტი** dropdown at the end of the filter row. When a file can cover different periods, the menu starts with a radio group preselected from the page's own period, then one item per format. The button shows a Spinner while the file is prepared, and one toast names the downloaded file or gives the server's Georgian reason.

Version 119 (2026-12-14): Filters whose values can sensibly combine use a multi-choice pill: a shadcn Select with `multiple` and `SelectItem indicator="checkbox"` rows, a leading **ყველა ...** row that selects everything, and at least one value always kept. The filled checkbox alone marks a chosen row; these rows skip the accent row tint used for single-choice selected options. The trigger summarizes the choice (all, a named default such as **აქტიური სამუშაოები**, one label, or a count). Jobs use it for status and type; status defaults to open work so completed and rejected jobs leave the map and list, and the map's completed-jobs tool toggles the same URL filter. Nested or exclusive choices such as scope, deadline and sort stay single-choice.

Version 120 (2026-12-18): The dashboard gains HR attention cards for every blocked employee and this month's records awaiting review: a large number, a grouped inset list of linked rows and an accent that appears only while something waits. They share the summary grid's columns with the GPS battery card, which becomes a swipe and mouse-drag row at every width. The dashboard drops the recent-attendance table; the weekly card links to `/attendance`, where it stays.

Version 124 (2026-12-30): GPS tracker pins and device cards show a short label from the device name, overlapping tracker pins spread into a row with lines to their real positions, and hovered or focused map markers rise above their neighbors.

Version 125 (2026-12-30): On the Jobs map, GPS pins move aside for job, office and found-address pins, which stay in place. Every moved pin has its own curved dashed line in the pin's color. Map legends show real pin shapes and explain that line.
