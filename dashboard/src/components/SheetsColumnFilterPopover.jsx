import React, { useState, useMemo, useEffect, useRef } from 'react';
import { 
  Search, 
  ArrowDownAZ, 
  ArrowUpAZ, 
  Check, 
  X, 
  Clock, 
  RotateCcw,
  Filter
} from 'lucide-react';
import { parseSheetDate } from '../lib/atsGrid';
import { isPhoneColumn, phoneStartsWith } from '../lib/phoneCopy';

export default function SheetsColumnFilterPopover({
  isOpen,
  columnKey,
  columnTitle,
  allValues = [], // Array of { value, label, count, flag }
  selectedValues = null, // Set or null (null means all selected)
  currentSort = null, // 'asc' | 'desc' | null
  isDateColumn = false,
  isNumericColumn = false,
  onApply, // (newSelectedSet | null, newSortDir | null) => void
  onClose,
  anchorRect = null
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [range, setRange] = useState({ from: '', to: '' }); // date columns: pick everything between two days
  const [localSelected, setLocalSelected] = useState(() => {
    if (selectedValues instanceof Set) {
      return new Set(selectedValues);
    }
    return new Set(allValues.map(v => v.value));
  });
  const [localSort, setLocalSort] = useState(currentSort);
  const popoverRef = useRef(null);

  // Load the current filter when the popover opens only. A refresh of the data or a re-render of the page must not wipe
  // what the person is ticking, so the latest props are read through a ref.
  const latest = useRef({ selectedValues, allValues, currentSort });
  useEffect(() => { latest.current = { selectedValues, allValues, currentSort }; });
  useEffect(() => {
    if (isOpen) {
      const { selectedValues, allValues, currentSort } = latest.current;
      if (selectedValues instanceof Set) {
        setLocalSelected(new Set(selectedValues));
      } else {
        setLocalSelected(new Set(allValues.map(v => v.value)));
      }
      setLocalSort(currentSort);
      setSearchTerm('');
      setRange({ from: '', to: '' });
    }
  }, [isOpen]);

  // Handle click outside to close
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target)) {
        onClose();
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  // Phone columns match the start of the number; every other column matches anywhere in the value.
  const isPhone = isPhoneColumn(columnTitle || columnKey);
  const matching = (term) => {
    const q = term.toLowerCase().trim();
    if (!q) return allValues;
    return allValues.filter(item => {
      const label = String(item.label || item.value || '');
      return isPhone ? phoneStartsWith(label, q) : label.toLowerCase().includes(q);
    });
  };
  const filteredItems = useMemo(() => matching(searchTerm), [allValues, searchTerm, isPhone]);

  // Typing in a phone search also ticks exactly the matches, so OK filters the sheet to them.
  const search = (term) => {
    setSearchTerm(term);
    if (isPhone) setLocalSelected(new Set(matching(term).map(i => i.value)));
  };

  if (!isOpen) return null;

  const allFilteredSelected = filteredItems.length > 0 && filteredItems.every(i => localSelected.has(i.value));
  const noneFilteredSelected = filteredItems.every(i => !localSelected.has(i.value));

  const handleToggleItem = (val) => {
    setLocalSelected(prev => {
      const next = new Set(prev);
      if (next.has(val)) {
        next.delete(val);
      } else {
        next.add(val);
      }
      return next;
    });
  };

  const handleSelectAll = () => {
    setLocalSelected(prev => {
      const next = new Set(prev);
      filteredItems.forEach(i => next.add(i.value));
      return next;
    });
  };

  const handleClearAll = () => {
    setLocalSelected(prev => {
      const next = new Set(prev);
      filteredItems.forEach(i => next.delete(i.value));
      return next;
    });
  };

  // Only for columns whose values are dates the grid can read (dd/mm/yyyy or yyyy-mm-dd).
  const hasDates = isDateColumn && allValues.some(i => parseSheetDate(i.value) !== null);
  const pickRange = (next) => {
    setRange(next);
    if (!next.from && !next.to) { setLocalSelected(new Set(allValues.map(v => v.value))); return; }
    const lo = next.from ? Date.parse(next.from + 'T00:00:00Z') : -Infinity;
    const hi = next.to ? Date.parse(next.to + 'T23:59:59Z') : Infinity;
    setLocalSelected(new Set(allValues.filter(i => { const t = parseSheetDate(i.value); return t !== null && t >= lo && t <= hi; }).map(i => i.value)));
  };

  const handleApply = () => {
    // If all values are selected, pass null (meaning no filter applied)
    const isAllSelected = allValues.length > 0 && allValues.every(i => localSelected.has(i.value));
    onApply(isAllSelected ? null : localSelected, localSort);
    onClose();
  };

  const handleReset = () => {
    onApply(null, null);
    onClose();
  };

  return (
    <div 
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 9999,
        backgroundColor: 'rgba(0,0,0,0.3)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center'
      }}
    >
      <div
        ref={popoverRef}
        style={{
          width: '320px',
          maxHeight: '520px',
          backgroundColor: 'var(--wa-sidebar-bg)',
          border: '1.5px solid var(--wa-border)',
          borderRadius: '12px',
          boxShadow: '0 12px 36px rgba(0,0,0,0.35)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          animation: 'fadeIn 0.15s ease'
        }}
      >
        {/* Header */}
        <div style={{
          padding: '12px 16px',
          borderBottom: '1px solid var(--wa-border)',
          backgroundColor: 'var(--wa-header-bg)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Filter size={15} color="var(--wa-green)" />
            <span style={{ fontSize: '13px', fontWeight: 800, color: 'var(--wa-text-primary)' }}>
              Filter: {columnTitle}
            </span>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--wa-text-muted)',
              padding: '2px'
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Sort Section */}
        <div style={{
          padding: '10px 14px',
          borderBottom: '1px solid var(--wa-border)',
          display: 'flex',
          flexDirection: 'column',
          gap: '6px'
        }}>
          <span style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--wa-text-secondary)', textTransform: 'uppercase' }}>
            Sort Options:
          </span>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
            <button
              onClick={() => setLocalSort('asc')}
              style={{
                padding: '6px 8px',
                borderRadius: '6px',
                border: localSort === 'asc' ? '1.5px solid var(--wa-green)' : '1px solid var(--wa-border)',
                backgroundColor: localSort === 'asc' ? 'var(--wa-active-bg)' : 'var(--wa-header-bg)',
                color: localSort === 'asc' ? 'var(--wa-green)' : 'var(--wa-text-primary)',
                fontSize: '11px',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '5px',
                cursor: 'pointer'
              }}
            >
              {isDateColumn ? (
                <>
                  <Clock size={12} />
                  <span>Oldest First</span>
                </>
              ) : isNumericColumn ? (
                <>
                  <span>1 → 9</span>
                  <span>Lowest First</span>
                </>
              ) : (
                <>
                  <ArrowDownAZ size={13} />
                  <span>Sort A → Z</span>
                </>
              )}
            </button>

            <button
              onClick={() => setLocalSort('desc')}
              style={{
                padding: '6px 8px',
                borderRadius: '6px',
                border: localSort === 'desc' ? '1.5px solid var(--wa-green)' : '1px solid var(--wa-border)',
                backgroundColor: localSort === 'desc' ? 'var(--wa-active-bg)' : 'var(--wa-header-bg)',
                color: localSort === 'desc' ? 'var(--wa-green)' : 'var(--wa-text-primary)',
                fontSize: '11px',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '5px',
                cursor: 'pointer'
              }}
            >
              {isDateColumn ? (
                <>
                  <Clock size={12} />
                  <span>Newest First</span>
                </>
              ) : isNumericColumn ? (
                <>
                  <span>9 → 1</span>
                  <span>Highest First</span>
                </>
              ) : (
                <>
                  <ArrowUpAZ size={13} />
                  <span>Sort Z → A</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Search & Values Section */}
        <div style={{
          padding: '10px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          flex: 1,
          overflow: 'hidden'
        }}>
          {hasDates && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', fontSize: '11px', color: 'var(--wa-text-secondary)' }}>
              <span style={{ fontWeight: 700, textTransform: 'uppercase', fontSize: '10.5px' }}>Date range</span>
              <input type="date" aria-label="From date" value={range.from} max={range.to || undefined} onChange={(e) => pickRange({ ...range, from: e.target.value })} style={{ background: 'var(--wa-header-bg)', border: '1px solid var(--wa-border)', borderRadius: '6px', padding: '3px 6px', fontSize: '11px', color: 'var(--wa-text-primary)' }} />
              <span>to</span>
              <input type="date" aria-label="To date" value={range.to} min={range.from || undefined} onChange={(e) => pickRange({ ...range, to: e.target.value })} style={{ background: 'var(--wa-header-bg)', border: '1px solid var(--wa-border)', borderRadius: '6px', padding: '3px 6px', fontSize: '11px', color: 'var(--wa-text-primary)' }} />
              {(range.from || range.to) && <button type="button" onClick={() => pickRange({ from: '', to: '' })} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--wa-green)', fontSize: '11px', fontWeight: 700 }}>Clear</button>}
            </div>
          )}

          {/* Search box inside filter dialog */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            backgroundColor: 'var(--wa-header-bg)',
            border: '1px solid var(--wa-border)',
            borderRadius: '6px',
            padding: '4px 8px',
            gap: '6px'
          }}>
            <Search size={13} color="var(--wa-text-muted)" />
            <input
              type="text"
              placeholder={isPhone ? 'Number starts with...' : 'Search values...'}
              value={searchTerm}
              onChange={(e) => search(e.target.value)}
              style={{
                background: 'transparent',
                border: 'none',
                fontSize: '11.5px',
                color: 'var(--wa-text-primary)',
                width: '100%',
                outline: 'none'
              }}
            />
            {searchTerm && (
              <button
                onClick={() => search('')}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--wa-text-muted)', padding: 0 }}
              >
                <X size={12} />
              </button>
            )}
          </div>

          {/* Quick select links */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px', padding: '0 2px' }}>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                onClick={handleSelectAll}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--wa-green)',
                  fontWeight: 700,
                  cursor: 'pointer',
                  padding: 0
                }}
              >
                Select all
              </button>
              <span style={{ color: 'var(--wa-text-muted)' }}>•</span>
              <button
                onClick={handleClearAll}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#ef4444',
                  fontWeight: 700,
                  cursor: 'pointer',
                  padding: 0
                }}
              >
                Clear
              </button>
            </div>
            <span style={{ color: 'var(--wa-text-muted)', fontSize: '10px' }}>
              {localSelected.size} of {allValues.length} selected
            </span>
          </div>

          {/* Checklist of distinct values with counts */}
          <div style={{
            flex: 1,
            maxHeight: '220px',
            overflowY: 'auto',
            border: '1px solid var(--wa-border)',
            borderRadius: '6px',
            backgroundColor: 'var(--wa-header-bg)',
            padding: '4px'
          }}>
            {filteredItems.length === 0 ? (
              <div style={{ padding: '16px', textAlign: 'center', color: 'var(--wa-text-muted)', fontSize: '11.5px' }}>
                No matching values found
              </div>
            ) : (
              filteredItems.map(item => {
                const isChecked = localSelected.has(item.value);
                return (
                  <label
                    key={item.value}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '5px 8px',
                      borderRadius: '4px',
                      cursor: 'pointer',
                      fontSize: '11.5px',
                      backgroundColor: isChecked ? 'rgba(0, 168, 132, 0.08)' : 'transparent',
                      transition: 'background-color 0.1s ease',
                      gap: '8px'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '7px', minWidth: 0 }}>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => handleToggleItem(item.value)}
                        style={{ cursor: 'pointer', accentColor: 'var(--wa-green)' }}
                      />
                      {item.flag && <span style={{ fontSize: '13px' }}>{item.flag}</span>}
                      <span style={{
                        color: 'var(--wa-text-primary)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        fontWeight: isChecked ? 600 : 400
                      }}>
                        {item.label || item.value}
                      </span>
                    </div>
                    <span style={{
                      fontSize: '10.5px',
                      color: 'var(--wa-text-muted)',
                      backgroundColor: 'var(--wa-sidebar-bg)',
                      padding: '1px 5px',
                      borderRadius: '4px',
                      border: '1px solid var(--wa-border)',
                      flexShrink: 0
                    }}>
                      {item.count}
                    </span>
                  </label>
                );
              })
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div style={{
          padding: '10px 14px',
          borderTop: '1px solid var(--wa-border)',
          backgroundColor: 'var(--wa-header-bg)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}>
          <button
            onClick={handleReset}
            style={{
              padding: '5px 10px',
              borderRadius: '6px',
              border: '1px solid var(--wa-border)',
              backgroundColor: 'transparent',
              color: 'var(--wa-text-secondary)',
              fontSize: '11px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px'
            }}
          >
            <RotateCcw size={11} />
            <span>Reset</span>
          </button>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              onClick={onClose}
              style={{
                padding: '6px 12px',
                borderRadius: '6px',
                border: '1px solid var(--wa-border)',
                backgroundColor: 'var(--wa-sidebar-bg)',
                color: 'var(--wa-text-primary)',
                fontSize: '11.5px',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Cancel
            </button>
            <button
              onClick={handleApply}
              style={{
                padding: '6px 16px',
                borderRadius: '6px',
                border: 'none',
                backgroundColor: 'var(--wa-green)',
                color: '#ffffff',
                fontSize: '11.5px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                boxShadow: '0 2px 6px rgba(0, 168, 132, 0.3)'
              }}
            >
              <Check size={13} />
              <span>OK</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
