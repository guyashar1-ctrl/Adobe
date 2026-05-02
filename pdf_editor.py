"""
PDF Editor Pro — Cross-platform PDF editor
Built with PyQt6 + PyMuPDF (fitz)
"""

import sys
import os
import re
import fitz  # PyMuPDF
import qtawesome as qta

from PyQt6.QtWidgets import (
    QApplication, QMainWindow, QWidget, QVBoxLayout, QHBoxLayout,
    QToolBar, QToolButton, QLabel, QScrollArea, QFileDialog,
    QSpinBox, QSplitter, QMessageBox, QInputDialog, QMenu,
    QListWidget, QListWidgetItem, QAbstractItemView,
    QStatusBar, QDialog, QRadioButton, QButtonGroup, QGroupBox,
    QDialogButtonBox, QLineEdit, QPushButton, QFrame,
    QGridLayout, QSizePolicy, QGraphicsDropShadowEffect,
    QComboBox, QColorDialog, QCheckBox,
)
from PyQt6.QtGui import (
    QPixmap, QImage, QIcon, QAction, QKeySequence, QPainter,
    QColor, QFont, QCursor, QWheelEvent, QMouseEvent, QPen, QBrush,
    QDragEnterEvent, QDropEvent, QPolygon, QPainterPath, QDrag,
)
from PyQt6.QtCore import (
    Qt, QSize, QPoint, QPointF, QRect, QRectF, QMimeData, QTimer, pyqtSignal, QEvent,
    QMargins,
)
from PyQt6.QtWidgets import QLayout, QWidgetItem  # for FlowLayout

# Hebrew font paths (Windows)
HEBREW_FONT = "C:/Windows/Fonts/david.ttf"
FALLBACK_FONT = "C:/Windows/Fonts/arial.ttf"
TIMES_FONT = "C:/Windows/Fonts/times.ttf"
COURIER_FONT = "C:/Windows/Fonts/cour.ttf"

HEBREW_RE = re.compile(r'[\u0590-\u05FF]')

FONT_CHOICES = {
    'Arial': FALLBACK_FONT,
    'David': HEBREW_FONT,
    'Times': TIMES_FONT,
    'Courier': COURIER_FONT,
}

# ----- Adobe Acrobat-inspired light palette -----
DARK_BG = "#f5f7fa"          # page container backdrop
CANVAS_BG = "#e8ebf0"         # PDF viewport background
PANEL_BG = "#ffffff"          # sidebar / panel
TOOLBAR_BG = "#ffffff"        # ribbon
TITLEBAR_BG = "#f8fafc"       # title strip
HOVER_BG = "#f1f5f9"
HOVER_BG_STRONG = "#e2e8f0"
SELECTED_BG = "#fde8e6"       # subtle red tint for selected thumbnails
ACCENT = "#e60000"            # Adobe red
ACCENT_HOVER = "#ff2418"
ACCENT_DEEP = "#b80000"
ACCENT_SOFT = "#fef2f2"
BLUE_ACCENT = "#1473e6"       # secondary blue (like Acrobat's "page current" ring)
TEXT_PRIMARY = "#1f2937"
TEXT_SECONDARY = "#475569"
TEXT_MUTED = "#94a3b8"
BORDER = "#e2e8f0"
BORDER_STRONG = "#cbd5e1"
BORDER_LIGHT = "#f1f5f9"
DANGER = "#e60000"
DANGER_HOVER = "#ff2418"
SUCCESS = "#047857"
ICON_COLOR = "#475569"
ICON_ACTIVE = "#e60000"


def get_hebrew_font_path():
    for path in [HEBREW_FONT, FALLBACK_FONT]:
        if os.path.exists(path):
            return path
    return None


# ============================================================================
# Merge Dialog — drag-and-drop file list with reorder/remove
# ============================================================================
class MergeDialog(QDialog):
    """Friendly merge dialog with file list, reordering, and remove buttons."""

    def __init__(self, parent=None, initial_files=None):
        super().__init__(parent)
        self.setWindowTitle('מיזוג קבצי PDF')
        self.setMinimumSize(550, 420)
        self.setStyleSheet(f"""
            QDialog {{ background-color: {DARK_BG}; color: {TEXT_PRIMARY}; }}
            QLabel {{ color: {TEXT_PRIMARY}; }}
            QPushButton {{
                background-color: {TOOLBAR_BG}; color: {TEXT_PRIMARY};
                border: 1px solid {BORDER}; border-radius: 6px;
                padding: 8px 16px; font-size: 13px;
            }}
            QPushButton:hover {{ background-color: {HOVER_BG}; }}
            QPushButton#primary {{
                background-color: {ACCENT}; color: white; border: none;
            }}
            QPushButton#primary:hover {{ background-color: {ACCENT_HOVER}; }}
            QListWidget {{
                background-color: {PANEL_BG}; color: {TEXT_PRIMARY};
                border: 2px dashed {BORDER}; border-radius: 8px;
                font-size: 13px; padding: 8px;
            }}
            QListWidget::item {{
                padding: 8px; border-radius: 4px; margin: 2px 0;
            }}
            QListWidget::item:selected {{
                background-color: {SELECTED_BG};
            }}
        """)

        layout = QVBoxLayout(self)
        layout.setSpacing(12)

        # Header
        header = QLabel('בחר קבצים למיזוג וסדר אותם בגרירה')
        header.setStyleSheet('font-size: 15px; font-weight: bold;')
        layout.addWidget(header)

        # File list
        self.file_list = QListWidget()
        self.file_list.setDragDropMode(QAbstractItemView.DragDropMode.InternalMove)
        self.file_list.setDefaultDropAction(Qt.DropAction.MoveAction)
        self.file_list.setSelectionMode(QAbstractItemView.SelectionMode.SingleSelection)
        layout.addWidget(self.file_list)

        if initial_files:
            for f in initial_files:
                self._add_file_item(f)

        # Buttons row
        btn_row = QHBoxLayout()
        add_btn = QPushButton('➕ הוסף קבצים')
        add_btn.clicked.connect(self._add_files)
        btn_row.addWidget(add_btn)

        remove_btn = QPushButton('🗑️ הסר נבחר')
        remove_btn.clicked.connect(self._remove_selected)
        btn_row.addWidget(remove_btn)

        move_up_btn = QPushButton('⬆️')
        move_up_btn.setFixedWidth(50)
        move_up_btn.clicked.connect(self._move_up)
        btn_row.addWidget(move_up_btn)

        move_down_btn = QPushButton('⬇️')
        move_down_btn.setFixedWidth(50)
        move_down_btn.clicked.connect(self._move_down)
        btn_row.addWidget(move_down_btn)

        btn_row.addStretch()
        layout.addLayout(btn_row)

        # OK / Cancel
        bottom_row = QHBoxLayout()
        bottom_row.addStretch()
        cancel_btn = QPushButton('ביטול')
        cancel_btn.clicked.connect(self.reject)
        bottom_row.addWidget(cancel_btn)

        merge_btn = QPushButton('מזג קבצים')
        merge_btn.setObjectName('primary')
        merge_btn.clicked.connect(self.accept)
        bottom_row.addWidget(merge_btn)
        layout.addLayout(bottom_row)

    def _add_file_item(self, path: str):
        name = os.path.basename(path)
        size_mb = os.path.getsize(path) / (1024 * 1024)
        item = QListWidgetItem(f'📄 {name}  ({size_mb:.1f} MB)')
        item.setData(Qt.ItemDataRole.UserRole, path)
        self.file_list.addItem(item)

    def _add_files(self):
        paths, _ = QFileDialog.getOpenFileNames(
            self, 'בחר קבצי PDF', '', 'PDF Files (*.pdf)'
        )
        for p in paths:
            self._add_file_item(p)

    def _remove_selected(self):
        for item in self.file_list.selectedItems():
            self.file_list.takeItem(self.file_list.row(item))

    def _move_up(self):
        row = self.file_list.currentRow()
        if row > 0:
            item = self.file_list.takeItem(row)
            self.file_list.insertItem(row - 1, item)
            self.file_list.setCurrentRow(row - 1)

    def _move_down(self):
        row = self.file_list.currentRow()
        if row < self.file_list.count() - 1:
            item = self.file_list.takeItem(row)
            self.file_list.insertItem(row + 1, item)
            self.file_list.setCurrentRow(row + 1)

    def get_file_paths(self) -> list[str]:
        paths = []
        for i in range(self.file_list.count()):
            path = self.file_list.item(i).data(Qt.ItemDataRole.UserRole)
            if path:
                paths.append(path)
        return paths


# ============================================================================
# Split Dialog — split by page count or by custom ranges
# ============================================================================
class SplitDialog(QDialog):
    """Friendly split dialog with multiple options."""

    def __init__(self, total_pages: int, parent=None):
        super().__init__(parent)
        self.setWindowTitle('פיצול PDF')
        self.setMinimumWidth(450)
        self.total_pages = total_pages
        self.setStyleSheet(f"""
            QDialog {{ background-color: {DARK_BG}; color: {TEXT_PRIMARY}; }}
            QGroupBox {{
                color: {TEXT_PRIMARY}; border: 1px solid {BORDER};
                border-radius: 8px; margin-top: 12px; padding: 16px; padding-top: 28px;
                font-size: 14px; font-weight: bold;
            }}
            QGroupBox::title {{ subcontrol-origin: margin; padding: 0 8px; }}
            QRadioButton {{ color: {TEXT_PRIMARY}; font-size: 13px; spacing: 8px; }}
            QSpinBox, QLineEdit {{
                background-color: {PANEL_BG}; color: {TEXT_PRIMARY};
                border: 1px solid {BORDER}; border-radius: 4px; padding: 6px;
                font-size: 13px;
            }}
            QPushButton {{
                background-color: {TOOLBAR_BG}; color: {TEXT_PRIMARY};
                border: 1px solid {BORDER}; border-radius: 6px;
                padding: 8px 16px; font-size: 13px;
            }}
            QPushButton:hover {{ background-color: {HOVER_BG}; }}
            QPushButton#primary {{
                background-color: {ACCENT}; color: white; border: none;
            }}
            QPushButton#primary:hover {{ background-color: {ACCENT_HOVER}; }}
            QLabel {{ color: {TEXT_SECONDARY}; font-size: 12px; }}
        """)

        layout = QVBoxLayout(self)
        layout.setSpacing(12)

        info = QLabel(f'המסמך מכיל {total_pages} עמודים')
        info.setStyleSheet(f'color: {TEXT_PRIMARY}; font-size: 14px; font-weight: bold;')
        layout.addWidget(info)

        # Split mode group
        group = QGroupBox('שיטת פיצול')
        group_layout = QVBoxLayout(group)

        self.radio_every = QRadioButton('פצל כל X עמודים')
        self.radio_every.setChecked(True)
        group_layout.addWidget(self.radio_every)

        every_row = QHBoxLayout()
        every_row.addSpacing(24)
        self.every_spin = QSpinBox()
        self.every_spin.setMinimum(1)
        self.every_spin.setMaximum(total_pages)
        self.every_spin.setValue(1)
        every_row.addWidget(QLabel('כל'))
        every_row.addWidget(self.every_spin)
        every_row.addWidget(QLabel('עמודים'))
        every_row.addStretch()
        group_layout.addLayout(every_row)

        self.radio_ranges = QRadioButton('פצל לפי טווחים')
        group_layout.addWidget(self.radio_ranges)

        range_row = QHBoxLayout()
        range_row.addSpacing(24)
        self.range_input = QLineEdit()
        self.range_input.setPlaceholderText(f'לדוגמה: 1-3, 4-{total_pages}')
        self.range_input.setEnabled(False)
        range_row.addWidget(self.range_input)
        group_layout.addLayout(range_row)

        self.radio_single = QRadioButton('כל עמוד כקובץ נפרד')
        group_layout.addWidget(self.radio_single)

        layout.addWidget(group)

        # Radio button logic
        self.radio_every.toggled.connect(lambda c: self.every_spin.setEnabled(c))
        self.radio_ranges.toggled.connect(lambda c: self.range_input.setEnabled(c))

        # OK / Cancel
        bottom_row = QHBoxLayout()
        bottom_row.addStretch()
        cancel_btn = QPushButton('ביטול')
        cancel_btn.clicked.connect(self.reject)
        bottom_row.addWidget(cancel_btn)

        split_btn = QPushButton('פצל')
        split_btn.setObjectName('primary')
        split_btn.clicked.connect(self.accept)
        bottom_row.addWidget(split_btn)
        layout.addLayout(bottom_row)

    def get_ranges(self) -> list[tuple[int, int]]:
        """Return 0-indexed page ranges to split."""
        if self.radio_single.isChecked():
            return [(i, i) for i in range(self.total_pages)]
        elif self.radio_every.isChecked():
            n = self.every_spin.value()
            ranges = []
            for start in range(0, self.total_pages, n):
                end = min(start + n - 1, self.total_pages - 1)
                ranges.append((start, end))
            return ranges
        else:
            return self._parse_ranges(self.range_input.text())

    def _parse_ranges(self, text: str) -> list[tuple[int, int]]:
        ranges = []
        for part in text.split(','):
            part = part.strip()
            if '-' in part:
                a, b = part.split('-', 1)
                s = max(1, int(a.strip()))
                e = min(self.total_pages, int(b.strip()))
                if s <= e:
                    ranges.append((s - 1, e - 1))
            elif part.isdigit():
                n = int(part)
                if 1 <= n <= self.total_pages:
                    ranges.append((n - 1, n - 1))
        return ranges


# ============================================================================
# Thumbnail Widget — one per page in sidebar, with hover action buttons
# ============================================================================
class PageThumbnailWidget(QFrame):
    """Single page thumbnail with rotate/delete buttons on hover."""

    clicked = pyqtSignal(int, int)  # page_index, modifier_int (Qt.KeyboardModifier value)
    rotate_requested = pyqtSignal(int, int)  # page_index, degrees
    delete_requested = pyqtSignal(int)
    context_menu_requested = pyqtSignal(int, QPoint)  # page_index, global_pos

    def __init__(self, page_index: int, pixmap: QPixmap, parent=None,
                 *, thumb_size: tuple[int, int] = (170, 200)):
        super().__init__(parent)
        self.page_index = page_index
        self._selected = False

        # Mouse-tracking for press/release click logic
        self._press_pos: QPoint | None = None
        self._drag_in_progress = False

        w, h = thumb_size
        self.setFixedSize(w, h)
        self.setCursor(QCursor(Qt.CursorShape.PointingHandCursor))

        layout = QVBoxLayout(self)
        layout.setContentsMargins(6, 6, 6, 2)
        layout.setSpacing(2)

        # Thumbnail image — leave room for page number under it
        self._thumb_label = QLabel()
        self._thumb_label.setAlignment(Qt.AlignmentFlag.AlignCenter)
        scaled = pixmap.scaled(
            w - 30, h - 45, Qt.AspectRatioMode.KeepAspectRatio,
            Qt.TransformationMode.SmoothTransformation
        )
        self._thumb_label.setPixmap(scaled)
        self._thumb_label.setStyleSheet(
            f'background: white; border-radius: 3px; border: 1px solid {BORDER};'
        )
        layout.addWidget(self._thumb_label)

        # Page number
        self._num_label = QLabel(str(page_index + 1))
        self._num_label.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self._num_label.setStyleSheet(
            f'color: {TEXT_MUTED}; font-size: 11px; font-weight: 500; background: transparent;'
        )
        layout.addWidget(self._num_label)


        # Hover action buttons (hidden by default)
        self._actions_bar = QWidget(self)
        self._actions_bar.setGeometry(4, 4, 152, 28)
        self._actions_bar.setStyleSheet(
            'background-color: rgba(15,23,42,0.78); border-radius: 6px;'
        )
        actions_layout = QHBoxLayout(self._actions_bar)
        actions_layout.setContentsMargins(4, 2, 4, 2)
        actions_layout.setSpacing(2)

        # Rotate left
        rot_left_btn = QPushButton()
        rot_left_btn.setIcon(qta.icon('fa5s.undo', color='white'))
        rot_left_btn.setFixedSize(26, 24)
        rot_left_btn.setStyleSheet(self._action_btn_style())
        rot_left_btn.setToolTip('סובב שמאלה')
        rot_left_btn.clicked.connect(lambda: self.rotate_requested.emit(self.page_index, -90))
        actions_layout.addWidget(rot_left_btn)

        # Rotate right
        rot_right_btn = QPushButton()
        rot_right_btn.setIcon(qta.icon('fa5s.redo', color='white'))
        rot_right_btn.setFixedSize(26, 24)
        rot_right_btn.setStyleSheet(self._action_btn_style())
        rot_right_btn.setToolTip('סובב ימינה')
        rot_right_btn.clicked.connect(lambda: self.rotate_requested.emit(self.page_index, 90))
        actions_layout.addWidget(rot_right_btn)

        actions_layout.addStretch()

        # Delete button
        del_btn = QPushButton()
        del_btn.setIcon(qta.icon('fa5s.trash-alt', color='#fca5a5'))
        del_btn.setFixedSize(26, 24)
        del_btn.setStyleSheet(self._action_btn_style(danger=True))
        del_btn.setToolTip('מחק עמוד')
        del_btn.clicked.connect(lambda: self.delete_requested.emit(self.page_index))
        actions_layout.addWidget(del_btn)

        self._actions_bar.hide()
        self._update_style()

    def _action_btn_style(self, danger=False):
        bg_hover = 'rgba(239,68,68,0.55)' if danger else 'rgba(255,255,255,0.18)'
        return f"""
            QPushButton {{
                background: transparent;
                border: none; border-radius: 4px;
            }}
            QPushButton:hover {{ background: {bg_hover}; }}
        """

    def resizeEvent(self, event):
        # Keep the floating actions bar pinned to the top of the thumbnail
        self._actions_bar.setGeometry(4, 4, max(40, self.width() - 8), 28)
        super().resizeEvent(event)

    def set_selected(self, selected: bool):
        self._selected = selected
        self._update_style()

    def _update_style(self):
        if self._selected:
            self.setStyleSheet(
                f'PageThumbnailWidget {{ background: #eff6ff; '
                f'border: 2px solid {BLUE_ACCENT}; border-radius: 8px; }}'
            )
        else:
            self.setStyleSheet(
                f'PageThumbnailWidget {{ background: transparent; '
                f'border: 2px solid transparent; border-radius: 8px; }}'
            )

    def enterEvent(self, event):
        self._actions_bar.show()
        if not self._selected:
            self.setStyleSheet(
                f'PageThumbnailWidget {{ background: {HOVER_BG}; '
                f'border: 2px solid {BORDER_STRONG}; border-radius: 8px; }}'
            )
        super().enterEvent(event)

    def leaveEvent(self, event):
        self._actions_bar.hide()
        self._update_style()
        super().leaveEvent(event)

    def mousePressEvent(self, event: QMouseEvent):
        if event.button() == Qt.MouseButton.LeftButton:
            self._press_pos = event.pos()
            self._drag_in_progress = False
        super().mousePressEvent(event)

    def mouseReleaseEvent(self, event: QMouseEvent):
        if event.button() == Qt.MouseButton.LeftButton:
            pos = self._press_pos
            drag_active = self._drag_in_progress
            self._press_pos = None
            self._drag_in_progress = False
            # Only fire click if there was a press that didn't escalate into a drag.
            if pos is not None and not drag_active:
                moved = (event.pos() - pos).manhattanLength()
                if moved < QApplication.startDragDistance():
                    # Convert flag-enum modifiers to a plain int to survive
                    # the signal boundary unambiguously.
                    self.clicked.emit(self.page_index, int(event.modifiers().value))
        super().mouseReleaseEvent(event)

    def begin_drag(self):
        """Notify the thumbnail that a drag has started — suppress pending click."""
        self._drag_in_progress = True
        self._press_pos = None

    def contextMenuEvent(self, event):
        self.context_menu_requested.emit(self.page_index, event.globalPos())
        event.accept()


