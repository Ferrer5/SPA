"""The director's interchange format. SUBCODE is kept out of display records."""
import csv
import io
import re
from decimal import Decimal, InvalidOperation

from django.http import HttpResponse
from openpyxl import Workbook, load_workbook
from openpyxl.comments import Comment
from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation

from .models import SchedulingSettings, Subject, hours_from_minutes

COLUMNS = {
    'subcode': 'SUBCODE', 'code': 'SUBJECT CODE', 'title': 'DESCRIPTIVE TITLE',
    'total_units': 'TOTAL UNITS', 'lab_code': 'SUBJECT LAB', 'lab_units': 'LAB UNITS',
    'lec_code': 'SUBJECT LEC', 'lec_units': 'LEC UNITS', 'lec_hours': 'LEC hours', 'lab_hours': 'LAB hours',
}
REQUIRED = ('code', 'title', 'lab_units', 'lec_units')
CALCULATED = ('total_units', 'lab_code', 'lec_code', 'lec_hours', 'lab_hours')
TEMPLATE_ROWS = 1000


def calculated(code, lab, lec, rates):
    return {
        'total_units': lab + lec, 'lab_code': code + 'LAB', 'lec_code': code + 'LEC',
        'lec_hours': hours_from_minutes(lec * rates.lec_minutes_per_unit),
        'lab_hours': hours_from_minutes(lab * rates.lab_minutes_per_unit),
        'calculated_hours': hours_from_minutes(rates.minutes(lec, lab)),
    }


def fill(color):
    return PatternFill('solid', fgColor=color)


def template_rows(sheet, rates):
    editable, automatic = fill('FFF2BE'), fill('EDF1F5')
    last = TEMPLATE_ROWS + 1
    integer = DataValidation(type='whole', operator='between', formula1=0, formula2=2147483647,
                             allow_blank=True, showErrorMessage=True)
    integer.error = 'Enter whole units, using 0 for a component without units.'
    sheet.add_data_validation(integer)
    for column in ('F', 'H'):
        integer.add(f'{column}2:{column}{last}')
        sheet[f'{column}1'].comment = Comment('Enter whole units. Use 0 if absent.', 'SPA')
    sheet['A1'].comment = Comment('Mirrors SUBJECT CODE. Keep an existing separate SUBCODE if supplied.', 'SPA')
    sheet['B1'].comment = Comment('Enter the official code. Preserve internal spaces and L suffixes.', 'SPA')
    sheet['C1'].comment = Comment('Enter the complete subject title.', 'SPA')
    for i in range(2, last + 1):
        formulas = {
            'A': f'B{i}', 'D': f'F{i}+H{i}', 'E': f'B{i}&"LAB"', 'G': f'B{i}&"LEC"',
            'I': f'H{i}*{rates.lec_minutes_per_unit}/60',
            'J': f'F{i}*{rates.lab_minutes_per_unit}/60',
        }
        for col in 'ABCDEFGHIJ':
            cell = sheet[f'{col}{i}']
            cell.fill = automatic if col in formulas else editable
            if col in formulas:
                cell.value = f'=IF(B{i}="","",{formulas[col]})'
            if col in 'BC':
                cell.number_format = '@'
    invalid = fill('FFD7D3')
    for col in 'BCFH':
        # Highlight only partially populated rows, leaving the blank template clear.
        check = f'{col}2=""'
        if col in 'FH':
            check = f'OR({check},NOT(ISNUMBER({col}2)),{col}2<0,IFERROR(MOD({col}2,1)<>0,TRUE))'
        sheet.conditional_formatting.add(f'{col}2:{col}{last}', FormulaRule(
            formula=[f'AND(COUNTA($B2,$C2,$F2,$H2)>0,{check})'], fill=invalid))


