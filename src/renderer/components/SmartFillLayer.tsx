import React, { useState, useCallback } from 'react';
import { Check, X } from 'lucide-react';
import type { FillField } from '../utils/smartFill';

// Checkbox states: false (empty) → 'check' → 'x' → false
type CheckState = false | 'check' | 'x';
function nextCheckState(current: CheckState): CheckState {
  if (current === false) return 'check';
  if (current === 'check') return 'x';
  return false;
}

interface Props {
  fields: FillField[];
  pageIndex: number;
  pageHeight: number;
  scale: number;
  values: Record<string, string | boolean>;
  onChange: (fieldId: string, value: string | boolean) => void;
}

const SmartFillLayer: React.FC<Props> = ({
  fields, pageIndex, pageHeight, scale, values, onChange,
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const pageFields = fields.filter((f) => f.pageIndex === pageIndex);

  const focusInput = useCallback((el: HTMLInputElement | null) => {
    if (el) el.focus();
  }, []);

  if (pageFields.length === 0) return null;

  return (
    <div
      className="absolute inset-0 z-[6]"
      style={{ pointerEvents: 'none' }}
    >
      {pageFields.map((f) => {
        const left = f.x * scale;
        const top = (pageHeight - f.y - f.height) * scale;
        const width = f.width * scale;
        const height = f.height * scale;
        const isHovered = hoveredId === f.id;
        const isFocused = focusedId === f.id;

        if (f.type === 'text') {
          const v = (values[f.id] as string) || '';
          const hasValue = v.length > 0;
          const fontSize = Math.max(10, height * 0.65);

          // Invisible by default. Blue highlight on hover. Input on focus.
          return (
            <div
              key={f.id}
              style={{
                position: 'absolute',
                left, top, width, height,
                pointerEvents: 'auto',
                cursor: 'text',
                // Only show highlight on hover (not focused, not filled)
                background: isFocused
                  ? 'rgba(20, 115, 230, 0.06)'
                  : isHovered && !hasValue
                    ? 'rgba(173, 216, 255, 0.35)'
                    : 'transparent',
                borderRadius: 1,
                transition: 'background 100ms ease',
              }}
              onMouseEnter={() => setHoveredId(f.id)}
              onMouseLeave={() => setHoveredId(null)}
              onMouseDown={(e) => {
                e.stopPropagation();
                setFocusedId(f.id);
              }}
            >
              {isFocused ? (
                // Editing: inline input directly on the PDF
                <input
                  ref={focusInput}
                  type="text"
                  value={v}
                  onChange={(e) => onChange(f.id, e.target.value)}
                  onBlur={() => setFocusedId(null)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === 'Escape') {
                      e.preventDefault();
                      setFocusedId(null);
                    }
                    if (e.key === 'Tab') {
                      e.preventDefault();
                      // Move to next field
                      const idx = pageFields.findIndex((pf) => pf.id === f.id);
                      const nextTextField = pageFields.slice(idx + 1).find((pf) => pf.type === 'text');
                      if (nextTextField) {
                        setFocusedId(nextTextField.id);
                      } else {
                        setFocusedId(null);
                      }
                    }
                  }}
                  dir="auto"
                  autoFocus
                  style={{
                    width: '100%',
                    height: '100%',
                    background: 'transparent',
                    border: 'none',
                    outline: 'none',
                    color: '#111827',
                    padding: '0 2px',
                    fontFamily: 'inherit',
                    fontSize,
                    boxSizing: 'border-box',
                    caretColor: '#1473e6',
                  }}
                  placeholder={f.label || ''}
                />
              ) : hasValue ? (
                // Has value: show text directly on the PDF surface, no border
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    padding: '0 2px',
                    color: '#111827',
                    fontSize,
                    fontFamily: 'inherit',
                    direction: /[\u0590-\u05FF]/.test(v) ? 'rtl' : 'ltr',
                    overflow: 'hidden',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {v}
                </div>
              ) : null}
            </div>
          );
        }

        // Checkbox — cycles: empty → ✓ → ✗ → empty
        const checkVal = (values[f.id] as CheckState) || false;
        const iconSize = Math.max(10, height * 0.75);
        return (
          <div
            key={f.id}
            style={{
              position: 'absolute',
              left, top, width, height,
              pointerEvents: 'auto',
              cursor: 'pointer',
              background: checkVal
                ? 'transparent'
                : isHovered
                  ? 'rgba(173, 216, 255, 0.35)'
                  : 'transparent',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'background 100ms ease',
            }}
            onMouseEnter={() => setHoveredId(f.id)}
            onMouseLeave={() => setHoveredId(null)}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => onChange(f.id, nextCheckState(checkVal))}
          >
            {checkVal === 'check' && (
              <Check size={iconSize} strokeWidth={3} color="#1473e6" />
            )}
            {checkVal === 'x' && (
              <X size={iconSize} strokeWidth={3} color="#e60000" />
            )}
          </div>
        );
      })}
    </div>
  );
};

export default SmartFillLayer;
