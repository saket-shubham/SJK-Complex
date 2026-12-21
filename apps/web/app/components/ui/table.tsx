import type { ReactNode } from 'react';

export interface Column<Row> {
  /** Unique within the table. */
  key: string;
  header: string;
  cell: (row: Row) => ReactNode;
  /** Numbers and money are right-aligned so their digits line up. */
  align?: 'left' | 'right';
  /** The column whose cell names the row. It is marked up as the row's header. */
  rowHeader?: boolean;
  /**
   * Keeps each cell on one line. For codes, quantities and money, which are hard to read when
   * broken; the table scrolls sideways before such a column wraps.
   */
  nowrap?: boolean;
}

interface DataTableProps<Row> {
  /** Says what the table lists. Read out by screen readers; shown above the table. */
  caption: string;
  columns: readonly Column<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  /** Shown in place of the rows when there are none. */
  empty?: ReactNode;
  /**
   * For a table of two or three short columns. It is given no minimum width, so on a phone
   * all of it is in sight without scrolling; a column a visitor came for (a price) must not
   * be the one out of sight.
   */
  narrow?: boolean;
}

/**
 * A table of records.
 *
 * On a narrow screen the table keeps its columns and scrolls sideways inside its own frame;
 * the page itself never scrolls sideways. The frame can be focused, so the scrolling also
 * works from the keyboard. A table marked `narrow` has few and short columns and fits.
 *
 * The caption does not scroll with the columns. A caption is as wide as its table, so in a
 * frame narrower than the table its last words would be out of sight; here its text is held
 * to the width of the frame (`100cqw`, the frame being the container) and stays at the
 * frame's left edge.
 */
export function DataTable<Row>({
  caption,
  columns,
  rows,
  rowKey,
  empty,
  narrow = false,
}: DataTableProps<Row>) {
  return (
    <div
      role="region"
      aria-label={caption}
      tabIndex={0}
      // `relative`: text for screen readers inside a cell is positioned absolutely. Without a
      // positioned box around the table it would escape the scrolling area and make the
      // whole page scroll sideways on a small screen.
      className="@container relative overflow-x-auto rounded-lg border border-border bg-surface"
    >
      <table
        className={`w-full border-collapse text-left text-sm ${narrow ? '' : 'min-w-[34rem]'}`}
      >
        <caption className="border-b border-border text-left text-base font-semibold">
          <span className="sticky left-0 block max-w-[100cqw] px-4 py-3">{caption}</span>
        </caption>
        <thead>
          <tr className="bg-sunken">
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={`px-4 py-3 font-semibold whitespace-nowrap ${column.align === 'right' ? 'text-right' : ''}`}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-4 py-8 text-center text-ink-muted">
                {empty ?? 'Nothing to show.'}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={rowKey(row)} className="border-t border-border">
                {columns.map((column) => {
                  const className = `px-4 py-3 align-top ${column.align === 'right' ? 'text-right tabular-nums' : ''} ${column.nowrap === true ? 'whitespace-nowrap' : ''}`;
                  return column.rowHeader === true ? (
                    <th key={column.key} scope="row" className={`${className} font-semibold`}>
                      {column.cell(row)}
                    </th>
                  ) : (
                    <td key={column.key} className={className}>
                      {column.cell(row)}
                    </td>
                  );
                })}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