def subject_workbook(subjects=None):
    """Templates use formulas. Exports use literal values so they also work without Excel."""
    rates = SchedulingSettings.load()
    book = Workbook()
    sheet = book.active
    sheet.title = 'Subjectcodes'
    headers = list(COLUMNS.values())
    if subjects is not None:
        headers.append('STATUS')
        sheet.column_dimensions['K'].width = 16
    sheet.append(headers)
    sheet.freeze_panes = 'C2'
    sheet.sheet_view.showGridLines = False
    sheet.row_dimensions[1].height = 26
    for cell, width in zip(sheet[1], [20, 22, 52, 16, 24, 14, 24, 14, 14, 14]):
        sheet.column_dimensions[cell.column_letter].width = width
        cell.font = Font(name='Calibri', bold=True, color='FFFFFF')
        cell.fill = fill('194A78')
        cell.alignment = Alignment(horizontal='center', vertical='center')
    if subjects is None:
        template_rows(sheet, rates)
        filename = 'Subjectcodes_Template.xlsx'
    else:
        filename = 'subjects.xlsx'
        for i, row in enumerate(subjects, start=2):
            values = calculated(row.code, row.lab_units, row.lec_units, rates)
            values.update(subcode=row.subcode or row.code, code=row.code, title=row.title,
                          lab_units=row.lab_units, lec_units=row.lec_units)
            for j, key in enumerate(COLUMNS, start=1):
                cell = sheet.cell(i, j, values[key])
                if isinstance(cell.value, str):
                    cell.data_type = 's'
            sheet.cell(i, 11, 'Active' if row.is_active else 'Inactive')
    sheet.auto_filter.ref = f"A1:{'J' if subjects is None else 'K'}{sheet.max_row}"
    response = HttpResponse(content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    response['Content-Disposition'] = f'attachment; filename="{filename}"'
    response['Cache-Control'] = 'private, no-store'
    book.save(response)
    return response


def text(value):
    return '' if value is None else str(value).strip()


def normalize(value):
    return re.sub(r'[^a-z0-9]+', '', text(value).lower())


def read_file(upload, worksheet, *, headers_only=False):
    name = upload.name.lower()
    upload.seek(0)
    if name.endswith('.xlsx'):
        book = load_workbook(upload, data_only=True, read_only=True, keep_links=False)
        try:
            sheets = book.sheetnames
            if worksheet and worksheet not in sheets:
                raise ValueError('Invalid worksheet.')
            sheet = book[worksheet or sheets[0]]
            values = sheet.iter_rows(values_only=True)
            headers = [text(v) for v in next(values, ())]
            rows = [] if headers_only else list(values)
        finally:
            book.close()
        return headers, rows, sheets, 'xlsx'
    if name.endswith('.csv'):
        content = upload.read().decode('utf-8-sig')
        try:
            dialect = csv.Sniffer().sniff(content[:4096], delimiters=',;\t')
        except csv.Error:
            dialect = csv.excel
        values = csv.reader(io.StringIO(content), dialect)
        headers = [text(v) for v in next(values, ())]
        return headers, [] if headers_only else list(values), [], 'csv'
    raise ValueError('Only .xlsx and .csv files are supported.')


def suggest_mapping(headers):
    normalized = [normalize(h) for h in headers]
    aliases = {
        'code': ('subjectcode', 'code', 'subcode'),
        'title': ('descriptivetitle', 'subjecttitle', 'subjectname', 'title', 'description', 'name'),
        'lec_units': ('lecunits', 'lectureunits', 'lec', 'lecture'),
        'lab_units': ('labunits', 'laboratoryunits', 'lab', 'laboratory'),
        'subcode': ('subcode',),
        'status': ('status', 'activationstatus'),
    }
    suggested = {}
    for field, names in aliases.items():
        for label in names:
            if label in normalized:
                suggested[field] = headers[normalized.index(label)]
                break
    if suggested.get('subcode') == suggested.get('code'):
        suggested.pop('subcode', None)
    return suggested


def resolve(headers, mapping):
    indices = {}
    for key in (*REQUIRED, 'subcode', 'status'):
        value = mapping.get(key)
        if value in ('', None):
            continue
        if isinstance(value, int) or str(value).isdigit():
            index = int(value)
        elif value in headers and headers.count(value) == 1:
            index = headers.index(value)
        else:
            continue
        if 0 <= index < len(headers):
            indices[key] = index
    return indices


def units(value):
    # Excel stores integers as numbers. Reject fractions rather than truncating.
    if isinstance(value, bool) or not re.fullmatch(r'[0-9]+(?:\.0+)?', text(value)):
        raise ValueError
    number = Decimal(text(value))
    if number > 2147483647:
        raise ValueError
    return int(number)


def differs(source, expected):
    if not text(source):
        return False
    if isinstance(expected, str):
        return text(source) != expected
    try:
        number = Decimal(text(source))
        return not number.is_finite() or abs(number - Decimal(str(expected))) > Decimal('0.000001')
    except (InvalidOperation, OverflowError):
        return True


def uncached_inputs(upload, worksheet, indices, values):
    """Check the actual input cells in addition to Excel's cached results.

    The template's generated columns are recalculated by SPA. Its SUBCODE
    mirror also works before Excel has evaluated the file for the first time.
    """
    upload.seek(0)
    book = load_workbook(upload, read_only=True, data_only=False, keep_links=False)
    problems = {}
    try:
        sheet = book[worksheet or book.sheetnames[0]]
        for n, cells in enumerate(sheet.iter_rows(min_row=2), start=2):
            cached = values[n-2] if n-2 < len(values) else ()
            for key in (*REQUIRED, 'status', 'subcode'):
                col = indices.get(key)
                if col is None or col >= len(cells):
                    continue
                cell = cells[col]
                if cell.data_type == 'e':
                    problems.setdefault(n, []).append(f'{cell.coordinate} contains an Excel error.')
                elif cell.data_type == 'f' and (col >= len(cached) or cached[col] is None):
                    if (key == 'subcode' and indices['code'] == 1 and
                            cell.value == f'=IF(B{n}="","",B{n})'):
                        continue
                    problems.setdefault(n, []).append(
                        f'{cell.coordinate} has no calculated value. Recalculate and save the workbook or paste values.')
    finally:
        book.close()
    return problems


def parse_subjectcodes(upload, worksheet=None, mapping=None, mode=None, analyze=False):
    headers, source_rows, worksheets, file_format = read_file(upload, worksheet, headers_only=analyze)
    while headers and not headers[-1]:
        headers.pop()
    normalized = list(map(normalize, headers))
    template = list(map(normalize, COLUMNS.values()))
    standard = normalized in (template, [*template, 'status'])
    suggested = suggest_mapping(headers)
    errors, warnings, rows = [], [], []
    rates = SchedulingSettings.load()
    result = {
        'headers': headers, 'worksheets': worksheets, 'format': file_format, 'standard': standard,
        'expected_headers': list(COLUMNS.values()), 'suggested_mapping': suggested,
        'sheet': (worksheet or worksheets[0]) if worksheets else None,
        'rows': rows, 'errors': errors, 'warnings': warnings, 'mapping': {},
        'rates': [rates.lec_minutes_per_unit, rates.lab_minutes_per_unit],
    }
    if not any(headers):
        errors.append('A header row is required. Choose a file or worksheet with column names.')
        return result
    if analyze:
        return result
    if mode not in (None, 'standard', 'custom'):
        errors.append('Choose standard or custom import.')
        return result
    if mode == 'standard' and not standard:
        errors.append('Use the ten template columns with optional STATUS at the end, or choose custom column mapping.')
        return result
    if standard and mode != 'custom':
        indices = {key: i for i, key in enumerate(COLUMNS)}
        if len(headers) > len(COLUMNS):
            indices['status'] = len(COLUMNS)
    else:
        # Earlier SPA clients can send an explicit mapping without a mode.
        selected = dict(mapping if mapping is not None else suggested)
        if 'subcode' not in selected and 'subcode' in suggested:
            selected['subcode'] = suggested['subcode']
        if 'status' not in selected and 'status' in suggested:
            selected['status'] = suggested['status']
        indices = resolve(headers, selected)
        if selected.get('status') not in ('', None) and 'status' not in indices:
            errors.append('Check for missing or duplicated STATUS headers.')
        if 'subcode' in selected and 'subcode' not in indices:
            errors.append('Check for missing or duplicated SUBCODE headers.')
        missing = [COLUMNS[k] for k in REQUIRED if k not in indices]
        if missing:
            errors.append('Unmapped required fields: ' + ', '.join(missing))
        if len(set(indices.values())) != len(indices):
            errors.append('Choose a different source column for each field.')
        if errors:
            return result
    result['mapping'] = indices
    problems = uncached_inputs(upload, worksheet, indices, source_rows) if file_format == 'xlsx' else {}
    seen = set()
    existing = {code.casefold() for code in Subject.objects.values_list('code', flat=True)}
    for number, values in enumerate(source_rows, start=2):
        def value(key):
            index = indices.get(key)
            return values[index] if index is not None and index < len(values) else None

        if number not in problems and not any(text(v) for v in values):
            continue
        code = text(value('code'))
        subcode = text(value('subcode')) or code
        title = text(value('title'))
        row_errors, notes = problems.get(number, []), []
        status = text(value('status')).casefold()
        if status not in ('', 'active', 'inactive'):
            row_errors.append('STATUS must be Active or Inactive.')
        if standard and len(values) > len(headers) and any(text(v) for v in values[len(headers):]):
            row_errors.append('Unexpected data after the last column.')
        for key, field, limit in [('Subject code', code, 50), ('Descriptive title', title, 200), ('SUBCODE', subcode, 50)]:
            if not field and key != 'SUBCODE':
                row_errors.append(f'{key} is required.')
            elif len(field) > limit:
                row_errors.append(f'{key} exceeds {limit} characters.')
            elif re.search(r'[\x00-\x08\x0b\x0c\x0e-\x1f]', field):
                row_errors.append(f'{key} contains an unsupported control character.')
        duplicate = bool(code and code.casefold() in seen)
        in_database = bool(code and code.casefold() in existing)
        if code:
            seen.add(code.casefold())
        if duplicate:
            row_errors.append(f'Duplicate code {code} in file.')
        if in_database:
            row_errors.append(f'Code {code} already exists.')
        row = dict(row=number, is_active=status != 'inactive', code=code, title=title, subcode=subcode, duplicate_in_file=duplicate,
                   database_duplicate=in_database, calculated_hours=None)
        for key in ('lab_units', 'lec_units'):
            try:
                row[key] = units(value(key))
            except ValueError:
                row[key] = text(value(key))
                row_errors.append(f'{COLUMNS[key]} must be a nonnegative whole number. Enter 0 if absent.')
        if isinstance(row['lab_units'], int) and isinstance(row['lec_units'], int):
            row.update(calculated(code, row['lab_units'], row['lec_units'], rates))
            if not row['total_units']:
                notes.append('Both units are zero. This subject has no schedulable hours.')
            for key in CALCULATED:
                if differs(value(key), row[key]):
                    notes.append(f'{COLUMNS[key]} will be recalculated as {row[key]}.')
        if subcode != code:
            notes.append('Separate workbook identifier retained. Schedules use SUBJECT CODE.')
        row.update(valid=not row_errors, notes=notes)
        rows.append(row)
        errors.extend(f'Row {number}: {problem}' for problem in row_errors)
        warnings.extend(f'Row {number}: {message}' for message in notes)
    if not rows:
        errors.append('Add at least one subject below the header row.')
    return result
