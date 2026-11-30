import React from 'react';
import { ChevronLeft, ChevronRight, ChevronDown } from 'lucide-react';

const DEFAULT_PAGE_SIZES = [15, 25, 35, 50];

/** Compact table pagination footer showing range, rows-per-page selector (15, 25, 35, 50), and page controls. */
export default function PaginationBar({
  totalItems,
  currentPage,
  itemsPerPage,
  onPageChange,
  onItemsPerPageChange,
  pageSizeOptions = DEFAULT_PAGE_SIZES
}) {
  if (totalItems === 0) return null;
  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));
  if (!onItemsPerPageChange && totalPages <= 1) return null;

  const safePage = Math.min(currentPage, totalPages);
  const start = (safePage - 1) * itemsPerPage + 1;
  const end = Math.min(safePage * itemsPerPage, totalItems);

  const pageButtons = [];
  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i++) pageButtons.push(i);
  } else {
    pageButtons.push(1);
    if (safePage > 3) pageButtons.push('ellipsis-left');
    for (let i = Math.max(2, safePage - 1); i <= Math.min(totalPages - 1, safePage + 1); i++) {
      pageButtons.push(i);
    }
    if (safePage < totalPages - 2) pageButtons.push('ellipsis-right');
    pageButtons.push(totalPages);
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
      <div className="flex items-center gap-3 flex-wrap">
        <span className="font-medium tabular-nums">
          {start}–{end} of {totalItems}
        </span>

        {onItemsPerPageChange && (
          <div className="flex items-center gap-1.5 pl-3 border-l border-slate-200 dark:border-slate-800">
            <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">Show</span>
            <div className="relative">
              <select
                aria-label="Rows per page"
                value={itemsPerPage}
                onChange={(e) => {
                  onItemsPerPageChange(Number(e.target.value));
                  onPageChange(1);
                }}
                className="appearance-none cursor-pointer pl-2.5 pr-6 py-1 rounded-lg text-[11px] font-bold tabular-nums bg-slate-50 dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-indigo-400 dark:hover:border-indigo-500/60 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition shadow-2xs"
              >
                {pageSizeOptions.map((size) => (
                  <option
                    key={size}
                    value={size}
                    className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                  >
                    {size}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={12}
                className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
              />
            </div>
          </div>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onPageChange(Math.max(1, safePage - 1))}
            disabled={safePage === 1}
            className="p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 transition"
            title="Previous Page"
          >
            <ChevronLeft size={14} />
          </button>
          {pageButtons.map((item) =>
            typeof item === 'string' ? (
              <span key={item} className="px-1.5 text-slate-400 select-none">
                ...
              </span>
            ) : (
              <button
                key={item}
                type="button"
                onClick={() => onPageChange(item)}
                className={`min-w-[28px] h-7 rounded-md text-xs font-semibold tabular-nums transition ${
                  item === safePage
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {item}
              </button>
            )
          )}
          <button
            type="button"
            onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
            disabled={safePage === totalPages}
            className="p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 transition"
            title="Next Page"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
