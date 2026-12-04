# Adobe for Desktop — מסמך יכולות מלא (Capabilities Reference)

> **מטרת המסמך:** קובץ ייחוס שאפשר להעלות ל‑Claude כדי שיכיר את כל היכולות של האפליקציה.
> מכיל את כל התכונות, הארכיטקטורה, קיצורי המקלדת ומבני הנתונים.
> **גרסה:** 1.0.0 · **מחבר:** Guy Ashar (guyashar1@gmail.com)

---

## 1. סקירה כללית

**Adobe for Desktop** (שם פנימי: `pdf-editor-pro`) הוא עורך PDF שולחני מבוסס Electron,
עם תמיכה מלאה בעברית ובכתיבה מימין‑לשמאל (RTL).

| מאפיין | ערך |
|--------|-----|
| סוג | אפליקציית דסקטופ (Windows / macOS / Linux) |
| שפות | עברית (RTL), אנגלית, וטקסט מעורב |
| קהל יעד | עריכה, סימון ומילוי טפסים ב‑PDF בעברית |
| מספר יכולות | 50+ יכולות נפרדות |

---

## 2. מחסנית טכנולוגית (Tech Stack)

### ליבה
- **Electron 33** — מסגרת אפליקציית דסקטופ חוצת פלטפורמות
- **React 18.3** — ספריית רכיבי UI
- **TypeScript 5.7** — שפה עם טיפוסים בטוחים
- **Webpack 5 + Electron Forge 7.6** — איגוד ואריזה

### עיבוד PDF
| ספרייה | גרסה | תפקיד |
|--------|------|-------|
| **pdf-lib** | 1.17.1 | מניפולציה של PDF (סיבוב, מחיקה, מיזוג, פיצול, crop, הטבעת טקסט) |
| **pdfjs-dist** | 3.11.174 | רינדור עמודים ל‑Canvas, שכבת טקסט, זיהוי צורות וקטוריות |
| **@pdf-lib/fontkit** | 1.1.1 | הטבעה וקיצור (subsetting) של גופנים, תמיכה בעברית |

### טקסט ובינאום (i18n)
- **bidi-js 1.0.3** — אלגוריתם Unicode דו‑כיווני (RTL/LTR) לסידור נכון של עברית
- **@fontsource/noto-sans-hebrew 5.2.8** — גופן עברי חלופי
- **Noto Sans Hebrew TTF** — גופן מוטבע ב‑`src/renderer/assets/fonts/`

### UI
- **Tailwind CSS 3.4** — עיצוב utility-first
- **lucide-react 1.8.0** — 200+ אייקונים
- **@dnd-kit** (core/sortable/utilities) — גרירה ושחרור (סידור עמודים ומיזוג)

---

## 3. יכולות מרכזיות

### 3.1 צפייה וניווט ב‑PDF
- **פתיחת PDF** (`Ctrl+O`) — כולל מסמכים מוצפנים ורבי‑עמודים
- **שמירה** (`Ctrl+S`) — שמירה עם ההערות מוטבעות · **Save As** עם שם מותאם
- **Drag & Drop** — גרירת קובץ PDF לחלון לטעינה
- **ניווט עמודים** — קפיצה לעמוד, הבא/קודם, מונה "נוכחי / סה״כ", מקשי חצים
- **זום** — 25%–500% (כפתורים או `Ctrl+גלגלת`), תצוגת אחוז, איפוס ל‑100%

### 3.2 מניפולציה של עמודים
- **בחירה** — לחיצה, ריבוי בחירה, `Shift+Click` לטווח, `Ctrl+A` להכל, `Esc` לניקוי
  - חיווי ויזואלי: מסגרת אדומה = נבחר, מסגרת כחולה = נוכחי
- **סיבוב** — 90°/180°/270° על עמודים נבחרים / הכל / עמוד בודד · נשמר לקובץ · הפיך
- **מחיקה** — עמודים נבחרים (`Delete`) או עמוד בודד · חסימת מחיקת כל העמודים · הפיך
- **סידור מחדש** — גרירת תמונות ממוזערות (debounce 600ms)

