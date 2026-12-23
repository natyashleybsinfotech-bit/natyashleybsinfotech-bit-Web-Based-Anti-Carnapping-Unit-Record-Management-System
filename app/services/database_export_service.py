from csv import writer
from datetime import datetime
from io import BytesIO, StringIO
from xml.sax.saxutils import escape
from zipfile import ZIP_DEFLATED, ZipFile

from flask import current_app
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import (
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app import mysql


HIDDEN_COLUMNS = {"password_hash"}


def _quote_identifier(identifier):
    return f"`{identifier.replace('`', '``')}`"


def _sql_literal(value):
    if value is None:
        return "NULL"
    if isinstance(value, (int, float)):
        return str(value)
    escaped = (
        str(value)
        .replace("\\", "\\\\")
        .replace("'", "\\'")
        .replace("\n", "\\n")
        .replace("\r", "\\r")
    )
    return f"'{escaped}'"


def _get_tables():
    cur = mysql.connection.cursor()
    try:
        cur.execute("SHOW TABLES")
        return [row[0] for row in cur.fetchall()]
    finally:
        cur.close()


def _get_table_data(table_name):
    cur = mysql.connection.cursor()
    try:
        quoted_table = _quote_identifier(table_name)
        cur.execute(f"SELECT * FROM {quoted_table}")
        rows = cur.fetchall()
        columns = [description[0] for description in cur.description]
        return columns, rows
    finally:
        cur.close()


def export_database_sql():
    timestamp = datetime.now()
    lines = [
        "-- PNP Case System Database Export",
        f"-- Generated: {timestamp.strftime('%Y-%m-%d %H:%M:%S')}",
        f"-- Database: {current_app.config.get('MYSQL_DB', 'carnapping_db')}",
        "",
        "SET FOREIGN_KEY_CHECKS=0;",
        "",
    ]

    cur = mysql.connection.cursor()
    try:
        cur.execute("SHOW TABLES")
        tables = [row[0] for row in cur.fetchall()]

        for table_name in tables:
            quoted_table = _quote_identifier(table_name)
            cur.execute(f"SHOW CREATE TABLE {quoted_table}")
            create_row = cur.fetchone()
            lines.extend(
                [
                    f"-- Table: {table_name}",
                    f"DROP TABLE IF EXISTS {quoted_table};",
                    create_row[1] + ";",
                    "",
                ]
            )

            cur.execute(f"SELECT * FROM {quoted_table}")
            rows = cur.fetchall()
            if rows:
                columns = ", ".join(
                    _quote_identifier(description[0])
                    for description in cur.description
                )
                for row in rows:
                    values = ", ".join(_sql_literal(value) for value in row)
                    lines.append(
                        f"INSERT INTO {quoted_table} ({columns}) VALUES ({values});"
                    )
            lines.append("")
    finally:
        cur.close()

    lines.append("SET FOREIGN_KEY_CHECKS=1;")
    content = "\n".join(lines).encode("utf-8")
    filename = f"db_export_{timestamp.strftime('%Y%m%d_%H%M%S')}.sql"
    return BytesIO(content), filename, "text/plain"


def export_database_pdf():
    timestamp = datetime.now()
    tables = _get_tables()
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=landscape(A4),
        rightMargin=1.5 * cm,
        leftMargin=1.5 * cm,
        topMargin=2 * cm,
        bottomMargin=2 * cm,
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "Title",
        parent=styles["Title"],
        fontSize=18,
        spaceAfter=6,
        alignment=TA_CENTER,
        textColor=colors.HexColor("#003d7a"),
    )
    subtitle_style = ParagraphStyle(
        "Sub",
        parent=styles["Normal"],
        fontSize=10,
        spaceAfter=12,
        alignment=TA_CENTER,
        textColor=colors.HexColor("#555555"),
    )
    table_title_style = ParagraphStyle(
        "TableTitle",
        parent=styles["Heading2"],
        fontSize=13,
        spaceBefore=16,
        spaceAfter=8,
        textColor=colors.HexColor("#003d7a"),
    )
    cell_style = ParagraphStyle(
        "Cell", parent=styles["Normal"], fontSize=7, leading=9
    )

    elements = [
        Paragraph("PNP Anti-Carnapping Unit - MPD", title_style),
        Paragraph("Database Export Report", title_style),
        Paragraph(
            f"Generated: {timestamp.strftime('%B %d, %Y %I:%M %p')} (Manila Time)",
            subtitle_style,
        ),
        Spacer(1, 0.5 * cm),
    ]

    for table_name in tables:
        columns, rows = _get_table_data(table_name)
        visible_indices = [
            index for index, column in enumerate(columns) if column not in HIDDEN_COLUMNS
        ]
        visible_columns = [columns[index] for index in visible_indices]

        elements.append(Paragraph(f"Table: {table_name.upper()}", table_title_style))
        elements.append(Paragraph(f"{len(rows)} record(s)", subtitle_style))

        header = [
            Paragraph(f"<b>{escape(column)}</b>", cell_style)
            for column in visible_columns
        ]
        data = [header]
        for row in rows:
            data.append(
                [
                    Paragraph(
                        escape(str(row[index])) if row[index] is not None else "-",
                        cell_style,
                    )
                    for index in visible_indices
                ]
            )

        if not rows:
            data.append(
                [Paragraph("<i>No records</i>", cell_style)]
                + [""] * (len(visible_columns) - 1)
            )

        page_width = landscape(A4)[0] - 3 * cm
        col_width = page_width / max(len(visible_columns), 1)
        table = Table(
            data,
            colWidths=[col_width] * max(len(visible_columns), 1),
            repeatRows=1,
        )
        table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#003d7a")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, 0), 8),
                    ("BOTTOMPADDING", (0, 0), (-1, 0), 6),
                    ("TOPPADDING", (0, 0), (-1, 0), 6),
                    ("FONTSIZE", (0, 1), (-1, -1), 7),
                    (
                        "ROWBACKGROUNDS",
                        (0, 1),
                        (-1, -1),
                        [colors.white, colors.HexColor("#f0f4ff")],
                    ),
                    ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cccccc")),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("TOPPADDING", (0, 1), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 1), (-1, -1), 4),
                ]
            )
        )
        elements.extend([table, Spacer(1, 0.4 * cm)])
        if table_name != tables[-1]:
            elements.append(PageBreak())

    doc.build(elements)
    buffer.seek(0)
    filename = f"db_export_{timestamp.strftime('%Y%m%d_%H%M%S')}.pdf"
    return buffer, filename, "application/pdf"


