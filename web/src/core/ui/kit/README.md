# User page kit

Import components from `@/core/ui/kit`; import `user-kit.css` once from the finance layout. The kit uses the app tokens from `globals.css`, so paper, text, borders, and pastel accents follow both themes.

## Page structure

- `PageHeader` outputs `.uk-page-header`, `.uk-eyebrow`, `.uk-page-title`, `.uk-page-subtitle`, and `.uk-page-actions`. Use it once at the top of a page.
- `PaperCard` outputs `.uk-card`; set `serrated` to add `.uk-card-serrated` for receipt-style bottoms.
- `SectionHeading` outputs `.uk-section-heading` and an optional `.uk-section-link` for a section title and “Xem tất cả” action.
- `KpiCard` outputs `.uk-kpi-card` with `.uk-icon-tile`, `.uk-kpi-value`, and optional income/expense helper styles.
- `DataTable`, `TableIdentity`, `TableAmount` output `.uk-table`, `.uk-table-identity`, and `.uk-table-amount`. Rows stack as labeled cards at 768px.
- `ProgressBar` outputs an accessible `.uk-progress` track with pastel tone modifiers.

## Controls and states

- `Button` outputs `.uk-button` plus `.uk-button-primary|secondary|ghost|danger` and `.uk-button-md|sm`. Pass `href` for a link and `icon` for a leading icon.
- `FilterBar` groups `.uk-filter-search`, `.uk-filter-chips`, `.uk-filter-range`, and `.uk-filter-actions`. Use `FilterChip` (`.uk-chip`) and `DateRangePill` (`.uk-range-pill`) in their slots. Chips scroll horizontally on phones.
- `Pagination` outputs `.uk-pagination` with round page links and accepts an `hrefForPage` callback.
- `Field` wraps an input, select, or textarea, connects label/helper/error IDs, and applies `.uk-input` at 46px. Use `MoneyInput` (`.uk-money-input`) for a currency adornment.
- `SegmentedControl` (`.uk-segmented`), `Switch` (`.uk-switch`), and `Checkbox` (`.uk-checkbox`) cover compact choices and settings.
- `Badge` outputs `.uk-badge` with success, warning, danger, or neutral modifiers. `Notice` outputs `.uk-notice` for success, warning, danger, and neutral feedback.
- `Skeleton` outputs static `.uk-skeleton` blocks to avoid flashing. `EmptyState` and `ErrorState` use `.uk-state` with an icon tile, clear message, and optional next action.

Use `peach`, `mint`, `blue`, or `lilac` for icon and progress tones. Keep page-specific layout classes outside the `uk-` namespace (for example, `dsh-` on the dashboard).