### 3.3 מיזוג PDF (Merge)
- הוספת קבצים, סידור בגרירה, בחירת טווחי עמודים (`"1-5, 10"`) לכל קובץ
- תצוגת מספר עמודים לכל קובץ · פלט `merged.pdf` נטען לעורך · הפיך

### 3.4 פיצול PDF (Split)
- **שלושה מצבים:** טווחים מותאמים · כל N עמודים · עמודים נבחרים בלבד
- בחירת תיקיית יעד · שמות אוטומטיים (`filename_1-5.pdf`) · שמירת אצווה
- ולידציה של טווחים וגבולות עמודים

### 3.5 הערות וסימון (Annotations)
**סוגי הערות:**
1. **טקסט** — תיבות טקסט נגררות, רב‑שורתי, גלישת מילים, RTL מלא
2. **ציור חופשי** — חתימה/ציור עם צבע ועובי
3. **הדגשה (Highlight)** — מלבן שקוף‑למחצה (35%)
4. **מלבן ועיגול** — צבע קו ומילוי, ידיות שינוי גודל
5. **סימן ✓** ו‑**סימן ✗** — לחיצה בודדת למיקום
6. **תמונה** — הוספת תמונה מהמחשב (PNG/JPG/WEBP/GIF/BMP)

**בקרות עיצוב טקסט:** גופן (Sans/Serif/Mono), גודל (10–48pt), משקל (רגיל/מודגש),
צבע (6 קבועים + בורר מותאם).

**עריכת הערות:** בחירה, שינוי גודל (ידיות פינה), הזזה, עריכה בלחיצה כפולה,
מחיקה, העתק/גזור/הדבק (`Ctrl+C/X/V`, הדבקה בהיסט +15px).

**שמירה:** `Ctrl+S` צורב את ההערות לתוך ה‑PDF לצמיתות · undo/redo עד 50 מצבים.

### 3.6 הוספת תמונה (Insert Image)
- **בחירת קובץ** — כפתור "תמונה" בסרגל פותח דיאלוג בחירה (PNG, JPG, WEBP, GIF, BMP)
- **גרירה ושחרור** — גרירת קובץ תמונה לחלון כשמסמך פתוח נכנסת ישירות למצב מיקום
- **מיקום** — לחיצה בודדת ממקמת ברוחב ברירת מחדל (240pt) · גרירת מלבן קובעת גודל מותאם
- **שמירת יחס גובה‑רוחב** — התמונה אף פעם לא נמתחת; ידיות הפינה משנות גודל ביחס קבוע
- **עריכה** — הזזה, שינוי גודל, העתק/הדבק (`Ctrl+C/V`), מחיקה (`Delete`), undo/redo
- **המרה אוטומטית** — WEBP/GIF/BMP מומרים ל‑PNG (הפורמטים שנתמכים בהטבעה ל‑PDF)
- **שמירה** — התמונה נצרבת לתוך ה‑PDF ב‑`Ctrl+S` (תמונה זהה מוטבעת פעם אחת בלבד)

### 3.7 מילוי חכם (Smart Fill)
- **זיהוי שדות אוטומטי** — קווים תחתונים (`_____`), תיבות סימון (`☐☑☒`),
  דפוסי קו תחתון, צורות מלבניות וקטוריות
- **ניתוח סמנטי** — הסקת סוג שדה מהתווית: שם, ת״ז, טלפון, אימייל, חתימה, תאריך…
  עם ציון ביטחון (0–1)
- **עריכה** — שדות טקסט inline, תיבות סימון מחזוריות (ריק → ✓ → ✗), ניווט `Tab`
- **חיווי** — תגית "N שדות זוהו" · הערכים מיושמים בעת השמירה