def export_database_excel():
    timestamp = datetime.now()
    tables = _get_tables()
    workbook = Workbook()
    workbook.remove(workbook.active)

    header_font = Font(bold=True, color="FFFFFFFF", size=10)
    header_fill = PatternFill(fill_type="solid", fgColor="FF003D7A")
    alt_fill = PatternFill(fill_type="solid", fgColor="FFEEF2FF")
    no_fill = PatternFill(fill_type=None)
    center_align = Alignment(horizontal="center", vertical="center", wrap_text=True)
    left_align = Alignment(horizontal="left", vertical="center", wrap_text=True)
    thin_side = Side(style="thin", color="FFCCCCCC")
    thin_border = Border(
        left=thin_side, right=thin_side, top=thin_side, bottom=thin_side
    )

    for table_name in tables:
        columns, rows = _get_table_data(table_name)
        visible = [
            (index, column)
            for index, column in enumerate(columns)
            if column not in HIDDEN_COLUMNS
        ]
        sheet = workbook.create_sheet(title=table_name[:31])

        for column_position, (_, column_name) in enumerate(visible, start=1):
            cell = sheet.cell(row=1, column=column_position, value=column_name.upper())
            cell.font = header_font
            cell.fill = header_fill
            cell.alignment = center_align
            cell.border = thin_border

        for row_position, data_row in enumerate(rows, start=2):
            use_alt = row_position % 2 == 0
            for column_position, (data_index, _) in enumerate(visible, start=1):
                value = data_row[data_index]
                cell = sheet.cell(
                    row=row_position,
                    column=column_position,
                    value=str(value) if value is not None else "",
                )
                cell.alignment = left_align
                cell.border = thin_border
                cell.fill = alt_fill if use_alt else no_fill

        for column_position, (data_index, column_name) in enumerate(visible, start=1):
            max_length = len(column_name)
            for data_row in rows:
                value = data_row[data_index]
                max_length = max(
                    max_length, len(str(value)) if value is not None else 0
                )
            sheet.column_dimensions[get_column_letter(column_position)].width = min(
                max_length + 4, 40
            )
        sheet.freeze_panes = "A2"

    buffer = BytesIO()
    workbook.save(buffer)
    buffer.seek(0)
    filename = f"db_export_{timestamp.strftime('%Y%m%d_%H%M%S')}.xlsx"
    return (
        buffer,
        filename,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )


def export_database_csv():
    timestamp = datetime.now()
    tables = _get_tables()
    zip_buffer = BytesIO()

    with ZipFile(zip_buffer, "w", compression=ZIP_DEFLATED) as archive:
        for table_name in tables:
            columns, rows = _get_table_data(table_name)
            visible_indices = [
                index
                for index, column in enumerate(columns)
                if column not in HIDDEN_COLUMNS
            ]
            visible_columns = [columns[index] for index in visible_indices]

            csv_buffer = StringIO(newline="")
            csv_writer = writer(csv_buffer)
            csv_writer.writerow(visible_columns)
            for row in rows:
                csv_writer.writerow(
                    [row[index] if row[index] is not None else "" for index in visible_indices]
                )
            archive.writestr(f"{table_name}.csv", csv_buffer.getvalue().encode("utf-8-sig"))

    zip_buffer.seek(0)
    filename = f"db_export_{timestamp.strftime('%Y%m%d_%H%M%S')}_csv.zip"
    return zip_buffer, filename, "application/zip"