# ============================================================================
# Sidebar — scrollable list of PageThumbnailWidgets
# ============================================================================
import json

PDF_PAGES_MIME = 'application/x-pdf-pages'


class _SidebarContainer(QWidget):
    """Inner container of PageSidebar that accepts drops for page reordering
    and for inserting external PDF files between pages."""

    drop_at_index = pyqtSignal(int, list)  # target_index, moved_indices (internal reorder)
    drop_files_at_index = pyqtSignal(int, list)  # target_index, list[str] of PDF paths

    GAP_SIZE = 20  # visual gap (px) opened between pages at the drop target

    def __init__(self, parent=None):
        super().__init__(parent)
        self.setAcceptDrops(True)
        self._drop_indicator_y: int | None = None
        self._drop_index: int | None = None  # target index for visual gap

        self._autoscroll_dir: int = 0
        self._autoscroll_timer = QTimer(self)
        self._autoscroll_timer.setInterval(16)
        self._autoscroll_timer.timeout.connect(self._autoscroll_tick)
        self._scroll_area = None  # set by PageSidebar

    def set_scroll_area(self, scroll: QScrollArea):
        self._scroll_area = scroll

    @staticmethod
    def _extract_pdf_paths(mime) -> list[str]:
        if not mime.hasUrls():
            return []
        out = []
        for u in mime.urls():
            p = u.toLocalFile()
            if p and p.lower().endswith('.pdf') and os.path.isfile(p):
                out.append(p)
        return out

    def dragEnterEvent(self, ev):
        mime = ev.mimeData()
        if mime.hasFormat(PDF_PAGES_MIME) or self._extract_pdf_paths(mime):
            ev.acceptProposedAction()
        else:
            ev.ignore()

    def dragMoveEvent(self, ev):
        mime = ev.mimeData()
        if mime.hasFormat(PDF_PAGES_MIME) or self._extract_pdf_paths(mime):
            ev.acceptProposedAction()
            y = int(ev.position().y())
            self._drop_indicator_y = y
            new_idx = self._hit_test_index(y)
            if new_idx != self._drop_index:
                self._drop_index = new_idx
                self._apply_gap()
            self._maybe_autoscroll(ev)
            self.update()
        else:
            ev.ignore()

    def dragLeaveEvent(self, ev):
        self._drop_indicator_y = None
        self._drop_index = None
        self._apply_gap()
        self._stop_autoscroll()
        self.update()

    # ----- Visual gap between pages at the drop target -----
    def _apply_gap(self):
        """Insert/remove a spacer widget in the layout so pages visually separate
        around the drop target."""
        layout = self.layout()
        if layout is None:
            return

        # Remove previous spacer if any
        sp = getattr(self, '_gap_spacer', None)
        if sp is not None:
            layout.removeWidget(sp)
            sp.deleteLater()
            self._gap_spacer = None

        if self._drop_index is None:
            return

        thumb_count = sum(
            1 for i in range(layout.count())
            if isinstance(layout.itemAt(i).widget(), PageThumbnailWidget)
        )
        sp = QWidget(self)
        sp.setFixedHeight(self.GAP_SIZE)
        sp.setAttribute(Qt.WidgetAttribute.WA_TransparentForMouseEvents, True)
        insert_at = min(self._drop_index, thumb_count)
        layout.insertWidget(insert_at, sp)
        self._gap_spacer = sp

    # ----- Auto-scroll when drag hovers near edges of the viewport -----
    def _maybe_autoscroll(self, ev):
        if self._scroll_area is None:
            return
        vbar = self._scroll_area.verticalScrollBar()
        vp_h = self._scroll_area.viewport().height()
        # ev.position() is in container coords; convert to viewport coords
        y_vp = int(ev.position().y()) - vbar.value()
        threshold = 40
        direction = 0
        if y_vp < threshold:
            direction = -1
        elif y_vp > vp_h - threshold:
            direction = 1
        if direction != self._autoscroll_dir:
            self._autoscroll_dir = direction
            if direction == 0:
                self._autoscroll_timer.stop()
            else:
                self._autoscroll_timer.start()

    def _autoscroll_tick(self):
        if self._scroll_area is None or self._autoscroll_dir == 0:
            return
        vbar = self._scroll_area.verticalScrollBar()
        vbar.setValue(vbar.value() + self._autoscroll_dir * 14)

    def _stop_autoscroll(self):
        self._autoscroll_dir = 0
        self._autoscroll_timer.stop()

    def dropEvent(self, ev):
        mime = ev.mimeData()
        y = int(ev.position().y())
        target = self._hit_test_index(y)
        self._drop_indicator_y = None
        self._drop_index = None
        self._apply_gap()
        self._stop_autoscroll()
        self.update()

        if mime.hasFormat(PDF_PAGES_MIME):
            try:
                indices = json.loads(bytes(mime.data(PDF_PAGES_MIME)).decode())
            except Exception:
                ev.ignore()
                return
            self.drop_at_index.emit(target, list(indices))
            ev.acceptProposedAction()
            return

        paths = self._extract_pdf_paths(mime)
        if paths:
            self.drop_files_at_index.emit(target, paths)
            ev.acceptProposedAction()
            return

        ev.ignore()

    def _hit_test_index(self, y: int) -> int:
        """Return the insertion index (among thumbnails) that the y-coord points to."""
        layout = self.layout()
        if layout is None:
            return 0
        thumb_idx = 0
        for i in range(layout.count()):
            w = layout.itemAt(i).widget()
            if not isinstance(w, PageThumbnailWidget):
                continue
            top = w.y()
            mid = top + w.height() // 2
            if y < mid:
                return thumb_idx
            thumb_idx += 1
        return thumb_idx

    def paintEvent(self, ev):
        super().paintEvent(ev)
        if self._drop_indicator_y is None:
            return
        sp = getattr(self, '_gap_spacer', None)
        if sp is None:
            return
        # Draw the indicator at the vertical center of the gap spacer
        y = sp.y() + sp.height() // 2
        p = QPainter(self)
        p.setRenderHint(QPainter.RenderHint.Antialiasing, True)
        # Main line
        pen = QPen(QColor(ACCENT), 3)
        pen.setCapStyle(Qt.PenCapStyle.RoundCap)
        p.setPen(pen)
        p.drawLine(18, y, self.width() - 18, y)
        # Circular end caps (arrow markers)
        p.setBrush(QColor(ACCENT))
        p.setPen(Qt.PenStyle.NoPen)
        r = 4
        p.drawEllipse(QPoint(14, y), r, r)
        p.drawEllipse(QPoint(self.width() - 14, y), r, r)
        p.end()