### 3.8 חיתוך וחילוץ (Crop & Extract)
- **מצב חיתוך** — שכבת overlay עם 8 ידיות, גרירה לבחירת מלבן
- **חיתוך עמוד** — CropBox חדש (לא הרסני, הפיך), מגדיר CropBox/TrimBox/BleedBox
- **שמירה כ‑PDF** — חילוץ האזור הנבחר ל‑PDF חדש בעמוד אחד
  - שם אוטומטי `document_crop_YYYYMMDD_HHMMSS.pdf`
  - הטבעה כ‑XObject (שמירת וקטורים, טקסט נשאר ניתן לחיפוש)
- **מודע לסיבוב** — עובד נכון על עמודים מסובבים, קואורדינטות PDF פנימיות

### 3.9 מערכת Undo/Redo דו‑שכבתית
1. **רמת הערות** (עד 50 מצבים) — הוספה/מחיקה/עריכת הערות, תיבות סימון
2. **רמת PDF** (עד 30 מצבים) — פעולות עמוד (סיבוב, מחיקה, מיזוג, פיצול, crop)
- קיצורים: `Ctrl+Z` (undo), `Ctrl+Y` / `Ctrl+Shift+Z` (redo)
- מחסניות נפרדות · איפוס בטעינת קובץ חדש

### 3.10 סרגל צד (Sidebar)
- תצוגת רשת / רשימה · ניתן לשינוי גודל (200–500px)
- תמונות ממוזערות (Canvas) · חיווי עמוד נוכחי/נבחר
- פעולות לתמונה: קפיצה, בחירה, סיבוב 90°, מחיקה, גרירה לסידור
- "בחר הכל" / "נקה בחירה"

### 3.11 UI/UX
- **תגית מצב צפה** — מציגה את מצב ההערה הפעיל עם הנחיה
- **סרגל כותרת** — אייקון + "Adobe for desktop" + שם קובץ + undo/redo
- **Ribbon** — פעולות קובץ, סיבוב, מחיקה, מצבי הערות, מילוי חכם, ניווט, זום
- **סרגלי סגנון מותנים** — טקסט / ציור / צורה / סימון
- **מצבי טעינה ושגיאה** — ספינר עם "טוען...", טוסט שגיאה (3 שניות, אדום)
- **RTL מלא** (`dir="rtl"`) · תואם Windows/Mac/Linux

---

## 4. קיצורי מקלדת

| קיצור | פעולה |
|-------|-------|
| `Ctrl+O` | פתיחת קובץ PDF |
| `Ctrl+S` | שמירה (עם הערות) |
| `Ctrl+A` | בחירת כל העמודים |
| `Ctrl+Z` | ביטול (Undo) |
| `Ctrl+Y` / `Ctrl+Shift+Z` | ביצוע חוזר (Redo) |
| `Ctrl+C / X / V` | העתק / גזור / הדבק הערה |
| `Delete` | מחיקת הערה או עמודים נבחרים |
| `Escape` | ניקוי בחירה / יציאה ממצב הערה |
| מקשי חצים | ניווט בין עמודים |

---

## 5. ארכיטקטורת קבצים

```
src/
├── main/main.ts                 # תהליך Electron ראשי, מטפלי IPC
├── preload/preload.ts           # context bridge ל‑IPC מאובטח
├── renderer/
│   ├── App.tsx                  # רכיב שורש, תזמור יכולות
│   ├── index.tsx / index.html   # נקודת עיגון React (RTL)
│   ├── components/
│   │   ├── Toolbar.tsx          # Ribbon וסרגלי סגנון
│   │   ├── PdfViewer.tsx        # רינדור Canvas וגלילה
│   │   ├── Sidebar.tsx          # תמונות ממוזערות וסידור
│   │   ├── AnnotationLayer.tsx  # עריכת הערות
│   │   ├── CropOverlay.tsx      # בחירת חיתוך
│   │   ├── SmartFillLayer.tsx   # שדות טופס
│   │   ├── MergeDialog.tsx      # דיאלוג מיזוג
│   │   ├── SplitDialog.tsx      # דיאלוג פיצול
│   │   └── PageThumbnail.tsx    # רינדור תמונה בודדת
│   ├── hooks/usePdfDocument.ts  # ניהול מצב מרכזי + undo/redo
│   ├── utils/
│   │   ├── pdfOperations.ts     # מיזוג, פיצול, סיבוב, מחיקה
│   │   ├── annotations.ts       # צריבת הערות ל‑PDF
│   │   ├── smartFill.ts         # זיהוי ומילוי שדות
│   │   ├── cropPdf.ts           # לוגיקת חיתוך/חילוץ
│   │   ├── images.ts            # טעינת תמונות, המרה ל‑PNG, פענוח data URL
│   │   └── textShaping.ts       # פריסת טקסט עברי דו‑כיווני
│   └── assets/fonts/NotoSansHebrew-Regular.ttf
└── shared/types.ts              # ממשקי TypeScript משותפים
```

---

## 6. מבני נתונים עיקריים

### Annotation
```typescript
interface Annotation {
  id: string;
  type: 'text' | 'highlight' | 'rectangle' | 'circle' | 'line' | 'draw' | 'checkmark' | 'xmark' | 'image';
  pageIndex: number;
  x: number; y: number; width: number; height: number;
  content?: string;
  color: string;              // hex
  fontSize?: number;
  fontFamily?: 'sans' | 'serif' | 'mono';
  fontWeight?: 'regular' | 'bold';
  points?: { x: number; y: number }[];  // עבור draw
  thickness?: number;                    // עבור draw
  fillColor?: string | null;
  imageData?: string;         // data URL (image type)
  imageFormat?: 'png' | 'jpg';
}
```

### FillField (Smart Fill)
```typescript
interface FillField {
  id: string;
  type: 'text' | 'checkbox';
  pageIndex: number;
  x: number; y: number; width: number; height: number;
  source?: 'underscore' | 'rectangle' | 'underline';
  label?: string;
  fieldType?: FieldType;      // name/id/phone/email/signature/date...
  confidence?: number;        // 0–1
}
```

### PdfState (מצב האפליקציה)
```typescript
interface PdfState {
  pdfBytes: Uint8Array | null;
  pdfDoc: PDFDocumentProxy | null;
  fileName: string;
  totalPages: number;
  currentPage: number;
  zoom: number;
  annotations: Annotation[];
  selectedPages: Set<number>;
  pageOrder: number[];
  loading: boolean;
  error: string | null;
  smartFillActive: boolean;
  fillFields: FillField[];
  pageHeights: Record<number, number>;
  fillValues: Record<string, string | boolean>;
}
```

---

## 7. הרצה ופיתוח

- **הרצת פיתוח:** `npm start` (Electron Forge; renderer על פורט 9000)
- **אריזה:** דרך Electron Forge (`forge.config.js`)
- **דף נחיתה שיווקי:** פרויקט Vite+React נפרד ב‑`landing-demo/` (לא משולב באפליקציה)

---

## 8. תקציר יכולות

✅ עורך PDF שולחני מלא (Windows / macOS / Linux)
✅ רינדור עברית RTL עם תמיכה דו‑כיוונית
✅ פעולות עמוד מתקדמות (מיזוג, פיצול, סיבוב, מחיקה, סידור)
✅ מערכת הערות עשירה (טקסט, צורות, ציור חופשי, תמונות, מילוי חכם)
✅ חיתוך לא‑הרסני עם חילוץ ל‑PDF
✅ זיהוי ומילוי שדות טופס אוטומטי
✅ Undo/Redo דו‑שכבתי (הערות + פעולות PDF)
✅ טעינת קבצים וסידור עמודים בגרירה
✅ ממשק בהשראת Acrobat עם Tailwind
✅ קיצורי מקלדת לפעולות נפוצות
✅ תמיכה רב‑לשונית (עברית כברירת מחדל, טקסט מעורב)