class PageSidebar(QWidget):
    """Sidebar: action bar on top + scroll area with thumbnail widgets."""

    page_clicked = pyqtSignal(int)
    rotate_requested = pyqtSignal(int, int)
    delete_requested = pyqtSignal(int)
    selection_changed = pyqtSignal(set)
    reorder_requested = pyqtSignal(list)
    insert_files_requested = pyqtSignal(int, list)  # target_index, list[paths]
    rotate_selected_requested = pyqtSignal()
    delete_selected_requested = pyqtSignal()
    context_menu_requested = pyqtSignal(int, QPoint)  # page_index, global_pos

    def __init__(self, parent=None):
        super().__init__(parent)
        self.setFixedWidth(230)
        self.setStyleSheet(f"""
            QWidget {{ background: {PANEL_BG}; }}
        """)

        root = QVBoxLayout(self)
        root.setContentsMargins(0, 0, 0, 0)
        root.setSpacing(0)

        # Outer border (visually separates from viewer on its left edge)
        self.setStyleSheet(self.styleSheet() + f"""
            PageSidebar {{ border-left: 1px solid {BORDER}; }}
        """)

        # ----- Action bar (appears when selection exists) -----
        self._action_bar = self._build_action_bar()
        self._action_bar.setVisible(False)
        root.addWidget(self._action_bar)

        # ----- Scroll area with thumbnails -----
        self._scroll = QScrollArea(self)
        self._scroll.setWidgetResizable(True)
        self._scroll.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
        self._scroll.setStyleSheet(f"QScrollArea {{ background: {PANEL_BG}; border: none; }}")

        self._container = _SidebarContainer()
        self._container.setObjectName('sb_container')
        self._container.setStyleSheet(f'QWidget#sb_container {{ background: {PANEL_BG}; }}')
        self._container.drop_at_index.connect(self._on_drop)
        self._container.drop_files_at_index.connect(self.insert_files_requested.emit)
        self._container.set_scroll_area(self._scroll)
        self._layout = QVBoxLayout(self._container)
        self._layout.setContentsMargins(8, 8, 8, 8)
        self._layout.setSpacing(6)
        self._layout.setAlignment(Qt.AlignmentFlag.AlignTop | Qt.AlignmentFlag.AlignHCenter)
        self._scroll.setWidget(self._container)
        root.addWidget(self._scroll, 1)

        self._thumbnails: list[PageThumbnailWidget] = []
        self._current_page = -1
        self._selected: set[int] = set()
        self._last_anchor: int = -1
        self._drag_origin: tuple[int, QPoint] | None = None

    def _build_action_bar(self) -> QWidget:
        """Adobe-style action bar: subtle light background, blue accent, flat buttons."""
        bar = QWidget()
        bar.setFixedHeight(44)
        bar.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Fixed)
        bar.setStyleSheet(f"""
            QWidget {{
                background: #f8fafc;
                border-bottom: 1px solid {BORDER};
            }}
            QLabel {{
                background: transparent;
                color: {TEXT_PRIMARY};
                font-weight: 600;
                font-size: 12px;
            }}
            QToolButton {{
                background: transparent;
                color: {TEXT_SECONDARY};
                border: 1px solid transparent;
                border-radius: 5px;
                padding: 0;
            }}
            QToolButton:hover {{
                background: #eff6ff;
                border-color: {BLUE_ACCENT};
                color: {BLUE_ACCENT};
            }}
            QToolButton:pressed {{ background: #dbeafe; }}
        """)
        lay = QHBoxLayout(bar)
        lay.setContentsMargins(10, 4, 8, 4)
        lay.setSpacing(4)

        self._sel_count_label = QLabel('0 נבחרו')
        self._sel_count_label.setAlignment(
            Qt.AlignmentFlag.AlignRight | Qt.AlignmentFlag.AlignVCenter
        )
        self._sel_count_label.setMinimumWidth(110)
        self._sel_count_label.setSizePolicy(
            QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Fixed
        )
        lay.addWidget(self._sel_count_label, 1)

        def _small_btn(icon_name: str, tip: str, handler) -> QToolButton:
            b = QToolButton()
            b.setIcon(qta.icon(icon_name, color=TEXT_SECONDARY, color_active=BLUE_ACCENT))
            b.setIconSize(QSize(14, 14))
            b.setFixedSize(28, 28)
            b.setToolTip(tip)
            b.clicked.connect(handler)
            return b

        lay.addWidget(_small_btn('fa5s.redo', 'סובב נבחרים',
                                 self.rotate_selected_requested.emit))
        lay.addWidget(_small_btn('fa5s.trash-alt', 'מחק נבחרים',
                                 self.delete_selected_requested.emit))
        lay.addWidget(_small_btn('fa5s.times', 'נקה בחירה (Esc)',
                                 self.clear_selection))

        return bar

    # ---------- Thumbnail management ----------
    def load_thumbnails(self, doc: fitz.Document):
        for t in self._thumbnails:
            self._layout.removeWidget(t)
            t.deleteLater()
        self._thumbnails.clear()

        for i in range(len(doc)):
            page = doc[i]
            pix = page.get_pixmap(matrix=fitz.Matrix(0.35, 0.35))
            img = QImage(pix.samples, pix.width, pix.height, pix.stride, QImage.Format.Format_RGB888)
            pixmap = QPixmap.fromImage(img)

            thumb = PageThumbnailWidget(i, pixmap)
            thumb.clicked.connect(self._on_thumb_clicked)
            thumb.rotate_requested.connect(self.rotate_requested.emit)
            thumb.delete_requested.connect(self.delete_requested.emit)
            thumb.context_menu_requested.connect(self.context_menu_requested.emit)
            thumb.installEventFilter(self)
            self._layout.addWidget(thumb)
            self._thumbnails.append(thumb)

        # Clear any stale selection
        self._selected = {i for i in self._selected if 0 <= i < len(self._thumbnails)}
        self._refresh_selection_visuals()

    # ---------- Click handling ----------
    def _on_thumb_clicked(self, page_index: int, modifiers: int):
        ctrl_val = int(Qt.KeyboardModifier.ControlModifier.value)
        shift_val = int(Qt.KeyboardModifier.ShiftModifier.value)
        ctrl = bool(modifiers & ctrl_val)
        shift = bool(modifiers & shift_val)

        if shift and self._last_anchor >= 0:
            lo = min(self._last_anchor, page_index)
            hi = max(self._last_anchor, page_index)
            if ctrl:
                self._selected |= set(range(lo, hi + 1))
            else:
                self._selected = set(range(lo, hi + 1))
        elif ctrl:
            if page_index in self._selected:
                self._selected.discard(page_index)
            else:
                self._selected.add(page_index)
            self._last_anchor = page_index
        else:
            self._selected = {page_index}
            self._last_anchor = page_index

        self._current_page = page_index
        self._refresh_selection_visuals()
        self.selection_changed.emit(set(self._selected))
        self.page_clicked.emit(page_index)

    def highlight_page(self, page_index: int):
        """Called when the viewer scrolls to a different page.
        If the user is in single-page mode, sync the blue marker to follow.
        If the user has an explicit multi-selection, leave it alone."""
        self._current_page = page_index
        if len(self._selected) <= 1:
            self._selected = {page_index}
            self._last_anchor = page_index
            self._refresh_selection_visuals()
            self.selection_changed.emit(set(self._selected))

    def _refresh_selection_visuals(self):
        for t in self._thumbnails:
            t.set_selected(t.page_index in self._selected)
        count = len(self._selected)
        if count > 0:
            self._sel_count_label.setText(f'{count} נבחרו')
            self._action_bar.setVisible(True)
        else:
            self._action_bar.setVisible(False)

    def get_selected_indices(self) -> list[int]:
        if self._selected:
            return sorted(self._selected)
        return [self._current_page] if self._current_page >= 0 else []

    def clear_selection(self):
        self._selected.clear()
        self._refresh_selection_visuals()
        self.selection_changed.emit(set())

    def select_all(self):
        self._selected = set(range(len(self._thumbnails)))
        self._refresh_selection_visuals()
        self.selection_changed.emit(set(self._selected))

    # ---------- Drag origin tracking via event filter on thumbnails ----------
    def eventFilter(self, obj, ev):
        if isinstance(obj, PageThumbnailWidget):
            if ev.type() == QEvent.Type.MouseButtonPress and ev.button() == Qt.MouseButton.LeftButton:
                self._drag_origin = (obj.page_index, QPoint(ev.position().toPoint()))
            elif ev.type() == QEvent.Type.MouseMove and self._drag_origin is not None:
                if not (ev.buttons() & Qt.MouseButton.LeftButton):
                    self._drag_origin = None
                    return False
                origin_idx, origin_pt = self._drag_origin
                if (ev.position().toPoint() - origin_pt).manhattanLength() >= QApplication.startDragDistance():
                    self._start_drag(obj, origin_idx)
                    self._drag_origin = None
                    return True
            elif ev.type() == QEvent.Type.MouseButtonRelease:
                self._drag_origin = None
        return super().eventFilter(obj, ev)

    def _start_drag(self, thumb: PageThumbnailWidget, origin_idx: int):
        # Notify the thumbnail so it won't fire a spurious click when the
        # drag ends (the press/release pair spans the drag).
        thumb.begin_drag()

        # Decide which indices travel: all selected if origin is selected, else just origin
        if origin_idx in self._selected:
            indices = sorted(self._selected)
        else:
            indices = [origin_idx]
            # Also select it so user sees what's being moved
            self._selected = {origin_idx}
            self._last_anchor = origin_idx
            self._refresh_selection_visuals()
            self.selection_changed.emit(set(self._selected))

        mime = QMimeData()
        mime.setData(PDF_PAGES_MIME, json.dumps(indices).encode('utf-8'))
        drag = QDrag(thumb)
        drag.setMimeData(mime)
        # Drag pixmap: thumbnail of the origin, slightly scaled
        pix = thumb.grab().scaled(
            110, 130,
            Qt.AspectRatioMode.KeepAspectRatio,
            Qt.TransformationMode.SmoothTransformation,
        )
        drag.setPixmap(pix)
        drag.setHotSpot(QPoint(pix.width() // 2, pix.height() // 2))
        drag.exec(Qt.DropAction.MoveAction)

    def _on_drop(self, target_index: int, moved_indices: list):
        total = len(self._thumbnails)
        if not moved_indices or total == 0:
            return
        moved_set = set(moved_indices)
        # Clamp target
        target_index = max(0, min(target_index, total))
        # Count how many moved items are before the target — those shift the target left
        before = sum(1 for i in moved_indices if i < target_index)
        insert_at = target_index - before
        remaining = [i for i in range(total) if i not in moved_set]
        new_order = remaining[:insert_at] + list(moved_indices) + remaining[insert_at:]
        if new_order == list(range(total)):
            return
        self.reorder_requested.emit(new_order)


# ============================================================================
# PDF Page Viewer — renders a page as high-res image
# ============================================================================
class PdfPageViewer(QLabel):
    annotation_added = pyqtSignal(dict)
    fill_value_changed = pyqtSignal(str, object)  # field_id, value

    def __init__(self, parent=None):
        super().__init__(parent)
        self.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.setMouseTracking(True)
        self._page = None
        self._zoom = 1.5
        self._annotation_mode = None
        self._annotation_color = QColor(255, 255, 0, 100)
        self._drawing = False
        self._draw_start = QPoint()
        self._draw_end = QPoint()
        self._page_pixmap = None

        # Freehand draw state
        self._freehand_points: list[QPoint] = []

        # Style state (set externally)
        self._text_style = {'font': 'Arial', 'size': 14, 'color': (0, 0, 0), 'bold': False}
        self._draw_style = {'color': (0, 0, 0), 'thickness': 2}

        # Inline text editor (created lazily)
        self._text_editor: QLineEdit | None = None
        self._text_editor_pos: QPoint | None = None

        # Form fields for this page
        self._fill_fields: list[dict] = []
        self._fill_values: dict[str, object] = {}
        self._fill_widgets: list[QWidget] = []
        self._fill_visible = False

    # ----- Style setters -----
    def set_text_style(self, style: dict):
        self._text_style = dict(style)

    def set_draw_style(self, style: dict):
        self._draw_style = dict(style)

    def set_fill_fields(self, fields: list[dict], values: dict, visible: bool):
        self._fill_fields = fields
        self._fill_values = values
        self._fill_visible = visible
        self._rebuild_fill_widgets()

    def set_annotation_mode(self, mode, color=None):
        self._annotation_mode = mode
        if color:
            self._annotation_color = color
        self.setCursor(QCursor(
            Qt.CursorShape.CrossCursor if mode else Qt.CursorShape.ArrowCursor
        ))
        self._discard_text_editor()

    def render_page(self, page: fitz.Page, zoom: float):
        self._page = page
        self._zoom = zoom
        mat = fitz.Matrix(zoom, zoom)
        pix = page.get_pixmap(matrix=mat, alpha=False)
        img = QImage(pix.samples, pix.width, pix.height, pix.stride, QImage.Format.Format_RGB888)
        self._page_pixmap = QPixmap.fromImage(img)
        self.setPixmap(self._page_pixmap)
        self.setFixedSize(self._page_pixmap.size())
        self._rebuild_fill_widgets()

    # ----- Mouse / drawing -----
    def mousePressEvent(self, ev: QMouseEvent):
        if self._annotation_mode and ev.button() == Qt.MouseButton.LeftButton:
            if self._annotation_mode == 'text':
                self._open_text_editor(ev.pos())
            elif self._annotation_mode == 'draw':
                self._drawing = True
                self._freehand_points = [QPoint(ev.pos())]
            else:
                self._drawing = True
                self._draw_start = ev.pos()
                self._draw_end = ev.pos()
        super().mousePressEvent(ev)

    def mouseMoveEvent(self, ev: QMouseEvent):
        if self._drawing:
            if self._annotation_mode == 'draw':
                self._freehand_points.append(QPoint(ev.pos()))
                self._draw_preview()
            else:
                self._draw_end = ev.pos()
                self._draw_preview()
        super().mouseMoveEvent(ev)

    def mouseReleaseEvent(self, ev: QMouseEvent):
        if self._drawing and ev.button() == Qt.MouseButton.LeftButton:
            self._drawing = False
            if self._annotation_mode == 'draw':
                self._finalize_draw()
            else:
                self._draw_end = ev.pos()
                self._finalize()
        super().mouseReleaseEvent(ev)

    def _draw_preview(self):
        if not self._page_pixmap:
            return
        temp = self._page_pixmap.copy()
        p = QPainter(temp)
        if self._annotation_mode == 'draw':
            color = QColor(*[int(c * 255) for c in self._draw_style['color']])
            pen = QPen(color, max(1, int(self._draw_style['thickness'] * self._zoom)))
            pen.setCapStyle(Qt.PenCapStyle.RoundCap)
            pen.setJoinStyle(Qt.PenJoinStyle.RoundJoin)
            p.setPen(pen)
            p.setRenderHint(QPainter.RenderHint.Antialiasing, True)
            if len(self._freehand_points) > 1:
                path = QPainterPath(QPointF(self._freehand_points[0]))
                for pt in self._freehand_points[1:]:
                    path.lineTo(QPointF(pt))
                p.drawPath(path)
        else:
            pen = QPen(self._annotation_color.darker(150), 2)
            p.setPen(pen)
            rect = QRect(self._draw_start, self._draw_end).normalized()
            if self._annotation_mode == 'highlight':
                p.fillRect(rect, self._annotation_color)
            elif self._annotation_mode == 'rect':
                p.drawRect(rect)
            elif self._annotation_mode == 'circle':
                p.drawEllipse(rect)
        p.end()
        self.setPixmap(temp)

    def _finalize(self):
        if not self._page:
            return
        rect = QRect(self._draw_start, self._draw_end).normalized()
        if rect.width() < 5 or rect.height() < 5:
            return
        z = self._zoom
        pdf_rect = fitz.Rect(rect.x() / z, rect.y() / z,
                             (rect.x() + rect.width()) / z,
                             (rect.y() + rect.height()) / z)
        self.annotation_added.emit({
            'type': self._annotation_mode,
            'rect': pdf_rect,
            'color': (self._annotation_color.redF(),
                      self._annotation_color.greenF(),
                      self._annotation_color.blueF()),
            'opacity': self._annotation_color.alphaF(),
        })

    def _finalize_draw(self):
        if not self._page or len(self._freehand_points) < 2:
            self._freehand_points = []
            return
        z = self._zoom
        pdf_points = [(pt.x() / z, pt.y() / z) for pt in self._freehand_points]
        self._freehand_points = []
        self.annotation_added.emit({
            'type': 'draw',
            'points': pdf_points,
            'color': self._draw_style['color'],
            'thickness': self._draw_style['thickness'],
        })

    # ----- Inline text editor -----
    def _open_text_editor(self, pos: QPoint):
        self._discard_text_editor()
        self._text_editor_pos = QPoint(pos)
        ed = QLineEdit(self)
        ed.setStyleSheet(f"""
            QLineEdit {{
                background: white; color: #111;
                border: 2px solid {ACCENT}; border-radius: 3px;
                padding: 2px 6px;
            }}
        """)
        size_px = int(self._text_style['size'] * self._zoom)
        fam = self._text_style['font']
        font = QFont(fam if fam != 'David' else 'David', max(8, size_px // 2))
        font.setPixelSize(max(10, size_px))
        font.setBold(self._text_style.get('bold', False))
        ed.setFont(font)
        ed.setPlaceholderText('הקלד טקסט — Enter לאישור, Esc לביטול')
        ed.setLayoutDirection(Qt.LayoutDirection.RightToLeft)
        ed.setMinimumWidth(240)
        ed.move(pos.x(), pos.y() - int(size_px * 0.15))
        ed.returnPressed.connect(self._commit_text_editor)
        ed.installEventFilter(self)
        ed.show()
        ed.setFocus()
        self._text_editor = ed

    def eventFilter(self, obj, event):
        if obj is self._text_editor and event.type() == QEvent.Type.KeyPress:
            if event.key() == Qt.Key.Key_Escape:
                self._discard_text_editor()
                return True
        return super().eventFilter(obj, event)

    def _commit_text_editor(self):
        if not self._text_editor or not self._text_editor_pos:
            self._discard_text_editor()
            return
        text = self._text_editor.text().strip()
        pos = self._text_editor_pos
        self._discard_text_editor()
        if not text:
            return
        z = self._zoom
        self.annotation_added.emit({
            'type': 'text',
            'point': fitz.Point(pos.x() / z, pos.y() / z),
            'text': text,
            'color': self._text_style['color'],
            'fontsize': self._text_style['size'],
            'font': self._text_style['font'],
            'bold': self._text_style.get('bold', False),
        })

    def _discard_text_editor(self):
        if self._text_editor:
            self._text_editor.deleteLater()
            self._text_editor = None
        self._text_editor_pos = None

    # ----- Form fields -----
    def _rebuild_fill_widgets(self):
        for w in self._fill_widgets:
            w.deleteLater()
        self._fill_widgets.clear()
        if not self._fill_visible or not self._page:
            return
        z = self._zoom
        page_h_pt = self._page.rect.height
        for f in self._fill_fields:
            x = int(f['x'] * z)
            y = int(f['y'] * z)
            w = int(f['w'] * z)
            h = int(f['h'] * z)
            if f['type'] == 'checkbox':
                btn = QPushButton(self)
                btn.setCheckable(True)
                btn.setChecked(bool(self._fill_values.get(f['id'], False)))
                btn.setGeometry(x, y, w, h)
                btn.setText('✓' if btn.isChecked() else '')
                btn.setStyleSheet(f"""
                    QPushButton {{
                        background: rgba(230,0,0,0.06);
                        border: 1.5px solid rgba(230,0,0,0.6);
                        border-radius: 2px;
                        color: #e60000; font-weight: bold;
                    }}
                    QPushButton:hover {{ background: rgba(230,0,0,0.14); }}
                    QPushButton:checked {{
                        background: #e60000; color: white;
                    }}
                """)
                fid = f['id']
                btn.toggled.connect(lambda checked, _id=fid, _b=btn:
                                    (_b.setText('✓' if checked else ''),
                                     self.fill_value_changed.emit(_id, checked)))
                btn.show()
                self._fill_widgets.append(btn)
            else:
                le = QLineEdit(self)
                le.setGeometry(x, y, w, h)
                le.setText(str(self._fill_values.get(f['id'], '')))
                le.setStyleSheet(f"""
                    QLineEdit {{
                        background: rgba(20,115,230,0.04);
                        border: 1.5px solid rgba(20,115,230,0.55);
                        border-radius: 3px;
                        color: #111827;
                        padding: 0 4px;
                    }}
                    QLineEdit:hover {{
                        background: rgba(20,115,230,0.10);
                        border-color: rgba(20,115,230,0.9);
                    }}
                    QLineEdit:focus {{
                        background: rgba(20,115,230,0.06);
                        border-color: #1473e6;
                    }}
                """)
                font_px = max(10, int(h * 0.65))
                fnt = QFont('Arial', max(8, font_px // 2))
                fnt.setPixelSize(font_px)
                le.setFont(fnt)
                le.setLayoutDirection(Qt.LayoutDirection.RightToLeft)
                fid = f['id']
                le.textChanged.connect(lambda v, _id=fid:
                                       self.fill_value_changed.emit(_id, v))
                le.show()
                self._fill_widgets.append(le)


# ============================================================================
# Form field detection — underscores + vector rectangles
# ============================================================================
UNDERSCORE_RE = re.compile(r'_{3,}')
DOT_LINE_RE = re.compile(r'\.{5,}')
CHECKBOX_CHARS = set('\u2610\u2750\u25A1\u25A2\u25FB\u25FC\u2B1C\u2B1B\u274F\u274E')


def detect_form_fields(doc: fitz.Document) -> list[dict]:
    """Return a flat list of detected form fields across the document.

    Each field: {id, page, type: 'text'|'checkbox', x, y, w, h, source}
    Coordinates are in PDF units with top-left origin (same as page.rect).
    """
    fields: list[dict] = []
    counter = 0

    for p_idx, page in enumerate(doc):
        page_h = page.rect.height

        # 1) Scan text for underscores/dot-lines and checkbox chars
        try:
            td = page.get_text("dict")
        except Exception:
            td = {"blocks": []}

        for block in td.get("blocks", []):
            if block.get("type", 0) != 0:
                continue
            for line in block.get("lines", []):
                for span in line.get("spans", []):
                    text = span.get("text", "")
                    if not text:
                        continue
                    bbox = span.get("bbox")
                    if not bbox:
                        continue
                    x0, y0, x1, y1 = bbox
                    char_w = (x1 - x0) / max(1, len(text))
                    font_h = y1 - y0

                    for rx in (UNDERSCORE_RE, DOT_LINE_RE):
                        for m in rx.finditer(text):
                            fx = x0 + m.start() * char_w
                            fw = (m.end() - m.start()) * char_w
                            fh = max(font_h * 1.3, 16)
                            fields.append({
                                'id': f'f{counter}',
                                'page': p_idx,
                                'type': 'text',
                                'x': fx, 'y': y0 - font_h * 0.1,
                                'w': fw, 'h': fh,
                                'source': 'underscore',
                            })
                            counter += 1

                    for i, ch in enumerate(text):
                        if ch in CHECKBOX_CHARS:
                            cx = x0 + i * char_w
                            fields.append({
                                'id': f'f{counter}',
                                'page': p_idx,
                                'type': 'checkbox',
                                'x': cx, 'y': y0,
                                'w': font_h, 'h': font_h,
                                'source': 'char',
                            })
                            counter += 1

        # 2) Vector rectangles via get_drawings()
        try:
            drawings = page.get_drawings()
        except Exception:
            drawings = []

        for d in drawings:
            if d.get('type') not in ('s', 'fs'):  # stroke or fill-stroke
                continue
            rect = d.get('rect')
            if not rect:
                continue
            x0, y0, x1, y1 = rect
            w = x1 - x0
            h = y1 - y0
            if w < 30 or h < 8:
                continue
            if w > page.rect.width * 0.95 and h > page.rect.height * 0.6:
                continue
            # Confirm items really form a rectangle (not a complex path)
            items = d.get('items', [])
            is_rect = any(it[0] == 're' for it in items) or \
                      all(it[0] in ('l', 'm', 'h', 're') for it in items)
            if not is_rect:
                continue
            is_checkbox = abs(w - h) < min(w, h) * 0.3 and max(w, h) < 24
            fields.append({
                'id': f'f{counter}',
                'page': p_idx,
                'type': 'checkbox' if is_checkbox else 'text',
                'x': x0, 'y': y0,
                'w': w, 'h': h,
                'source': 'rect',
            })
            counter += 1

        # 3) Long horizontal lines drawn as strokes → underlines
        for d in drawings:
            if d.get('type') not in ('s', 'fs'):
                continue
            for it in d.get('items', []):
                if it[0] != 'l':
                    continue
                p1, p2 = it[1], it[2]
                dx = abs(p2.x - p1.x)
                dy = abs(p2.y - p1.y)
                if dx > 40 and dy < 2:
                    yv = min(p1.y, p2.y)
                    fields.append({
                        'id': f'f{counter}',
                        'page': p_idx,
                        'type': 'text',
                        'x': min(p1.x, p2.x),
                        'y': yv - 14,
                        'w': dx, 'h': 16,
                        'source': 'line',
                    })
                    counter += 1

    # Dedupe overlapping fields on same page, prefer rect > line > underscore
    priority = {'rect': 3, 'line': 2, 'underscore': 1, 'char': 2}

    def overlap(a, b):
        if a['page'] != b['page']:
            return False
        return not (a['x'] + a['w'] < b['x'] or b['x'] + b['w'] < a['x']
                    or a['y'] + a['h'] < b['y'] or b['y'] + b['h'] < a['y'])

    kept: list[dict] = []
    for f in fields:
        dup_idx = -1
        for i, k in enumerate(kept):
            if overlap(k, f):
                dup_idx = i
                break
        if dup_idx < 0:
            kept.append(f)
            continue
        if priority.get(f['source'], 0) > priority.get(kept[dup_idx]['source'], 0):
            kept[dup_idx] = f
    return kept


# ============================================================================
# Main Scroll Viewer
# ============================================================================
class PdfScrollViewer(QScrollArea):
    current_page_changed = pyqtSignal(int)
    annotation_added = pyqtSignal(int, dict)
    fill_value_changed = pyqtSignal(str, object)

    def __init__(self, parent=None):
        super().__init__(parent)
        self.setWidgetResizable(True)
        self.setAlignment(Qt.AlignmentFlag.AlignHCenter | Qt.AlignmentFlag.AlignTop)
        self.setStyleSheet(f"""
            QScrollArea {{
                background-color: {CANVAS_BG};
                border: none;
            }}
        """)

        self._container = QWidget()
        self._layout = QVBoxLayout(self._container)
        self._layout.setSpacing(20)
        self._layout.setContentsMargins(30, 20, 30, 30)
        self._layout.setAlignment(Qt.AlignmentFlag.AlignHCenter)
        self.setWidget(self._container)

        self._pages: list[PdfPageViewer] = []
        self._doc = None
        self._zoom = 1.5
        self._ann_mode = None
        self._ann_color = QColor(255, 255, 0, 100)
        self._suppress_scroll_emit = False
        self._text_style = {'font': 'Arial', 'size': 14, 'color': (0, 0, 0), 'bold': False}
        self._draw_style = {'color': (0, 0, 0), 'thickness': 2}
        self._fill_active = False
        self._fill_fields: list[dict] = []
        self._fill_values: dict[str, object] = {}
        self.verticalScrollBar().valueChanged.connect(self._on_scroll)

    def load_document(self, doc, zoom=1.5):
        self._doc = doc
        self._zoom = zoom
        self._clear()
        for i in range(len(doc)):
            v = PdfPageViewer()
            v.set_text_style(self._text_style)
            v.set_draw_style(self._draw_style)
            v.render_page(doc[i], zoom)
            v.set_annotation_mode(self._ann_mode, self._ann_color)
            v.annotation_added.connect(lambda d, idx=i: self.annotation_added.emit(idx, d))
            v.fill_value_changed.connect(self.fill_value_changed.emit)

            # Drop shadow for each page
            shadow = QGraphicsDropShadowEffect()
            shadow.setBlurRadius(20)
            shadow.setOffset(0, 4)
            shadow.setColor(QColor(0, 0, 0, 100))
            v.setGraphicsEffect(shadow)

            self._layout.addWidget(v, alignment=Qt.AlignmentFlag.AlignHCenter)
            self._pages.append(v)
        self._apply_fill_fields()

    def set_zoom(self, zoom):
        if not self._doc:
            return
        self._zoom = zoom
        for i, v in enumerate(self._pages):
            v.render_page(self._doc[i], zoom)
        self._apply_fill_fields()

    def refresh_page(self, idx):
        if self._doc and idx < len(self._pages):
            self._pages[idx].render_page(self._doc[idx], self._zoom)
            self._apply_fill_fields_one(idx)

    def refresh_all(self):
        if self._doc:
            self.load_document(self._doc, self._zoom)

    def scroll_to_page(self, idx):
        if idx < len(self._pages):
            self._suppress_scroll_emit = True
            try:
                self.ensureWidgetVisible(self._pages[idx], 0, 50)
            finally:
                self._suppress_scroll_emit = False

    def set_annotation_mode(self, mode, color=None):
        self._ann_mode = mode
        if color:
            self._ann_color = color
        for v in self._pages:
            v.set_annotation_mode(mode, color)

    def set_text_style(self, style):
        self._text_style = dict(style)
        for v in self._pages:
            v.set_text_style(style)

    def set_draw_style(self, style):
        self._draw_style = dict(style)
        for v in self._pages:
            v.set_draw_style(style)

    def set_fill_state(self, active: bool, fields: list[dict], values: dict):
        self._fill_active = active
        self._fill_fields = fields
        self._fill_values = values
        self._apply_fill_fields()

    def update_fill_value(self, fid: str, val):
        self._fill_values[fid] = val

    def get_fill_values(self) -> dict:
        return dict(self._fill_values)

    def _apply_fill_fields(self):
        for i, v in enumerate(self._pages):
            self._apply_fill_fields_one(i)

    def _apply_fill_fields_one(self, idx):
        if idx >= len(self._pages):
            return
        v = self._pages[idx]
        page_fields = [f for f in self._fill_fields if f['page'] == idx]
        v.set_fill_fields(page_fields, self._fill_values, self._fill_active)

    def _clear(self):
        for w in self._pages:
            self._layout.removeWidget(w)
            w.deleteLater()
        self._pages.clear()

    def _on_scroll(self):
        if self._suppress_scroll_emit or not self._pages:
            return
        center = self.verticalScrollBar().value() + self.viewport().height() // 2
        for i, w in enumerate(self._pages):
            top = w.y() - self._container.y() + self._layout.contentsMargins().top()
            if top <= center <= top + w.height():
                self.current_page_changed.emit(i)
                break

    def wheelEvent(self, ev: QWheelEvent):
        if ev.modifiers() == Qt.KeyboardModifier.ControlModifier:
            delta = 0.15 if ev.angleDelta().y() > 0 else -0.15
            self._zoom = max(0.3, min(5.0, self._zoom + delta))
            self.set_zoom(self._zoom)
            ev.accept()
        else:
            super().wheelEvent(ev)

    @property
    def zoom(self):
        return self._zoom


# ============================================================================
# FlowLayout — wraps items into multiple rows like a photo gallery
# ============================================================================
class FlowLayout(QLayout):
    def __init__(self, parent=None, margin=14, hspacing=14, vspacing=14):
        super().__init__(parent)
        if parent is not None:
            self.setContentsMargins(margin, margin, margin, margin)
        self._h = hspacing
        self._v = vspacing
        self._items: list[QWidgetItem] = []

    def addItem(self, item):
        self._items.append(item)

    def count(self):
        return len(self._items)

    def itemAt(self, index):
        if 0 <= index < len(self._items):
            return self._items[index]
        return None

    def takeAt(self, index):
        if 0 <= index < len(self._items):
            return self._items.pop(index)
        return None

    def expandingDirections(self):
        return Qt.Orientation(0)

    def hasHeightForWidth(self):
        return True

    def heightForWidth(self, width):
        return self._do_layout(QRect(0, 0, width, 0), test_only=True)

    def setGeometry(self, rect):
        super().setGeometry(rect)
        self._do_layout(rect, test_only=False)

    def sizeHint(self):
        return self.minimumSize()

    def minimumSize(self):
        size = QSize()
        for item in self._items:
            size = size.expandedTo(item.minimumSize())
        m = self.contentsMargins()
        size += QSize(m.left() + m.right(), m.top() + m.bottom())
        return size

    def _do_layout(self, rect, test_only):
        m = self.contentsMargins()
        effective = rect.adjusted(m.left(), m.top(), -m.right(), -m.bottom())
        x = effective.x()
        y = effective.y()
        line_height = 0
        for item in self._items:
            sz = item.sizeHint()
            next_x = x + sz.width() + self._h
            if next_x - self._h > effective.right() and line_height > 0:
                x = effective.x()
                y = y + line_height + self._v
                next_x = x + sz.width() + self._h
                line_height = 0
            if not test_only:
                item.setGeometry(QRect(QPoint(x, y), sz))
            x = next_x
            line_height = max(line_height, sz.height())
        return y + line_height - rect.y() + m.bottom()


# ============================================================================
# Organize Pages — Adobe-style grid view in a separate window
# ============================================================================
class _OrganizeCanvas(QWidget):
    """Inner widget of the OrganizePagesDialog scroll area.
    Owns the FlowLayout, accepts drops for reorder + external PDF insertion."""

    drop_at_index = pyqtSignal(int, list)
    drop_files_at_index = pyqtSignal(int, list)

    def __init__(self, parent=None):
        super().__init__(parent)
        self.setAcceptDrops(True)
        self._drop_index: int | None = None
        self._scroll_area: QScrollArea | None = None
        self._autoscroll_dir = 0
        self._autoscroll_timer = QTimer(self)
        self._autoscroll_timer.setInterval(16)
        self._autoscroll_timer.timeout.connect(self._autoscroll_tick)

    def set_scroll_area(self, scroll: QScrollArea):
        self._scroll_area = scroll

    @staticmethod
    def _extract_pdf_paths(mime) -> list[str]:
        if not mime.hasUrls():
            return []
        out = []
        for u in mime.urls():
            p = u.toLocalFile()
            if p and p.lower().endswith('.pdf') and os.path.isfile(p):
                out.append(p)
        return out

    def dragEnterEvent(self, ev):
        mime = ev.mimeData()
        if mime.hasFormat(PDF_PAGES_MIME) or self._extract_pdf_paths(mime):
            ev.acceptProposedAction()
        else:
            ev.ignore()

    def dragMoveEvent(self, ev):
        mime = ev.mimeData()
        if not (mime.hasFormat(PDF_PAGES_MIME) or self._extract_pdf_paths(mime)):
            ev.ignore()
            return
        ev.acceptProposedAction()
        self._drop_index = self._hit_test(ev.position().toPoint())
        self._maybe_autoscroll(ev)
        self.update()

    def dragLeaveEvent(self, ev):
        self._drop_index = None
        self._stop_autoscroll()
        self.update()

    def dropEvent(self, ev):
        mime = ev.mimeData()
        target = self._drop_index if self._drop_index is not None else self._hit_test(ev.position().toPoint())
        self._drop_index = None
        self._stop_autoscroll()
        self.update()
        if mime.hasFormat(PDF_PAGES_MIME):
            try:
                indices = json.loads(bytes(mime.data(PDF_PAGES_MIME)).decode())
            except Exception:
                ev.ignore(); return
            self.drop_at_index.emit(target, list(indices))
            ev.acceptProposedAction()
            return
        paths = self._extract_pdf_paths(mime)
        if paths:
            self.drop_files_at_index.emit(target, paths)
            ev.acceptProposedAction()
            return
        ev.ignore()

    def _hit_test(self, pos: QPoint) -> int:
        layout = self.layout()
        if layout is None or layout.count() == 0:
            return 0
        # Find the nearest thumbnail; decide insertion before/after by horizontal side
        nearest_i = 0
        nearest_dist = float('inf')
        for i in range(layout.count()):
            w = layout.itemAt(i).widget()
            if not isinstance(w, PageThumbnailWidget):
                continue
            cx = w.x() + w.width() // 2
            cy = w.y() + w.height() // 2
            d = abs(pos.x() - cx) + abs(pos.y() - cy)
            if d < nearest_dist:
                nearest_dist = d
                nearest_i = i
        nw = layout.itemAt(nearest_i).widget()
        before = pos.x() < nw.x() + nw.width() // 2
        # In RTL layout, "before" by index means visually to the right.
        return nearest_i if before else nearest_i + 1

    def _maybe_autoscroll(self, ev):
        if self._scroll_area is None:
            return
        vbar = self._scroll_area.verticalScrollBar()
        vp_h = self._scroll_area.viewport().height()
        y_vp = int(ev.position().y()) - vbar.value()
        threshold = 50
        direction = -1 if y_vp < threshold else (1 if y_vp > vp_h - threshold else 0)
        if direction != self._autoscroll_dir:
            self._autoscroll_dir = direction
            if direction == 0:
                self._autoscroll_timer.stop()
            else:
                self._autoscroll_timer.start()

    def _autoscroll_tick(self):
        if self._scroll_area and self._autoscroll_dir != 0:
            vbar = self._scroll_area.verticalScrollBar()
            vbar.setValue(vbar.value() + self._autoscroll_dir * 18)

    def _stop_autoscroll(self):
        self._autoscroll_dir = 0
        self._autoscroll_timer.stop()

    def paintEvent(self, ev):
        super().paintEvent(ev)
        if self._drop_index is None:
            return
        layout = self.layout()
        if layout is None or layout.count() == 0:
            return
        # Draw a vertical insertion bar between thumbnails near drop_index
        idx = self._drop_index
        if idx >= layout.count():
            w = layout.itemAt(layout.count() - 1).widget()
            x = w.x() + w.width() + 4
            y_top = w.y()
            y_bot = w.y() + w.height()
        else:
            w = layout.itemAt(idx).widget()
            x = w.x() - 4
            y_top = w.y()
            y_bot = w.y() + w.height()
        p = QPainter(self)
        p.setRenderHint(QPainter.RenderHint.Antialiasing, True)
        pen = QPen(QColor(BLUE_ACCENT), 4)
        pen.setCapStyle(Qt.PenCapStyle.RoundCap)
        p.setPen(pen)
        p.drawLine(x, y_top + 4, x, y_bot - 4)
        p.setBrush(QColor(BLUE_ACCENT))
        p.setPen(Qt.PenStyle.NoPen)
        p.drawEllipse(QPoint(x, y_top), 5, 5)
        p.drawEllipse(QPoint(x, y_bot), 5, 5)
        p.end()


class OrganizePagesDialog(QDialog):
    """Adobe-style grid view of all pages, with reorder/select/rotate/delete/insert."""

    THUMB_SIZES = [(160, 210), (200, 260), (260, 330)]  # small / medium / large

    def __init__(self, main_window: 'PdfEditorWindow'):
        super().__init__(main_window)
        self.main = main_window
        self.setWindowTitle('ארגון דפים')
        self.setModal(False)
        self.resize(1200, 820)
        self.setLayoutDirection(Qt.LayoutDirection.RightToLeft)
        self.setStyleSheet(f"""
            QDialog {{ background: {DARK_BG}; }}
            QLabel {{ color: {TEXT_PRIMARY}; }}
            QToolButton {{
                background: transparent;
                color: {TEXT_PRIMARY};
                border: 1px solid transparent;
                border-radius: 6px;
                padding: 6px 10px;
                font-size: 12px;
                font-weight: 500;
            }}
            QToolButton:hover {{
                background: {HOVER_BG};
                border-color: {BORDER};
                color: {ACCENT};
            }}
            QToolButton:disabled {{ color: {TEXT_MUTED}; }}
            QPushButton#close_btn {{
                background: {ACCENT};
                color: white;
                border: none;
                padding: 8px 22px;
                font-weight: 600;
                border-radius: 6px;
            }}
            QPushButton#close_btn:hover {{ background: {ACCENT_HOVER}; }}
        """)

        self._thumbs: list[PageThumbnailWidget] = []
        self._selected: set[int] = set()
        self._last_anchor = -1
        self._size_idx = 1  # medium by default
        self._drag_origin: tuple[int, QPoint] | None = None

        self._build_ui()
        self._reload()

    # ---------- UI ----------
    def _build_ui(self):
        root = QVBoxLayout(self)
        root.setContentsMargins(0, 0, 0, 0)
        root.setSpacing(0)

        # Header bar
        header = QWidget()
        header.setFixedHeight(56)
        header.setStyleSheet(f"""
            QWidget {{
                background: white;
                border-bottom: 1px solid {BORDER};
            }}
        """)
        h = QHBoxLayout(header)
        h.setContentsMargins(14, 8, 14, 8)
        h.setSpacing(6)

        title = QLabel('ארגון דפים')
        title.setStyleSheet(f'color: {TEXT_PRIMARY}; font-size: 15px; font-weight: 700;')
        h.addWidget(title)

        h.addSpacing(20)

        def _btn(icon, text, handler, tip=''):
            b = QToolButton()
            b.setIcon(qta.icon(icon, color=ICON_COLOR, color_active=ACCENT,
                               color_disabled=TEXT_MUTED))
            b.setIconSize(QSize(16, 16))
            b.setText(text)
            b.setToolButtonStyle(Qt.ToolButtonStyle.ToolButtonTextBesideIcon)
            b.setToolTip(tip or text)
            b.clicked.connect(handler)
            return b

        self._b_add_blank = _btn('fa5s.file', 'דף ריק', self._add_blank, 'הוסף דף ריק אחרי הנבחר')
        self._b_add_file = _btn('fa5s.file-import', 'הוסף מקובץ', self._add_from_file)
        self._b_rotate = _btn('fa5s.redo', 'סובב', self._rotate_selected)
        self._b_cut = _btn('fa5s.cut', 'גזור', self._cut)
        self._b_copy = _btn('fa5s.copy', 'העתק', self._copy)
        self._b_paste = _btn('fa5s.paste', 'הדבק', self._paste_at_current)
        self._b_extract = _btn('fa5s.file-export', 'חלץ לקובץ',
                               self._extract_selected_to_file,
                               'שמור דפים נבחרים כקובץ PDF חדש')
        self._b_delete = _btn('fa5s.trash-alt', 'מחק', self._delete_selected)

        for b in (self._b_add_blank, self._b_add_file):
            h.addWidget(b)
        h.addSpacing(10)
        for b in (self._b_rotate, self._b_cut, self._b_copy, self._b_paste,
                  self._b_extract, self._b_delete):
            h.addWidget(b)
        h.addStretch()

        # Zoom controls
        zoom_out = _btn('fa5s.search-minus', '', lambda: self._set_size(self._size_idx - 1))
        zoom_in = _btn('fa5s.search-plus', '', lambda: self._set_size(self._size_idx + 1))
        zoom_out.setText(''); zoom_in.setText('')
        zoom_out.setToolButtonStyle(Qt.ToolButtonStyle.ToolButtonIconOnly)
        zoom_in.setToolButtonStyle(Qt.ToolButtonStyle.ToolButtonIconOnly)
        h.addWidget(zoom_out)
        h.addWidget(zoom_in)

        h.addSpacing(10)
        self._sel_label = QLabel('')
        self._sel_label.setStyleSheet(f'color: {TEXT_SECONDARY}; font-size: 12px;')
        h.addWidget(self._sel_label)

        root.addWidget(header)

        # Scroll area + canvas
        self._scroll = QScrollArea()
        self._scroll.setWidgetResizable(True)
        self._scroll.setStyleSheet(f'QScrollArea {{ background: {CANVAS_BG}; border: none; }}')
        self._canvas = _OrganizeCanvas()
        self._canvas.setStyleSheet(f'background: {CANVAS_BG};')
        self._flow = FlowLayout(self._canvas, margin=18, hspacing=14, vspacing=20)
        self._canvas.setLayout(self._flow)
        self._canvas.set_scroll_area(self._scroll)
        self._canvas.drop_at_index.connect(self._on_drop_internal)
        self._canvas.drop_files_at_index.connect(self._on_drop_files)
        self._scroll.setWidget(self._canvas)
        root.addWidget(self._scroll, 1)

        # Footer with close button
        footer = QWidget()
        footer.setFixedHeight(54)
        footer.setStyleSheet(f'background: white; border-top: 1px solid {BORDER};')
        f = QHBoxLayout(footer)
        f.setContentsMargins(14, 8, 14, 8)
        f.addStretch()
        close_btn = QPushButton('סיום')
        close_btn.setObjectName('close_btn')
        close_btn.clicked.connect(self.accept)
        f.addWidget(close_btn)
        root.addWidget(footer)

    # ---------- Loading thumbnails ----------
    def _reload(self):
        # Clear old
        for t in self._thumbs:
            self._flow.removeWidget(t)
            t.deleteLater()
        self._thumbs.clear()

        doc = self.main._doc
        if doc is None:
            self._update_buttons()
            return
        size = self.THUMB_SIZES[self._size_idx]
        # Larger render for sharper thumbnails
        scale = max(0.4, size[0] / 200 * 0.6)
        for i in range(len(doc)):
            page = doc[i]
            pix = page.get_pixmap(matrix=fitz.Matrix(scale, scale))
            img = QImage(pix.samples, pix.width, pix.height, pix.stride,
                         QImage.Format.Format_RGB888)
            pixmap = QPixmap.fromImage(img)
            thumb = PageThumbnailWidget(i, pixmap, thumb_size=size)
            thumb.clicked.connect(self._on_thumb_clicked)
            thumb.rotate_requested.connect(self._on_thumb_rotate)
            thumb.delete_requested.connect(self._on_thumb_delete)
            thumb.context_menu_requested.connect(self._show_context_menu)
            thumb.installEventFilter(self)
            self._flow.addWidget(thumb)
            self._thumbs.append(thumb)
        # Restore selection that's still valid
        self._selected = {i for i in self._selected if 0 <= i < len(self._thumbs)}
        self._refresh_selection()

    def _set_size(self, new_idx: int):
        new_idx = max(0, min(len(self.THUMB_SIZES) - 1, new_idx))
        if new_idx == self._size_idx:
            return
        self._size_idx = new_idx
        self._reload()

    # ---------- Selection ----------
    def _on_thumb_clicked(self, page_index: int, modifiers: int):
        ctrl_val = int(Qt.KeyboardModifier.ControlModifier.value)
        shift_val = int(Qt.KeyboardModifier.ShiftModifier.value)
        ctrl = bool(modifiers & ctrl_val)
        shift = bool(modifiers & shift_val)
        if shift and self._last_anchor >= 0:
            lo = min(self._last_anchor, page_index)
            hi = max(self._last_anchor, page_index)
            if ctrl:
                self._selected |= set(range(lo, hi + 1))
            else:
                self._selected = set(range(lo, hi + 1))
        elif ctrl:
            if page_index in self._selected:
                self._selected.discard(page_index)
            else:
                self._selected.add(page_index)
            self._last_anchor = page_index
        else:
            self._selected = {page_index}
            self._last_anchor = page_index
        self._refresh_selection()

    def _refresh_selection(self):
        for t in self._thumbs:
            t.set_selected(t.page_index in self._selected)
        n = len(self._selected)
        if n > 0:
            self._sel_label.setText(f'{n} נבחרו')
        else:
            self._sel_label.setText(f'{len(self._thumbs)} דפים')
        self._update_buttons()

    def _update_buttons(self):
        has_doc = self.main._doc is not None
        has_sel = len(self._selected) > 0 and has_doc
        has_clip = bool(self.main._clipboard_pdf)
        for b in (self._b_add_blank, self._b_add_file):
            b.setEnabled(has_doc)
        for b in (self._b_rotate, self._b_cut, self._b_copy, self._b_delete,
                  self._b_extract):
            b.setEnabled(has_sel)
        self._b_paste.setEnabled(has_doc and has_clip)

    # ---------- Drag (intercept thumbnail mouse events) ----------
    def eventFilter(self, obj, ev):
        if isinstance(obj, PageThumbnailWidget):
            if ev.type() == QEvent.Type.MouseButtonPress and ev.button() == Qt.MouseButton.LeftButton:
                self._drag_origin = (obj.page_index, QPoint(ev.position().toPoint()))
            elif ev.type() == QEvent.Type.MouseMove and self._drag_origin is not None:
                if not (ev.buttons() & Qt.MouseButton.LeftButton):
                    self._drag_origin = None
                    return False
                origin_idx, origin_pt = self._drag_origin
                if (ev.position().toPoint() - origin_pt).manhattanLength() >= QApplication.startDragDistance():
                    self._start_drag(obj, origin_idx)
                    self._drag_origin = None
                    return True
            elif ev.type() == QEvent.Type.MouseButtonRelease:
                self._drag_origin = None
        return super().eventFilter(obj, ev)

    def _start_drag(self, thumb: PageThumbnailWidget, origin_idx: int):
        thumb.begin_drag()
        if origin_idx in self._selected:
            indices = sorted(self._selected)
        else:
            indices = [origin_idx]
            self._selected = {origin_idx}
            self._refresh_selection()
        mime = QMimeData()
        mime.setData(PDF_PAGES_MIME, json.dumps(indices).encode('utf-8'))
        drag = QDrag(thumb)
        drag.setMimeData(mime)
        pix = thumb.grab().scaled(120, 150, Qt.AspectRatioMode.KeepAspectRatio,
                                  Qt.TransformationMode.SmoothTransformation)
        drag.setPixmap(pix)
        drag.setHotSpot(QPoint(pix.width() // 2, pix.height() // 2))
        drag.exec(Qt.DropAction.MoveAction)

    def _on_drop_internal(self, target: int, moved: list):
        doc = self.main._doc
        if not doc or not moved:
            return
        total = len(doc)
        target = max(0, min(target, total))
        moved_set = set(moved)
        before = sum(1 for i in moved if i < target)
        insert_at = target - before
        remaining = [i for i in range(total) if i not in moved_set]
        new_order = remaining[:insert_at] + list(moved) + remaining[insert_at:]
        if new_order == list(range(total)):
            return
        try:
            self.main._push_undo()
            doc.select(new_order)
            # Remap selection
            self._selected = {new_order.index(i) for i in moved if i in new_order}
            self._last_anchor = -1
            self.main._reload()
            self._reload()
        except Exception as e:
            QMessageBox.critical(self, 'שגיאה', str(e))

    def _on_drop_files(self, target: int, paths: list):
        doc = self.main._doc
        if not doc or not paths:
            if doc is None and paths:
                # No doc yet — let main load the first file
                self.main._load(paths[0])
                self._reload()
            return
        try:
            self.main._push_undo()
            cur = max(0, min(target, len(doc)))
            for p in paths:
                other = fitz.open(p)
                doc.insert_pdf(other, start_at=cur)
                cur += len(other)
                other.close()
            self.main._reload()
            self._reload()
        except Exception as e:
            QMessageBox.critical(self, 'שגיאה', str(e))

    # ---------- Operations ----------
    def _selected_sorted(self) -> list:
        return sorted(self._selected)

    def _rotate_selected(self):
        if not self.main._doc or not self._selected:
            return
        try:
            self.main._push_undo()
            for i in self._selected_sorted():
                if 0 <= i < len(self.main._doc):
                    p = self.main._doc[i]
                    p.set_rotation((p.rotation + 90) % 360)
            self.main._reload()
            self._reload()
        except Exception as e:
            QMessageBox.critical(self, 'שגיאה', str(e))

    def _delete_selected(self):
        if not self.main._doc or not self._selected:
            return
        if len(self._selected) >= len(self.main._doc):
            QMessageBox.warning(self, 'מחיקה', 'לא ניתן למחוק את כל הדפים')
            return
        reply = QMessageBox.question(
            self, 'מחיקה', f'למחוק {len(self._selected)} דפים?',
            QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
        )
        if reply != QMessageBox.StandardButton.Yes:
            return
        try:
            self.main._push_undo()
            for i in sorted(self._selected, reverse=True):
                self.main._doc.delete_page(i)
            self._selected.clear()
            self.main._reload()
            self._reload()
        except Exception as e:
            QMessageBox.critical(self, 'שגיאה', str(e))

    def _cut(self):
        if not self._selected:
            return
        self._copy()
        self._delete_selected()

    def _copy(self):
        if not self.main._doc or not self._selected:
            return
        try:
            tmp = fitz.open()
            for i in self._selected_sorted():
                tmp.insert_pdf(self.main._doc, from_page=i, to_page=i)
            self.main._clipboard_pdf = tmp.tobytes()
            tmp.close()
            self._update_buttons()
        except Exception as e:
            QMessageBox.critical(self, 'שגיאה', str(e))

    def _paste_at_current(self):
        if not self.main._doc or not self.main._clipboard_pdf:
            return
        anchor = (max(self._selected) + 1) if self._selected else len(self.main._doc)
        try:
            clip = fitz.open(stream=self.main._clipboard_pdf, filetype='pdf')
            self.main._push_undo()
            self.main._doc.insert_pdf(clip, start_at=anchor)
            clip.close()
            self.main._reload()
            self._reload()
        except Exception as e:
            QMessageBox.critical(self, 'שגיאה', str(e))

    def _add_blank(self):
        if not self.main._doc:
            return
        anchor = (max(self._selected) + 1) if self._selected else len(self.main._doc)
        try:
            self.main._push_undo()
            # Use the size of the first page (or A4 default)
            if len(self.main._doc) > 0:
                ref = self.main._doc[0].rect
                w, h = ref.width, ref.height
            else:
                w, h = 595, 842
            self.main._doc.new_page(pno=anchor, width=w, height=h)
            self.main._reload()
            self._reload()
        except Exception as e:
            QMessageBox.critical(self, 'שגיאה', str(e))

    def _add_from_file(self):
        if not self.main._doc:
            return
        paths, _ = QFileDialog.getOpenFileNames(
            self, 'בחר קבצי PDF להוספה', '', 'PDF Files (*.pdf)'
        )
        if not paths:
            return
        anchor = (max(self._selected) + 1) if self._selected else len(self.main._doc)
        try:
            self.main._push_undo()
            cur = anchor
            for p in paths:
                other = fitz.open(p)
                self.main._doc.insert_pdf(other, start_at=cur)
                cur += len(other)
                other.close()
            self.main._reload()
            self._reload()
        except Exception as e:
            QMessageBox.critical(self, 'שגיאה', str(e))

    # Per-thumb actions
    def _on_thumb_rotate(self, idx: int, deg: int):
        if not self.main._doc or idx >= len(self.main._doc):
            return
        try:
            self.main._push_undo()
            p = self.main._doc[idx]
            p.set_rotation((p.rotation + deg) % 360)
            self.main._reload()
            self._reload()
        except Exception as e:
            QMessageBox.critical(self, 'שגיאה', str(e))

    def _on_thumb_delete(self, idx: int):
        if not self.main._doc:
            return
        if len(self.main._doc) <= 1:
            QMessageBox.warning(self, 'מחיקה', 'לא ניתן למחוק את הדף האחרון')
            return
        try:
            self.main._push_undo()
            self.main._doc.delete_page(idx)
            self._selected.discard(idx)
            # Shift remaining selection indices down by one if they were after idx
            self._selected = {i if i < idx else i - 1 for i in self._selected if i != idx}
            self.main._reload()
            self._reload()
        except Exception as e:
            QMessageBox.critical(self, 'שגיאה', str(e))

    def _show_context_menu(self, page_index: int, global_pos: QPoint):
        if not self.main._doc:
            return
        if page_index not in self._selected:
            self._selected = {page_index}
            self._last_anchor = page_index
            self._refresh_selection()
        n = len(self._selected)
        has_clip = bool(self.main._clipboard_pdf)
        label_n = f'{n} דפים' if n > 1 else f'דף {page_index + 1}'

        menu = QMenu(self)
        menu.setStyleSheet(f"""
            QMenu {{ background: white; color: {TEXT_PRIMARY};
                     border: 1px solid {BORDER}; border-radius: 8px; padding: 4px; }}
            QMenu::item {{ padding: 7px 22px; border-radius: 4px; font-size: 12px; }}
            QMenu::item:selected {{ background: #eff6ff; color: {BLUE_ACCENT}; }}
            QMenu::separator {{ height: 1px; background: {BORDER}; margin: 4px 6px; }}
        """)
        a_cut = menu.addAction(qta.icon('fa5s.cut', color=TEXT_PRIMARY), f'גזור ({label_n})')
        a_copy = menu.addAction(qta.icon('fa5s.copy', color=TEXT_PRIMARY), f'העתק ({label_n})')
        menu.addSeparator()
        a_paste_b = menu.addAction(qta.icon('fa5s.paste', color=TEXT_PRIMARY),
                                   'הדבק לפני דף זה') if has_clip else None
        a_paste_a = menu.addAction(qta.icon('fa5s.paste', color=TEXT_PRIMARY),
                                   'הדבק אחרי דף זה') if has_clip else None
        menu.addSeparator()
        a_extract = menu.addAction(qta.icon('fa5s.file-export', color=BLUE_ACCENT),
                                   f'שמור כקובץ חדש ({label_n})')
        menu.addSeparator()
        a_rot = menu.addAction(qta.icon('fa5s.redo', color=TEXT_PRIMARY), 'סובב')
        a_del = menu.addAction(qta.icon('fa5s.trash-alt', color=DANGER), f'מחק ({label_n})')

        chosen = menu.exec(global_pos)
        if chosen is None:
            return
        if chosen is a_cut:
            self._cut()
        elif chosen is a_copy:
            self._copy()
        elif chosen is a_paste_b and has_clip:
            self._paste_at(page_index)
        elif chosen is a_paste_a and has_clip:
            self._paste_at(page_index + 1)
        elif chosen is a_extract:
            self._extract_selected_to_file()
        elif chosen is a_rot:
            self._rotate_selected()
        elif chosen is a_del:
            self._delete_selected()

    def _paste_at(self, insert_at: int):
        if not self.main._doc or not self.main._clipboard_pdf:
            return
        try:
            clip = fitz.open(stream=self.main._clipboard_pdf, filetype='pdf')
            self.main._push_undo()
            self.main._doc.insert_pdf(clip, start_at=insert_at)
            clip.close()
            self.main._reload()
            self._reload()
        except Exception as e:
            QMessageBox.critical(self, 'שגיאה', str(e))

    def _extract_selected_to_file(self):
        if not self.main._doc or not self._selected:
            return
        self.main._extract_pages_to_file(self._selected_sorted())


# ============================================================================
# Main Window
# ============================================================================
class PdfEditorWindow(QMainWindow):
    def __init__(self):
        super().__init__()
        self.setWindowTitle('PDF Editor Pro')
        self.setMinimumSize(1000, 700)
        self.resize(1400, 900)
        self._doc = None
        self._file_path = None
        self._ann_mode = None
        self._fill_active = False
        self._text_style = {'font': 'Arial', 'size': 14, 'color': (0, 0, 0), 'bold': False}
        self._draw_style = {'color': (0, 0, 0), 'thickness': 2}
        self._undo_stack: list[bytes] = []
        self._redo_stack: list[bytes] = []
        self._history_limit = 30
        self._clipboard_pdf: bytes | None = None  # sub-PDF with cut/copied pages
        self._setup_ui()
        self._setup_shortcuts()
        self.setAcceptDrops(True)
        # Global key filter: catches navigation keys before child widgets
        # (spin boxes / scroll areas) can swallow them.
        QApplication.instance().installEventFilter(self)
        self.setStyleSheet(f"""
            QMainWindow, QWidget {{
                background-color: {DARK_BG};
                color: {TEXT_PRIMARY};
                font-family: 'Segoe UI', 'Noto Sans Hebrew', 'David', sans-serif;
            }}
            QToolBar {{
                background-color: {TOOLBAR_BG};
                border: none;
                border-bottom: 1px solid {BORDER};
                spacing: 0px; padding: 4px 6px;
                min-height: 66px;
            }}
            QToolBar::separator {{
                background: {BORDER};
                width: 1px; margin: 8px 4px;
            }}
            QToolButton {{
                color: {TEXT_SECONDARY};
                background: transparent;
                border: 1px solid transparent;
                border-radius: 6px;
                padding: 5px 8px;
                min-width: 58px;
                font-size: 11px;
                font-weight: 500;
            }}
            QToolButton:hover {{
                background: {HOVER_BG};
                color: {TEXT_PRIMARY};
                border-color: {BORDER};
            }}
            QToolButton:pressed {{ background: {HOVER_BG_STRONG}; }}
            QToolButton:checked {{
                background: {ACCENT_SOFT};
                color: {ACCENT};
                border: 1px solid {ACCENT}33;
            }}
            QToolButton:disabled {{ color: {TEXT_MUTED}; }}
            QStatusBar {{
                background: {TITLEBAR_BG};
                color: {TEXT_SECONDARY};
                border-top: 1px solid {BORDER};
                font-size: 12px;
                padding: 0 10px;
            }}
            QStatusBar::item {{ border: none; }}
            QSpinBox, QComboBox, QLineEdit {{
                background: #ffffff;
                color: {TEXT_PRIMARY};
                border: 1px solid {BORDER_STRONG};
                border-radius: 5px;
                padding: 4px 8px;
                font-size: 12px;
                selection-background-color: {ACCENT};
                selection-color: white;
            }}
            QSpinBox:hover, QComboBox:hover, QLineEdit:hover {{
                border-color: {TEXT_MUTED};
            }}
            QSpinBox:focus, QComboBox:focus, QLineEdit:focus {{
                border-color: {BLUE_ACCENT};
            }}
            QComboBox::drop-down {{ border: none; width: 20px; }}
            QComboBox::down-arrow {{ width: 10px; height: 10px; }}
            QComboBox QAbstractItemView {{
                background: #ffffff;
                color: {TEXT_PRIMARY};
                border: 1px solid {BORDER_STRONG};
                border-radius: 6px;
                selection-background-color: {ACCENT_SOFT};
                selection-color: {ACCENT};
                outline: none;
                padding: 4px;
            }}
            QLabel {{ color: {TEXT_PRIMARY}; background: transparent; }}
            QMenu {{
                background: #ffffff;
                color: {TEXT_PRIMARY};
                border: 1px solid {BORDER};
                border-radius: 8px;
                padding: 4px;
            }}
            QMenu::item {{ padding: 7px 22px; border-radius: 4px; }}
            QMenu::item:selected {{ background: {ACCENT_SOFT}; color: {ACCENT}; }}
            QScrollBar:vertical, QScrollBar:horizontal {{
                background: transparent; border: none;
            }}
            QScrollBar:vertical {{ width: 10px; }}
            QScrollBar:horizontal {{ height: 10px; }}
            QScrollBar::handle {{
                background: {BORDER_STRONG};
                border-radius: 5px;
                min-height: 30px;
                margin: 2px;
            }}
            QScrollBar::handle:hover {{ background: {TEXT_MUTED}; }}
            QScrollBar::add-line, QScrollBar::sub-line {{
                background: none; border: none; width: 0; height: 0;
            }}
            QSplitter::handle {{ background: {BORDER}; width: 1px; }}
            QPushButton {{
                background: #ffffff;
                color: {TEXT_PRIMARY};
                border: 1px solid {BORDER_STRONG};
                border-radius: 6px;
                padding: 6px 14px;
                font-size: 12px;
                font-weight: 500;
            }}
            QPushButton:hover {{ background: {HOVER_BG}; border-color: {TEXT_MUTED}; }}
            QPushButton:pressed {{ background: {HOVER_BG_STRONG}; }}
            QPushButton:disabled {{ color: {TEXT_MUTED}; }}
            QPushButton#primary {{
                background: qlineargradient(x1:0, y1:0, x2:0, y2:1,
                    stop:0 {ACCENT_HOVER}, stop:1 {ACCENT});
                color: white; border: none;
            }}
            QPushButton#primary:hover {{
                background: qlineargradient(x1:0, y1:0, x2:0, y2:1,
                    stop:0 {ACCENT}, stop:1 {ACCENT_DEEP});
            }}
        """)

    def _make_action(self, icon_name: str, label: str, handler, *,
                     checkable: bool = False, enabled: bool = True) -> QAction:
        """Helper to build a toolbar action with a qtawesome icon."""
        icon = qta.icon(
            icon_name,
            color=ICON_COLOR,
            color_active=ICON_ACTIVE,
            color_disabled=TEXT_MUTED,
        )
        act = QAction(icon, label, self)
        act.setCheckable(checkable)
        act.setEnabled(enabled)
        if handler is not None:
            act.triggered.connect(handler)
        return act

    def _setup_ui(self):
        # ----- Title bar strip (Adobe-style) -----
        title_bar = QWidget()
        title_bar.setFixedHeight(42)
        title_bar.setStyleSheet(f"""
            QWidget {{
                background: {TITLEBAR_BG};
                border-bottom: 1px solid {BORDER};
            }}
        """)
        tb_layout = QHBoxLayout(title_bar)
        tb_layout.setContentsMargins(16, 0, 16, 0)
        tb_layout.setSpacing(10)

        logo = QLabel()
        logo.setFixedSize(26, 26)
        logo.setStyleSheet(f"""
            QLabel {{
                background: qlineargradient(x1:0, y1:0, x2:0, y2:1,
                    stop:0 {ACCENT_HOVER}, stop:1 {ACCENT_DEEP});
                border-radius: 6px;
                color: white;
                font-weight: 700;
                font-size: 13px;
            }}
        """)
        logo.setText('A')
        logo.setAlignment(Qt.AlignmentFlag.AlignCenter)
        tb_layout.addWidget(logo)

        brand = QLabel('PDF Editor Pro')
        brand.setStyleSheet(f'color: {TEXT_PRIMARY}; font-weight: 600; font-size: 14px;')
        tb_layout.addWidget(brand)

        tb_layout.addSpacing(14)

        self._title_filename = QLabel('ללא קובץ פתוח')
        self._title_filename.setStyleSheet(f'color: {TEXT_MUTED}; font-size: 12px;')
        tb_layout.addWidget(self._title_filename)

        self._title_pagecount = QLabel('')
        self._title_pagecount.setStyleSheet(f"""
            QLabel {{
                background: {ACCENT_SOFT};
                color: {ACCENT_DEEP};
                border: 1px solid {ACCENT};
                border-radius: 10px;
                padding: 2px 10px;
                font-size: 11px;
                font-weight: 700;
            }}
        """)
        self._title_pagecount.setVisible(False)
        tb_layout.addWidget(self._title_pagecount)

        tb_layout.addStretch()

        # Undo / Redo — icon only
        hist_btn_css = f"""
            QToolButton {{
                background: transparent;
                border: 1px solid transparent;
                border-radius: 6px;
                padding: 0;
            }}
            QToolButton:hover:enabled {{
                background: {HOVER_BG};
                border-color: {BORDER_STRONG};
            }}
            QToolButton:pressed:enabled {{ background: {HOVER_BG_STRONG}; }}
            QToolButton:disabled {{ background: transparent; }}
        """

        self._undo_btn = QToolButton()
        self._undo_btn.setIcon(qta.icon('fa5s.undo-alt', color=ICON_COLOR,
                                        color_active=ACCENT,
                                        color_disabled=TEXT_MUTED))
        self._undo_btn.setIconSize(QSize(16, 16))
        self._undo_btn.setToolTip('בטל פעולה (Ctrl+Z)')
        self._undo_btn.setFixedSize(30, 28)
        self._undo_btn.setStyleSheet(hist_btn_css)
        self._undo_btn.setEnabled(False)
        self._undo_btn.clicked.connect(self._undo)
        tb_layout.addWidget(self._undo_btn)

        self._redo_btn = QToolButton()
        self._redo_btn.setIcon(qta.icon('fa5s.redo-alt', color=ICON_COLOR,
                                        color_active=ACCENT,
                                        color_disabled=TEXT_MUTED))
        self._redo_btn.setIconSize(QSize(16, 16))
        self._redo_btn.setToolTip('חזור שוב (Ctrl+Y)')
        self._redo_btn.setFixedSize(30, 28)
        self._redo_btn.setStyleSheet(hist_btn_css)
        self._redo_btn.setEnabled(False)
        self._redo_btn.clicked.connect(self._redo)
        tb_layout.addWidget(self._redo_btn)

        self.setMenuWidget(title_bar)

        # ----- Ribbon toolbar (Adobe-style) -----
        tb = QToolBar('כלים')
        tb.setMovable(False)
        tb.setFloatable(False)
        tb.setLayoutDirection(Qt.LayoutDirection.RightToLeft)
        tb.setToolButtonStyle(Qt.ToolButtonStyle.ToolButtonTextUnderIcon)
        tb.setIconSize(QSize(20, 20))
        self.addToolBar(tb)

        # -- File --
        self._a_open = self._make_action('fa5s.folder-open', 'פתח', self.open_file)
        tb.addAction(self._a_open)
        self._a_save = self._make_action('fa5s.save', 'שמור', self.save_file, enabled=False)
        tb.addAction(self._a_save)
        self._a_saveas = self._make_action('fa5s.file-export', 'שמור בשם', self.save_file_as, enabled=False)
        tb.addAction(self._a_saveas)
        tb.addSeparator()

        # -- Page ops --
        self._a_merge = self._make_action('fa5s.object-group', 'מיזוג', self.merge_pdfs, enabled=False)
        tb.addAction(self._a_merge)
        self._a_split = self._make_action('fa5s.cut', 'פיצול', self.split_pdf, enabled=False)
        tb.addAction(self._a_split)
        self._a_extract = self._make_action('fa5s.file-export', 'חלץ דפים',
                                            self._extract_selected, enabled=False)
        tb.addAction(self._a_extract)
        self._a_rot_sel = self._make_action('fa5s.redo', 'סובב נבחרים',
                                            self._rotate_selected, enabled=False)
        tb.addAction(self._a_rot_sel)
        self._a_del_sel = self._make_action('fa5s.trash-alt', 'מחק נבחרים',
                                            self._delete_selected, enabled=False)
        tb.addAction(self._a_del_sel)
        self._a_organize = self._make_action('fa5s.th', 'ארגן דפים',
                                             self._open_organize, enabled=False)
        tb.addAction(self._a_organize)
        tb.addSeparator()

        # -- Annotations --
        self._a_text = self._make_action('fa5s.font', 'טקסט',
                                         lambda: self._set_mode('text'),
                                         checkable=True, enabled=False)
        tb.addAction(self._a_text)
        self._a_draw = self._make_action('fa5s.signature', 'חתימה',
                                         lambda: self._set_mode('draw'),
                                         checkable=True, enabled=False)
        tb.addAction(self._a_draw)
        self._a_hl = self._make_action('fa5s.highlighter', 'הדגשה',
                                       lambda: self._set_mode('highlight'),
                                       checkable=True, enabled=False)
        tb.addAction(self._a_hl)
        self._a_rect = self._make_action('fa5.square', 'מלבן',
                                         lambda: self._set_mode('rect'),
                                         checkable=True, enabled=False)
        tb.addAction(self._a_rect)
        self._a_fill = self._make_action('fa5s.magic', 'מילוי חכם',
                                         self._toggle_smart_fill,
                                         checkable=True, enabled=False)
        tb.addAction(self._a_fill)
        tb.addSeparator()

        # -- Text style controls --
        self._font_combo = QComboBox()
        self._font_combo.addItems(list(FONT_CHOICES.keys()))
        self._font_combo.setCurrentText(self._text_style['font'])
        self._font_combo.setFixedWidth(90)
        self._font_combo.currentTextChanged.connect(self._on_font_change)
        tb.addWidget(self._font_combo)

        self._size_combo = QComboBox()
        for s in [10, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48]:
            self._size_combo.addItem(str(s), s)
        self._size_combo.setCurrentText(str(self._text_style['size']))
        self._size_combo.setFixedWidth(60)
        self._size_combo.currentTextChanged.connect(self._on_size_change)
        tb.addWidget(self._size_combo)

        self._a_bold = self._make_action('fa5s.bold', 'מודגש',
                                         self._on_bold_toggle, checkable=True)
        tb.addAction(self._a_bold)

        self._color_btn = QPushButton()
        self._color_btn.setFixedSize(28, 24)
        self._color_btn.setToolTip('צבע טקסט/ציור')
        self._update_color_btn()
        self._color_btn.clicked.connect(self._pick_color)
        tb.addWidget(self._color_btn)

        self._thick_combo = QComboBox()
        for t in [1, 1.5, 2, 3, 4, 6, 8]:
            self._thick_combo.addItem(f'{t}px', t)
        self._thick_combo.setCurrentText(f'{self._draw_style["thickness"]}px')
        self._thick_combo.setFixedWidth(65)
        self._thick_combo.setToolTip('עובי קו לציור')
        self._thick_combo.currentTextChanged.connect(self._on_thick_change)
        tb.addWidget(self._thick_combo)
        tb.addSeparator()

        # -- Zoom --
        zoom_out = self._make_action('fa5s.search-minus', '', self._zoom_out)
        tb.addAction(zoom_out)
        self._zoom_lbl = QLabel(' 150% ')
        self._zoom_lbl.setStyleSheet(f'color: {TEXT_SECONDARY}; font-size: 12px; padding: 0 4px;')
        tb.addWidget(self._zoom_lbl)
        zoom_in = self._make_action('fa5s.search-plus', '', self._zoom_in)
        tb.addAction(zoom_in)
        tb.addSeparator()

        # -- Page nav --
        self._page_spin = QSpinBox()
        self._page_spin.setMinimum(1)
        self._page_spin.setMaximum(1)
        self._page_spin.setPrefix('עמוד ')
        self._page_spin.valueChanged.connect(self._on_spin)
        tb.addWidget(self._page_spin)
        self._page_total = QLabel(' / 0 ')
        self._page_total.setStyleSheet(f'color: {TEXT_SECONDARY}; font-size: 12px;')
        tb.addWidget(self._page_total)

        # -- Splitter: viewer + sidebar --
        splitter = QSplitter(Qt.Orientation.Horizontal)
        splitter.setStyleSheet(f"QSplitter::handle {{ background: {BORDER}; width: 1px; }}")

        self._sidebar = PageSidebar()
        self._sidebar.page_clicked.connect(self._on_sidebar_click)
        self._sidebar.rotate_requested.connect(self._rotate_page)
        self._sidebar.delete_requested.connect(self._delete_page)
        self._sidebar.selection_changed.connect(self._on_selection_changed)
        self._sidebar.reorder_requested.connect(self._on_reorder_requested)
        self._sidebar.rotate_selected_requested.connect(self._rotate_selected)
        self._sidebar.delete_selected_requested.connect(self._delete_selected)
        self._sidebar.insert_files_requested.connect(self._on_insert_files)
        self._sidebar.context_menu_requested.connect(self._show_page_context_menu)
        splitter.addWidget(self._sidebar)

        self._viewer = PdfScrollViewer()
        self._viewer.current_page_changed.connect(self._on_viewer_page)
        self._viewer.annotation_added.connect(self._on_annotation)
        self._viewer.fill_value_changed.connect(self._on_fill_value)
        self._viewer.set_text_style(self._text_style)
        self._viewer.set_draw_style(self._draw_style)
        splitter.addWidget(self._viewer)

        splitter.setSizes([230, 1200])

        self.setCentralWidget(splitter)
        self._status = QStatusBar()
        self.setStatusBar(self._status)
        self._status.showMessage('פתח קובץ PDF כדי להתחיל  |  Ctrl+O')

    def _setup_shortcuts(self):
        def _add(shortcut, handler):
            a = QAction(self)
            a.setShortcut(QKeySequence(shortcut))
            a.setShortcutContext(Qt.ShortcutContext.ApplicationShortcut)
            a.triggered.connect(handler)
            self.addAction(a)

        _add('Ctrl+O', self.open_file)
        _add('Ctrl+S', self.save_file)
        _add('Ctrl+Shift+S', self.save_file_as)
        _add('Escape', self._on_escape)
        _add('Ctrl+A', self._select_all_pages)
        _add('Delete', self._delete_selected)
        _add('Ctrl+Z', self._undo)
        _add('Ctrl+Y', self._redo)
        _add('Ctrl+Shift+Z', self._redo)
        _add('Ctrl+X', self._cut_pages)
        _add('Ctrl+C', self._copy_pages)
        _add('Ctrl+V', self._paste_pages)
        # Arrow / page keys are handled via a global eventFilter on the
        # QApplication (see eventFilter below), so that focused child widgets
        # (spin boxes, scroll areas, etc.) cannot swallow them first.

    def _on_escape(self):
        if self._ann_mode:
            self._set_mode(None)
        else:
            self._sidebar.clear_selection()

    # ----- Global key filter for page navigation -----
    _NAV_PASSTHROUGH_TYPES = (QLineEdit, QSpinBox, QComboBox)

    def eventFilter(self, obj, ev):
        if ev.type() == QEvent.Type.KeyPress and self._doc is not None:
            focus = QApplication.focusWidget()
            # Don't steal arrows from text inputs, spin boxes, combos.
            if not isinstance(focus, self._NAV_PASSTHROUGH_TYPES):
                key = ev.key()
                mods = ev.modifiers()
                # Ignore if Ctrl/Alt are held — those are reserved for shortcuts.
                if not (mods & (Qt.KeyboardModifier.ControlModifier |
                                Qt.KeyboardModifier.AltModifier)):
                    if key in (Qt.Key.Key_Up, Qt.Key.Key_PageUp, Qt.Key.Key_Left):
                        self._nav_page(-1)
                        return True
                    if key in (Qt.Key.Key_Down, Qt.Key.Key_PageDown, Qt.Key.Key_Right):
                        self._nav_page(+1)
                        return True
                    if key == Qt.Key.Key_Home:
                        self._nav_first()
                        return True
                    if key == Qt.Key.Key_End:
                        self._nav_last()
                        return True
        return super().eventFilter(obj, ev)

    def _select_all_pages(self):
        if self._doc:
            self._sidebar.select_all()

    def _nav_page(self, delta: int):
        if not self._doc:
            return
        total = len(self._doc)
        cur = self._page_spin.value() - 1
        new_idx = max(0, min(total - 1, cur + delta))
        if new_idx == cur:
            return
        # Update sidebar selection first (single-page mode), so the cascade
        # below doesn't fight us. Block the spin signal so we don't trigger
        # _on_spin → scroll → _on_scroll → _on_viewer_page recursion.
        self._sidebar._selected = {new_idx}
        self._sidebar._last_anchor = new_idx
        self._sidebar._current_page = new_idx
        self._sidebar._refresh_selection_visuals()
        self._sidebar.selection_changed.emit({new_idx})

        self._page_spin.blockSignals(True)
        self._page_spin.setValue(new_idx + 1)
        self._page_spin.blockSignals(False)
        # Scroll the viewer directly (single source of truth)
        self._viewer.scroll_to_page(new_idx)

    def _nav_first(self):
        self._nav_page(-10 ** 9)

    def _nav_last(self):
        self._nav_page(10 ** 9)

    # -- Organize Pages dialog --
    def _open_organize(self):
        if not self._doc:
            return
        # Reuse a single dialog instance to avoid duplicates
        if not hasattr(self, '_organize_dlg') or self._organize_dlg is None:
            self._organize_dlg = OrganizePagesDialog(self)
            self._organize_dlg.finished.connect(lambda _r: setattr(self, '_organize_dlg', None))
        else:
            self._organize_dlg._reload()
        self._organize_dlg.show()
        self._organize_dlg.raise_()
        self._organize_dlg.activateWindow()

    # -- File --
    def open_file(self):
        p, _ = QFileDialog.getOpenFileName(self, 'פתח PDF', '', 'PDF (*.pdf);;All (*)')
        if p:
            self._load(p)

    def _load(self, path):
        try:
            self._doc = fitz.open(path)
            self._file_path = path
            self._undo_stack.clear()
            self._redo_stack.clear()
            self._update_history_ui()
            self._viewer.load_document(self._doc)
            self._sidebar.load_thumbnails(self._doc)
            self._update_ui()
            base = os.path.basename(path)
            self._status.showMessage(f'{base}  ·  {len(self._doc)} עמודים')
            self.setWindowTitle(f'PDF Editor Pro — {base}')
            self._title_filename.setText(base)
            self._title_filename.setStyleSheet(f'color: {TEXT_PRIMARY}; font-size: 12px; font-weight: 500;')
        except Exception as e:
            QMessageBox.critical(self, 'שגיאה', str(e))

    def save_file(self):
        if not self._doc:
            return
        if not self._file_path:
            return self.save_file_as()
        try:
            self._doc.save(self._file_path, incremental=True, encryption=fitz.PDF_ENCRYPT_KEEP)
            self._status.showMessage(f'נשמר: {os.path.basename(self._file_path)}')
        except Exception:
            self.save_file_as()

    def save_file_as(self):
        if not self._doc:
            return
        p, _ = QFileDialog.getSaveFileName(self, 'שמור בשם', '', 'PDF (*.pdf)')
        if p:
            try:
                self._doc.save(p)
                self._file_path = p
                self._status.showMessage(f'נשמר: {os.path.basename(p)}')
            except Exception as e:
                QMessageBox.critical(self, 'שגיאה', str(e))

    # -- Merge --
    def merge_pdfs(self):
        dlg = MergeDialog(self)
        if dlg.exec() == QDialog.DialogCode.Accepted:
            paths = dlg.get_file_paths()
            if not paths:
                return
            try:
                self._push_undo()
                for p in paths:
                    other = fitz.open(p)
                    self._doc.insert_pdf(other)
                    other.close()
                self._reload()
                self._status.showMessage(f'מוזגו {len(paths)} קבצים')
            except Exception as e:
                QMessageBox.critical(self, 'שגיאה', str(e))

    # -- Split --
    def split_pdf(self):
        if not self._doc:
            return
        dlg = SplitDialog(len(self._doc), self)
        if dlg.exec() != QDialog.DialogCode.Accepted:
            return
        ranges = dlg.get_ranges()
        if not ranges:
            return
        save_dir = QFileDialog.getExistingDirectory(self, 'בחר תיקייה לשמירה')
        if not save_dir:
            return
        try:
            for i, (s, e) in enumerate(ranges):
                nd = fitz.open()
                nd.insert_pdf(self._doc, from_page=s, to_page=e)
                nd.save(os.path.join(save_dir, f'part_{i+1}_pages_{s+1}-{e+1}.pdf'))
                nd.close()
            self._status.showMessage(f'פוצל ל-{len(ranges)} קבצים ← {save_dir}')
        except Exception as e:
            QMessageBox.critical(self, 'שגיאה', str(e))

    # -- Per-page rotate/delete from sidebar --
    def _rotate_page(self, idx, degrees):
        if not self._doc or idx >= len(self._doc):
            return
        self._push_undo()
        self._doc[idx].set_rotation((self._doc[idx].rotation + degrees) % 360)
        self._reload()
        self._status.showMessage(f'עמוד {idx+1} סובב')

    def _delete_page(self, idx):
        if not self._doc:
            return
        if len(self._doc) <= 1:
            QMessageBox.warning(self, 'מחיקה', 'לא ניתן למחוק את הדף האחרון')
            return
        reply = QMessageBox.question(
            self, 'מחיקת עמוד', f'למחוק את עמוד {idx+1}?',
            QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No
        )
        if reply == QMessageBox.StandardButton.Yes:
            self._push_undo()
            self._doc.delete_page(idx)
            self._reload()
            self._status.showMessage(f'עמוד {idx+1} נמחק')

    # -- Annotations --
    def _set_mode(self, mode):
        for a in (self._a_text, self._a_draw, self._a_hl, self._a_rect):
            a.setChecked(False)
        if mode == self._ann_mode:
            mode = None
        self._ann_mode = mode
        color = QColor(255, 255, 0, 100)
        if mode == 'text':
            self._a_text.setChecked(True)
        elif mode == 'draw':
            self._a_draw.setChecked(True)
        elif mode == 'highlight':
            self._a_hl.setChecked(True)
        elif mode == 'rect':
            self._a_rect.setChecked(True)
            color = QColor(59, 130, 246, 200)
        self._viewer.set_annotation_mode(mode, color)
        self._status.showMessage(f'מצב: {mode}' if mode else 'מוכן')

    def _on_annotation(self, page_idx, data):
        if not self._doc or page_idx >= len(self._doc):
            return
        page = self._doc[page_idx]
        try:
            self._push_undo()
            if data['type'] == 'text':
                self._insert_text_html(page, data)
            elif data['type'] == 'highlight':
                a = page.add_highlight_annot(data['rect'])
                a.set_colors(stroke=data['color'])
                a.update()
            elif data['type'] == 'rect':
                a = page.add_rect_annot(data['rect'])
                a.set_colors(stroke=data['color'])
                a.set_border(width=2)
                a.update()
            elif data['type'] == 'circle':
                a = page.add_circle_annot(data['rect'])
                a.set_colors(stroke=data['color'])
                a.set_border(width=2)
                a.update()
            elif data['type'] == 'draw':
                self._insert_freehand(page, data)
            self._viewer.refresh_page(page_idx)
            self._sidebar.load_thumbnails(self._doc)
        except Exception as e:
            QMessageBox.critical(self, 'שגיאה', str(e))

    def _insert_text_html(self, page: fitz.Page, data: dict):
        """Insert text using insert_htmlbox — handles Hebrew bidi natively."""
        text = data['text']
        size = data.get('fontsize', 14)
        color = data['color']
        bold = data.get('bold', False)
        font_name = data.get('font', 'Arial')
        font_path = FONT_CHOICES.get(font_name, FALLBACK_FONT)
        hex_color = '#{:02x}{:02x}{:02x}'.format(
            int(color[0] * 255), int(color[1] * 255), int(color[2] * 255)
        )

        point = data['point']
        is_hebrew = bool(HEBREW_RE.search(text))

        # Estimate a rectangle large enough to hold the text.
        est_w = max(60, size * len(text) * 0.7)
        est_h = size * 2.2
        if is_hebrew:
            # Anchor from right for RTL: rectangle extends leftward.
            rect = fitz.Rect(point.x - est_w, point.y, point.x, point.y + est_h)
        else:
            rect = fitz.Rect(point.x, point.y, point.x + est_w, point.y + est_h)

        dir_attr = 'rtl' if is_hebrew else 'ltr'
        weight = 'bold' if bold else 'normal'

        # Register the font by absolute path via @font-face. PyMuPDF's HTML
        # engine accepts file:// URLs inside an Archive.
        css = f"""
        @font-face {{
            font-family: user;
            src: url({os.path.basename(font_path)});
        }}
        * {{
            font-family: user, sans-serif;
            font-size: {size}pt;
            color: {hex_color};
            font-weight: {weight};
            direction: {dir_attr};
            line-height: 1.15;
            margin: 0; padding: 0;
        }}
        """
        arch = fitz.Archive()
        try:
            arch.add(font_path)
        except Exception:
            pass

        # Escape HTML entities and preserve user text as-is (bidi is handled by HTML engine)
        safe = (text.replace('&', '&amp;')
                    .replace('<', '&lt;')
                    .replace('>', '&gt;'))
        html = f'<div style="text-align: {"right" if is_hebrew else "left"}">{safe}</div>'

        try:
            page.insert_htmlbox(rect, html, css=css, archive=arch)
        except Exception:
            # Fallback: plain insert_text with manual reversal for Hebrew
            fp = get_hebrew_font_path()
            draw_text = text[::-1] if is_hebrew else text
            page.insert_text(point, draw_text,
                             fontname='heb' if is_hebrew else 'helv',
                             fontfile=fp if is_hebrew else None,
                             fontsize=size, color=color)

    def _insert_freehand(self, page: fitz.Page, data: dict):
        points = data.get('points', [])
        if len(points) < 2:
            return
        color = data.get('color', (0, 0, 0))
        thickness = data.get('thickness', 2)
        shape = page.new_shape()
        for i in range(1, len(points)):
            p0 = fitz.Point(points[i - 1][0], points[i - 1][1])
            p1 = fitz.Point(points[i][0], points[i][1])
            shape.draw_line(p0, p1)
        shape.finish(color=color, width=thickness)
        shape.commit()

    # -- Style change handlers --
    def _on_font_change(self, v):
        self._text_style['font'] = v
        self._viewer.set_text_style(self._text_style)

    def _on_size_change(self, v):
        try:
            self._text_style['size'] = int(v)
        except ValueError:
            pass
        self._viewer.set_text_style(self._text_style)

    def _on_bold_toggle(self):
        self._text_style['bold'] = self._a_bold.isChecked()
        self._viewer.set_text_style(self._text_style)

    def _on_thick_change(self, _txt):
        idx = self._thick_combo.currentIndex()
        val = self._thick_combo.itemData(idx)
        if val is not None:
            self._draw_style['thickness'] = float(val)
            self._viewer.set_draw_style(self._draw_style)

    def _pick_color(self):
        r, g, b = self._text_style['color']
        init = QColor(int(r * 255), int(g * 255), int(b * 255))
        col = QColorDialog.getColor(init, self, 'בחר צבע')
        if col.isValid():
            rgb = (col.redF(), col.greenF(), col.blueF())
            self._text_style['color'] = rgb
            self._draw_style['color'] = rgb
            self._update_color_btn()
            self._viewer.set_text_style(self._text_style)
            self._viewer.set_draw_style(self._draw_style)

    def _update_color_btn(self):
        r, g, b = self._text_style['color']
        hex_c = '#{:02x}{:02x}{:02x}'.format(int(r * 255), int(g * 255), int(b * 255))
        self._color_btn.setStyleSheet(f"""
            QPushButton {{
                background: {hex_c};
                border: 1px solid {BORDER};
                border-radius: 4px;
            }}
            QPushButton:hover {{ border: 2px solid {ACCENT}; }}
        """)

    # -- Smart fill --
    def _toggle_smart_fill(self):
        if not self._doc:
            return
        if self._fill_active:
            # Burn current values into PDF, then turn off
            values = self._viewer.get_fill_values()
            if any(v not in (None, '', False) for v in values.values()):
                self._commit_fill_values()
            self._fill_active = False
            self._a_fill.setChecked(False)
            self._viewer.set_fill_state(False, [], {})
            self._status.showMessage('מילוי חכם כבוי')
            return
        try:
            fields = detect_form_fields(self._doc)
        except Exception as e:
            QMessageBox.critical(self, 'שגיאה', f'זיהוי שדות נכשל: {e}')
            return
        self._fill_active = True
        self._a_fill.setChecked(True)
        self._viewer.set_fill_state(True, fields, {})
        self._status.showMessage(f'זוהו {len(fields)} שדות למילוי')

    def _on_fill_value(self, fid, val):
        self._viewer.update_fill_value(fid, val)

    def _commit_fill_values(self):
        """Burn the current fill-widget values into the PDF as text/checkmarks."""
        self._push_undo()
        values = self._viewer.get_fill_values()
        fields = self._viewer._fill_fields  # shallow read
        for f in fields:
            val = values.get(f['id'])
            if val in (None, '', False):
                continue
            page = self._doc[f['page']]
            if f['type'] == 'text' and isinstance(val, str):
                rect = fitz.Rect(f['x'] + 2, f['y'],
                                 f['x'] + f['w'] - 2, f['y'] + f['h'])
                self._insert_text_html(page, {
                    'point': fitz.Point(rect.x1 if HEBREW_RE.search(val) else rect.x0, rect.y0),
                    'text': val,
                    'fontsize': max(8, int(f['h'] * 0.55)),
                    'color': (0.07, 0.09, 0.15),
                    'font': self._text_style['font'],
                    'bold': False,
                })
            elif f['type'] == 'checkbox' and val is True:
                shape = page.new_shape()
                pad = f['h'] * 0.15
                x0 = f['x'] + pad
                y0 = f['y'] + pad
                w = f['w'] - 2 * pad
                h = f['h'] - 2 * pad
                shape.draw_line(fitz.Point(x0, y0 + h * 0.45),
                                fitz.Point(x0 + w * 0.4, y0 + h))
                shape.draw_line(fitz.Point(x0 + w * 0.4, y0 + h),
                                fitz.Point(x0 + w, y0))
                shape.finish(color=(0.9, 0, 0), width=2)
                shape.commit()
        self._viewer.refresh_all()
        self._sidebar.load_thumbnails(self._doc)

    # -- Zoom --
    def _zoom_in(self):
        z = min(5.0, self._viewer.zoom + 0.25)
        self._viewer.set_zoom(z)
        self._zoom_lbl.setText(f' {int(z*100)}% ')

    def _zoom_out(self):
        z = max(0.3, self._viewer.zoom - 0.25)
        self._viewer.set_zoom(z)
        self._zoom_lbl.setText(f' {int(z*100)}% ')

    # -- Navigation --
    def _on_spin(self, v):
        self._viewer.scroll_to_page(v - 1)

    def _on_viewer_page(self, idx):
        self._page_spin.blockSignals(True)
        self._page_spin.setValue(idx + 1)
        self._page_spin.blockSignals(False)
        self._sidebar.highlight_page(idx)

    def _on_sidebar_click(self, idx):
        self._viewer.scroll_to_page(idx)
        self._page_spin.setValue(idx + 1)

    # -- Undo / Redo --
    def _push_undo(self):
        """Snapshot current document state before a mutation."""
        if not self._doc:
            return
        try:
            snap = self._doc.tobytes()
            self._undo_stack.append(snap)
            if len(self._undo_stack) > self._history_limit:
                self._undo_stack.pop(0)
            self._redo_stack.clear()
            self._update_history_ui()
        except Exception as e:
            print(f'[undo] snapshot failed: {e}', file=sys.stderr)

    def _undo(self):
        if not self._undo_stack or not self._doc:
            return
        try:
            current = self._doc.tobytes()
        except Exception:
            return
        snap = self._undo_stack.pop()
        self._redo_stack.append(current)
        self._swap_doc(snap)
        self._update_history_ui()
        self._status.showMessage('בוטלה פעולה')

    def _redo(self):
        if not self._redo_stack or not self._doc:
            return
        try:
            current = self._doc.tobytes()
        except Exception:
            return
        snap = self._redo_stack.pop()
        self._undo_stack.append(current)
        self._swap_doc(snap)
        self._update_history_ui()
        self._status.showMessage('חזרה לפעולה')

    def _swap_doc(self, new_bytes: bytes):
        """Replace the current document in place, preserving selection where possible."""
        old_sel = self._sidebar.get_selected_indices() if self._doc else []
        current_page = self._viewer._pages and self._doc and max(0, min(self._page_spin.value() - 1, len(self._doc) - 1)) or 0
        old = self._doc
        self._doc = fitz.open(stream=new_bytes, filetype='pdf')
        if old is not None:
            old.close()
        self._reload()
        # Restore selection where indices are still valid
        valid_sel = {i for i in old_sel if 0 <= i < len(self._doc)}
        if valid_sel:
            self._sidebar._selected = valid_sel
            self._sidebar._refresh_selection_visuals()
            self._sidebar.selection_changed.emit(set(valid_sel))

    def _update_history_ui(self):
        self._undo_btn.setEnabled(bool(self._undo_stack))
        self._redo_btn.setEnabled(bool(self._redo_stack))
        # Refresh icons so disabled state renders muted
        self._undo_btn.setIcon(qta.icon('fa5s.undo-alt', color=ICON_COLOR,
                                         color_disabled=TEXT_MUTED))
        self._redo_btn.setIcon(qta.icon('fa5s.redo-alt', color=ICON_COLOR,
                                         color_disabled=TEXT_MUTED))

    # -- Bulk page operations --
    def _on_selection_changed(self, selected: set):
        has_sel = len(selected) > 0 and self._doc is not None
        self._a_rot_sel.setEnabled(has_sel)
        self._a_del_sel.setEnabled(has_sel)
        if has_sel:
            self._status.showMessage(f'{len(selected)} דפים נבחרו')

    def _rotate_selected(self):
        if not self._doc:
            return
        sel = self._sidebar.get_selected_indices()
        if not sel:
            return
        try:
            self._push_undo()
            for idx in sel:
                if 0 <= idx < len(self._doc):
                    self._doc[idx].set_rotation((self._doc[idx].rotation + 90) % 360)
            self._reload()
            self._status.showMessage(f'סובבו {len(sel)} דפים')
        except Exception as e:
            QMessageBox.critical(self, 'שגיאה', str(e))

    def _delete_selected(self):
        if not self._doc:
            return
        sel = self._sidebar.get_selected_indices()
        if not sel:
            return
        if len(sel) >= len(self._doc):
            QMessageBox.warning(self, 'מחיקה', 'לא ניתן למחוק את כל הדפים')
            return
        reply = QMessageBox.question(
            self, 'מחיקת דפים',
            f'למחוק {len(sel)} דפים נבחרים?',
            QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
        )
        if reply != QMessageBox.StandardButton.Yes:
            return
        try:
            self._push_undo()
            # Delete high-to-low to avoid index shifts
            for idx in sorted(sel, reverse=True):
                self._doc.delete_page(idx)
            self._sidebar.clear_selection()
            self._reload()
            self._status.showMessage(f'נמחקו {len(sel)} דפים')
        except Exception as e:
            QMessageBox.critical(self, 'שגיאה', str(e))

    # -- Extract pages to a new PDF (Adobe-style "Extract Pages") --
    def _extract_selected(self):
        if not self._doc:
            return
        sel = self._sidebar.get_selected_indices()
        if not sel:
            QMessageBox.information(
                self, 'חלץ דפים',
                'בחר תחילה דפים בסיידבאר (לחיצה / Ctrl+לחיצה / Shift+לחיצה)'
            )
            return
        self._extract_pages_to_file(sorted(sel))

    def _extract_pages_to_file(self, indices: list):
        if not self._doc or not indices:
            return
        base = os.path.splitext(os.path.basename(self._file_path or 'document.pdf'))[0]
        if len(indices) == 1:
            suggested = f'{base}_עמוד_{indices[0] + 1}.pdf'
        else:
            label = (f'{indices[0] + 1}-{indices[-1] + 1}'
                     if indices == list(range(indices[0], indices[-1] + 1))
                     else f'{len(indices)}_דפים')
            suggested = f'{base}_{label}.pdf'

        out_path, _ = QFileDialog.getSaveFileName(
            self, 'שמור דפים נבחרים כקובץ חדש',
            suggested, 'PDF Files (*.pdf)'
        )
        if not out_path:
            return
        try:
            new_doc = fitz.open()
            for idx in indices:
                if 0 <= idx < len(self._doc):
                    new_doc.insert_pdf(self._doc, from_page=idx, to_page=idx)
            new_doc.save(out_path)
            new_doc.close()
            self._status.showMessage(
                f'נשמר: {os.path.basename(out_path)} — {len(indices)} דפים'
            )
        except Exception as e:
            QMessageBox.critical(self, 'שגיאה', str(e))

    # -- Right-click context menu on a page thumbnail --
    def _show_page_context_menu(self, page_index: int, global_pos: QPoint):
        if not self._doc:
            return
        # Ensure the right-clicked page is in the current selection context.
        # If it is NOT in the current _selected set, treat the context action
        # as acting on this single page.
        if page_index not in self._sidebar._selected:
            self._sidebar._selected = {page_index}
            self._sidebar._last_anchor = page_index
            self._sidebar._refresh_selection_visuals()
            self._sidebar.selection_changed.emit(set(self._sidebar._selected))

        sel = self._sidebar.get_selected_indices()
        n = len(sel)
        has_clip = self._clipboard_pdf is not None
        is_single = (n == 1)

        menu = QMenu(self)
        menu.setStyleSheet(f"""
            QMenu {{
                background: white;
                color: {TEXT_PRIMARY};
                border: 1px solid {BORDER};
                border-radius: 8px;
                padding: 4px;
            }}
            QMenu::item {{
                padding: 7px 22px;
                border-radius: 4px;
                font-size: 12px;
            }}
            QMenu::item:selected {{ background: {ACCENT_SOFT}; color: {ACCENT}; }}
            QMenu::separator {{
                height: 1px; background: {BORDER};
                margin: 4px 6px;
            }}
        """)

        label_n = f'{n} דפים' if n > 1 else f'דף {page_index + 1}'

        act_cut = menu.addAction(qta.icon('fa5s.cut', color=TEXT_PRIMARY), f'גזור ({label_n})')
        act_copy = menu.addAction(qta.icon('fa5s.copy', color=TEXT_PRIMARY), f'העתק ({label_n})')
        menu.addSeparator()
        if has_clip:
            act_paste_before = menu.addAction(qta.icon('fa5s.paste', color=TEXT_PRIMARY),
                                              'הדבק לפני דף זה')
            act_paste_after = menu.addAction(qta.icon('fa5s.paste', color=TEXT_PRIMARY),
                                             'הדבק אחרי דף זה')
        else:
            act_paste_before = act_paste_after = None
        menu.addSeparator()
        act_extract = menu.addAction(qta.icon('fa5s.file-export', color=BLUE_ACCENT),
                                     f'שמור כקובץ חדש ({label_n})')
        menu.addSeparator()
        act_rotate = menu.addAction(qta.icon('fa5s.redo', color=TEXT_PRIMARY), 'סובב')
        act_delete = menu.addAction(qta.icon('fa5s.trash-alt', color=DANGER), f'מחק ({label_n})')

        chosen = menu.exec(global_pos)
        if chosen is None:
            return

        if chosen is act_cut:
            self._cut_pages()
        elif chosen is act_copy:
            self._copy_pages()
        elif chosen is act_paste_before and has_clip:
            self._paste_pages_at(page_index)
        elif chosen is act_paste_after and has_clip:
            self._paste_pages_at(page_index + 1)
        elif chosen is act_extract:
            self._extract_selected()
        elif chosen is act_rotate:
            if is_single:
                self._rotate_page(page_index, 90)
            else:
                self._rotate_selected()
        elif chosen is act_delete:
            if is_single:
                self._delete_page(page_index)
            else:
                self._delete_selected()

    def _paste_pages_at(self, insert_at: int):
        if not self._doc or not self._clipboard_pdf:
            return
        try:
            clip = fitz.open(stream=self._clipboard_pdf, filetype='pdf')
            self._push_undo()
            self._doc.insert_pdf(clip, start_at=insert_at)
            n = len(clip)
            clip.close()
            self._reload()
            self._status.showMessage(f'הודבקו {n} דפים')
        except Exception as e:
            QMessageBox.critical(self, 'שגיאה', str(e))

    # -- Insert external PDF(s) into current doc at a specific position --
    def _on_insert_files(self, target_index: int, paths: list):
        if not paths:
            return
        if not self._doc:
            # If no doc is open, open the first dropped file instead of inserting
            self._load(paths[0])
            for extra in paths[1:]:
                try:
                    other = fitz.open(extra)
                    self._doc.insert_pdf(other)
                    other.close()
                except Exception as e:
                    QMessageBox.warning(self, 'שגיאה', f'{os.path.basename(extra)}: {e}')
            self._reload()
            return
        try:
            self._push_undo()
            total_inserted = 0
            cur = target_index
            for p in paths:
                other = fitz.open(p)
                self._doc.insert_pdf(other, start_at=cur)
                cur += len(other)
                total_inserted += len(other)
                other.close()
            self._reload()
            self._status.showMessage(
                f'הוכנסו {total_inserted} דפים מ-{len(paths)} קבצים'
            )
        except Exception as e:
            QMessageBox.critical(self, 'שגיאה', str(e))

    # -- Clipboard (cut / copy / paste pages) --
    def _copy_pages(self):
        if not self._doc:
            return
        sel = self._sidebar.get_selected_indices()
        if not sel:
            return
        try:
            tmp = fitz.open()
            for idx in sorted(sel):
                tmp.insert_pdf(self._doc, from_page=idx, to_page=idx)
            self._clipboard_pdf = tmp.tobytes()
            tmp.close()
            self._status.showMessage(f'הועתקו {len(sel)} דפים ללוח')
        except Exception as e:
            QMessageBox.critical(self, 'שגיאה', str(e))

    def _cut_pages(self):
        if not self._doc:
            return
        sel = self._sidebar.get_selected_indices()
        if not sel:
            return
        if len(sel) >= len(self._doc):
            QMessageBox.warning(self, 'גזירה', 'לא ניתן לגזור את כל הדפים')
            return
        try:
            self._copy_pages()
            self._push_undo()
            for idx in sorted(sel, reverse=True):
                self._doc.delete_page(idx)
            self._sidebar.clear_selection()
            self._reload()
            self._status.showMessage(f'נגזרו {len(sel)} דפים')
        except Exception as e:
            QMessageBox.critical(self, 'שגיאה', str(e))

    def _paste_pages(self):
        if not self._doc or not self._clipboard_pdf:
            return
        try:
            clip = fitz.open(stream=self._clipboard_pdf, filetype='pdf')
            insert_at = self._page_spin.value()  # after current page (1-based → 0-based=value)
            self._push_undo()
            self._doc.insert_pdf(clip, start_at=insert_at)
            n = len(clip)
            clip.close()
            self._reload()
            self._status.showMessage(f'הודבקו {n} דפים אחרי עמוד {insert_at}')
        except Exception as e:
            QMessageBox.critical(self, 'שגיאה', str(e))

    def _on_reorder_requested(self, new_order: list):
        if not self._doc:
            return
        if len(new_order) != len(self._doc):
            return
        try:
            self._push_undo()
            self._doc.select(new_order)
            # Remap selection: selected pages' new positions
            old_sel = self._sidebar.get_selected_indices()
            new_sel = set()
            for old in old_sel:
                try:
                    new_sel.add(new_order.index(old))
                except ValueError:
                    pass
            self._reload()
            # Restore selection
            if new_sel:
                self._sidebar._selected = new_sel
                self._sidebar._refresh_selection_visuals()
                self._sidebar.selection_changed.emit(set(new_sel))
            self._status.showMessage('סדר הדפים עודכן')
        except Exception as e:
            QMessageBox.critical(self, 'שגיאה', str(e))

    # -- Drag & drop --
    def dragEnterEvent(self, ev: QDragEnterEvent):
        if ev.mimeData().hasUrls():
            for u in ev.mimeData().urls():
                if u.toLocalFile().lower().endswith('.pdf'):
                    ev.acceptProposedAction()
                    return

    def dropEvent(self, ev: QDropEvent):
        for u in ev.mimeData().urls():
            p = u.toLocalFile()
            if p.lower().endswith('.pdf'):
                self._load(p)
                break

    # -- Helpers --
    def _reload(self):
        if self._doc:
            self._viewer.load_document(self._doc, self._viewer.zoom)
            self._sidebar.load_thumbnails(self._doc)
            self._update_ui()

    def _update_ui(self):
        has = self._doc is not None
        for a in [self._a_save, self._a_saveas, self._a_merge, self._a_split,
                  self._a_extract,
                  self._a_text, self._a_draw, self._a_hl, self._a_rect, self._a_fill,
                  self._a_organize]:
            a.setEnabled(has)
        if has:
            n = len(self._doc)
            self._page_spin.setMaximum(n)
            self._page_total.setText(f' / {n} ')
            self._zoom_lbl.setText(f' {int(self._viewer.zoom*100)}% ')
            self._title_pagecount.setText(f'{n} דפים')
            self._title_pagecount.setVisible(True)
        else:
            self._title_pagecount.setVisible(False)


def main():
    app = QApplication(sys.argv)
    app.setLayoutDirection(Qt.LayoutDirection.RightToLeft)
    app.setFont(QFont('Segoe UI', 10))
    w = PdfEditorWindow()
    w.show()
    sys.exit(app.exec())


if __name__ == '__main__':
    main()
