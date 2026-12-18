"""Turns bank and card statements into SplitBook test data.

    pip install xlrd==2.0.1 pdfplumber==0.11.7
    python tools/statements_to_backup.py [sample_data] [sample_data/generated]

Reads
    <in>/HDFC/<ACCOUNT>_*.xls   account statements, INR (the account name is the part before the first "_")
    <in>/HDFC/FD.xls            fixed-deposit summary (optional)
    <in>/CANARA/*.csv           account statements, INR
    <in>/statement-numbers.json kept by the converter: the number in each statement's entry ids, so adding an older or
                                newer statement never renumbers entries already imported (which would duplicate them)
    <in>/D360/*.pdf             account statements, SAR
    <in>/SAB/*.pdf              credit card statements and current account statements, SAR (told apart by their heading)
    <in>/account-ids.json       optional: {"sab-account": "<id>"} joins a bank's entries to an account the app already has
    <in>/SNB/*.xls              account statements, SAR
Writes
    <out>/splitbook-all.json    one backup the app can import: an account for each bank, card, deposit and cash, with the
                                statement rows as their entries. Transfers are not guessed here; the app suggests them.
    <out>/expected-all.json     totals taken from the statements, used by tests/statements.test.js
    <out>/splitbook-with-cash.json   only with <in>/cash-ledger.json: the same, plus what happened to the withdrawn cash

Every statement must reconcile (running balance on each row and summary totals, where printed, and each account's
statements following on from one another); otherwise nothing is written. Runs of six or more digits and IBANs
are masked. The output is still personal financial data: keep it out of version control.
"""
import json
import re
import sys
from datetime import date, datetime, timedelta
from decimal import Decimal
from pathlib import Path

ME_NAME = 'Me'
# (category, words looked for in the narration) – first match wins
EXPENSE_CATS = [
    ('🍽️', r'SWIGGY|ZOMATO|RESTAURANT|HOTEL|CAFE|COFFEE|BAKERY|FOOD|HUNGERSTATION|JAHEZ|MRSOOL|MCDONALD|\bKFC\b|STARBUCKS|SHAWARMA|BURGER|PIZZA'),
    ('🚗', r'UBER|CAREEM|\bOLA\b|RAPIDO|PETROL|FUEL|METRO|IRCTC|FASTAG|ALDREES|SASCO|GAS STATION|PARKING'),
    ('✈️', r'AIRLINE|AIRWAYS|SAUDIA\b|FLYNAS|INDIGO|MAKEMYTRIP|GOIBIBO|TRAVEL'),
    ('💡', r'ELECTRIC|AIRTEL|\bJIO\b|\bSTC|SAUDITELECOM|MOBILY|\bZAIN\b|BROADBAND|RECHARGE|BILLPAY|BILL PAY|SADAD'),
    ('🏥', r'PHARM|HOSPITAL|MEDICAL|CLINIC|NAHDI|DAWAA'),
    ('🔁', r'NETFLIX|SPOTIFY|SUBSCRIPTION|^ACH D'),
    ('🛒', r'AMAZON|FLIPKART|BIGBASKET|BLINKIT|ZEPTO|PANDA|DANUBE|OTHAIM|LULU|TAMIMI|BAQALA|GROCER|MARKET|MART\b|STORE|^POS \d'),                            # "^POS <card no>" is HDFC's card purchase
    ('🏠', r'\bRENT\b|MAINTENANCE'),
]
INCOME_CATS = [('💼', r'SALARY|PAYROLL'),('📈', r'INTEREST|DIVIDEND|PROFIT'), ('↩️', r'REFUND|REVERSAL|\bREV-|CASH ?BACK')]


def fail(message):
    raise SystemExit('STOPPED: ' + message)


def minor(value):
    """Amount in hundredths (INR and SAR both have two decimals), from a number or a string like "- 1,234.50"."""
    if isinstance(value, float):
        return int(round(value * 100))
    return int((Decimal(str(value).replace(',', '').replace(' ', '')) * 100).to_integral_value())


def mask(text):
    text = re.sub(r'\b[A-Z]{2}\d{2}[A-Z0-9]{10,}\b', lambda m: m.group()[:2] + 'X' * (len(m.group()) - 6) + m.group()[-4:], text)
    return re.sub(r'\d{6,}', lambda m: 'X' * (len(m.group()) - 4) + m.group()[-4:], text)


def tidy(text, limit):
    """Masked, on one line and trimmed: exactly what the app's input boxes would keep."""
    return mask(' '.join(text.split()))[:limit].strip()


def label(text, fallback='Bank entry'):
    return tidy(text, 80) or fallback


def category(text, table, default):
    upper = text.upper()
    return next((icon for icon, pattern in table if re.search(pattern, upper)), default)


def row(ref, when, narration, out_amt, in_amt, desc, balance=None):
    return dict(ref=ref, date=when, narration=narration, out=out_amt, into=in_amt, desc=desc, balance=balance)


def reconcile(statement):
    """Opening balance + money in − money out must give the closing balance, row by row where a balance is printed."""
    name, rows = statement['file'], statement['rows']
    if not rows:
        fail(f'{name}: no transactions found')
    balance = statement['opening']
    for r in rows:
        if bool(r['out']) == bool(r['into']):
            fail(f"{name} {r['ref']}: expected exactly one of money out / money in")
        balance += r['into'] - r['out']
        if r['balance'] is not None and balance != r['balance']:
            fail(f"{name} {r['ref']}: running balance does not match")
    checks = [('money out', sum(r['out'] for r in rows), statement['debits']), ('money in', sum(r['into'] for r in rows), statement['credits']),
              ('closing balance', balance, statement['closing'])]
    if 'counts' in statement:
        checks.append(('transaction counts', (sum(1 for r in rows if r['out']), sum(1 for r in rows if r['into'])), statement['counts']))
    for what, got, want in checks:
        if got != want:
            fail(f'{name}: {what} does not match the statement summary')
    return statement


# ───────────────────────── HDFC (.xls) ─────────────────────────
HDFC_HEADER = ['Date', 'Narration', 'Chq./Ref.No.', 'Value Dt', 'Withdrawal Amt.', 'Deposit Amt.', 'Closing Balance']


def hdfc_describe(narration):
    """The payee of a UPI / NEFT / IMPS line, otherwise the narration itself."""
    parts = [p.strip() for p in narration.split('-')]
    text = narration
    if parts[0] in ('UPI', 'REV') and len(parts) > 1:
        text = parts[1]
    elif parts[0] in ('NEFT CR', 'NEFT DR', 'IMPS') and len(parts) > 2:
        text = parts[2]
    elif narration.startswith('ACH D') and len(parts) > 1:
        text = parts[1]
    elif narration.startswith('INTEREST'):
        text = 'Interest'
    return label(text)


def hdfc_statement(path):
    import xlrd
    sheet = xlrd.open_workbook(path).sheet_by_index(0)
    cells = lambda r: [sheet.cell_value(r, c) for c in range(sheet.ncols)]
    rows_at = [r for r in range(sheet.nrows) if [str(v).strip() for v in cells(r)][:7] == HDFC_HEADER]
    summary_at = [r for r in range(sheet.nrows) if str(sheet.cell_value(r, 0)).startswith('STATEMENT SUMMARY')]
    if len(rows_at) != 1 or len(summary_at) > 1:
        fail(f'{path.name}: not an HDFC account statement (one header row expected)')
    # Some downloads stop after the transactions, without a summary. The table is then closed by a second line of asterisks.
    rules = [r for r in range(rows_at[0] + 1, sheet.nrows) if re.fullmatch(r'\*{4,}', str(sheet.cell_value(r, 0)).strip())]
    if not summary_at and len(rules) < 2:
        fail(f'{path.name}: neither a summary nor the closing line of the table is there (is the file complete?)')
    rows = []
    for r in range(rows_at[0] + 1, summary_at[0] if summary_at else rules[1]):
        v = cells(r)
        if not re.fullmatch(r'\d\d/\d\d/\d\d', str(v[0]).strip()):
            if not summary_at and r != rules[0] and any(str(c).strip() for c in v):
                fail(f'{path.name} row {r + 1}: a line in the table is not a transaction')
            continue
        narration = str(v[1]).strip()
        rows.append(row(f'row {r + 1}', datetime.strptime(v[0].strip(), '%d/%m/%y').date(), narration,
                        minor(v[4]) if str(v[4]).strip() else 0, minor(v[5]) if str(v[5]).strip() else 0, hdfc_describe(narration), minor(v[6])))
    if not summary_at:                                   # the running balance is the only check inside the file
        if not rows:
            fail(f'{path.name}: no transactions found')
        first = rows[0]
        return reconcile(dict(file=path.name, rows=rows, opening=first['balance'] - first['into'] + first['out'], closing=rows[-1]['balance'],
                              debits=sum(r['out'] for r in rows), credits=sum(r['into'] for r in rows), unsummed=True))
    head = summary_at[0] + 1
    opening, debits, credits, closing = (minor(sheet.cell_value(head + 1, c)) for c in (0, 4, 5, 6))
    counts_at = next(r for r in range(head + 2, sheet.nrows) if str(sheet.cell_value(r, 4)).strip() == 'Dr Count')
    counts = tuple(int(sheet.cell_value(counts_at + 1, c)) for c in (4, 5))
    return reconcile(dict(file=path.name, rows=rows, opening=opening, closing=closing, debits=debits, credits=credits, counts=counts))


def hdfc_pdf_statement(path):
    """An HDFC account statement downloaded as a PDF (the 2019-2021 ones). Needs pdfplumber.

    A row is the line carrying the date; its narration is wrapped on the lines above and below it, so every narration
    line goes to the nearest dated line. The statement's own summary and the running balance check the result."""
    import pdfplumber
    dated, loose, summary = [], [], None
    with pdfplumber.open(path) as pdf:
        for page in pdf.pages:
            lines = {}
            for w in page.extract_words():
                lines.setdefault(round(w['top']), []).append(w)
            keys = sorted(lines)
            start = next((k for k in keys if any(w['text'] == 'Narration' for w in lines[k])), None)
            stop = next((k for k in keys if any(w['text'].startswith('SUMMARY') for w in lines[k])), None)
            firsts = [k for k in keys if min(w['x0'] for w in lines[k]) < 40 and re.fullmatch(r'\d\d/\d\d/\d{4}', min(lines[k], key=lambda w: w['x0'])['text'])]
            if start is None:                                   # later pages repeat no header: the rows begin a line above the first date
                start = (firsts[0] - 12) if firsts else None
            for k in keys:
                words = sorted(lines[k], key=lambda w: w['x0'])
                text = ' '.join(w['text'] for w in words)
                if stop is not None and k > stop and summary is None and re.fullmatch(r'[\d,.]+ \d+ \d+ [\d,.]+ [\d,.]+ [\d,.]+', text):
                    f = text.split()
                    summary = dict(opening=minor(f[0]), counts=(int(f[1]), int(f[2])), debits=minor(f[3]), credits=minor(f[4]), closing=minor(f[5]))
                if start is None or k <= start or (stop is not None and k >= stop):
                    continue
                first = words[0]
                if first['x0'] < 40 and re.fullmatch(r'\d\d/\d\d/\d{4}', first['text']):
                    nums = [w['text'] for w in words if w['x0'] > 500]
                    if len(nums) != 3:
                        fail(f"{path.name}: cannot read the amounts of the row dated {first['text']}")
                    dated.append(dict(y=(len(dated), page.page_number, k), date=first['text'], page=page.page_number, top=k,
                                      ref=' '.join(w['text'] for w in words if 280 < w['x0'] < 405),
                                      out=minor(nums[0]), into=minor(nums[1]), balance=minor(nums[2]), narration=[]))
                else:
                    narr = [w['text'] for w in words if 60 < w['x0'] < 280]
                    if narr:
                        loose.append((page.page_number, k, ' '.join(narr)))
    if summary is None or not dated:
        fail(f'{path.name}: not an HDFC statement PDF (no summary or no rows)')
    for page_no, k, text in loose:                                # the nearest dated line on the same page takes the text
        near = [d for d in dated if d['page'] == page_no]
        if not near:
            fail(f'{path.name}: narration with no row on page {page_no}')
        min(near, key=lambda d: (abs(d['top'] - k), d['top'] > k))['narration'].append((k, text))
    rows = []
    for d in dated:
        narration = ' '.join(t for _, t in sorted(d['narration']))
        rows.append(row(f"page {d['page']}", datetime.strptime(d['date'], '%d/%m/%Y').date(), narration, d['out'], d['into'], hdfc_describe(narration), d['balance']))
    return reconcile(dict(file=path.name, rows=rows, **summary))



def hdfc_deposits(path):
    import xlrd
    sheet = xlrd.open_workbook(path).sheet_by_index(0)
    day = lambda v: datetime.strptime(str(v).strip(), '%d %b %Y').date()
    deposits, total = [], None
    for r in range(sheet.nrows):
        v = [sheet.cell_value(r, c) for c in range(sheet.ncols)]
        if str(v[1]).strip().startswith('Total'):
            total = minor(str(v[2]))
        elif re.fullmatch(r'\d+(\.0)?', str(v[0]).strip()) and str(v[1]).strip() == 'INR':
            deposits.append(dict(principal=minor(v[2]), maturity=minor(v[3]), due=day(v[4]), rate=float(v[5]), opened=day(v[6])))
    if not deposits or sum(d['principal'] for d in deposits) != total:
        fail(f'{path.name}: deposit principals do not add up to the total row')
    return deposits


# ───────────────────────── D360 (.pdf, account, newest row first) ─────────────────────────
def d360_field(lines, name):
    """The value of "Name: …", including the lines it wraps onto."""
    for i, line in enumerate(lines):
        if line.startswith(name + ':'):
            value = [line.split(':', 1)[1]]
            for more in lines[i + 1:]:
                if ':' in more or re.search(r'Transfer$|^mada$', more):
                    break
                value.append(more)
            return ' '.join(' '.join(value).split())
    return ''


def d360_describe(lines):
    if any(x.startswith('Topup from Card') for x in lines):
        return 'Card top-up'
    for field, prefix in (('Beneficiary Name', 'To '), ('Sender Name', 'From '), ('Merchant Name', '')):
        value = d360_field(lines, field)
        if value:
            return label(prefix + value)
    return label(next((x for x in lines if ':' not in x), 'Bank entry'))


def d360_statement(path):
    import pdfplumber
    found, text = [], ''
    with pdfplumber.open(path) as pdf:
        for number, page in enumerate(pdf.pages, 1):
            text += (page.extract_text() or '') + '\n'
            for table in page.extract_tables():
                found += [(number, r) for r in table if r and len(r) >= 6 and re.match(r'\d\d \w{3} \d{4}$', (r[0] or '').strip())]

    def summary(pattern):
        m = re.search(pattern + r'[^\n]*?SAR\s+(-?[\d,]+\.\d\d)', text)
        if not m:
            fail(f'{path.name}: "{pattern}" not found in the account summary')
        return abs(minor(m.group(1))) if 'Balance' not in pattern else minor(m.group(1))

    rows = []
    for index, (page, r) in enumerate(reversed(found)):                      # oldest first
        lines = [x.strip() for x in (r[2] or '').split('\n') if x.strip()]
        out_amt = abs(minor(r[3])) if (r[3] or '').strip() else 0
        in_amt = abs(minor(r[4])) if (r[4] or '').strip() else 0
        rows.append(row(f'page {page}, entry {index + 1}', datetime.strptime(r[0].strip(), '%d %b %Y').date(), ' · '.join(lines),
                        out_amt, in_amt, d360_describe(lines), minor(r[5])))
    return reconcile(dict(file=path.name, rows=rows, opening=summary('Opening Balance'), closing=summary('Closing Balance'),
                          debits=summary('Total Deductions'), credits=summary('Total Credited Amount')))


# ───────────────────────── SAB (.pdf, credit card) ─────────────────────────
def sab_statement(path):
    """A card balance is money owed, so it is stored negated: purchases are money out, payments and returns money in."""
    import pdfplumber
    rows, summaries = [], []
    with pdfplumber.open(path) as pdf:
        for number, page in enumerate(pdf.pages, 1):
            tables = page.find_tables()
            header = next((t for t in tables if len(t.rows[0].cells) == 7), None)
            if header is None:
                continue
            footer = next((t for t in tables if len(t.rows[0].cells) == 9), None)
            words = page.extract_words(x_tolerance=1, y_tolerance=2)
            bottom = footer.bbox[1] if footer else page.height
            # A long description can be printed over the date column, so the words are taken in the order the PDF draws them
            # (date first) rather than left to right, which would interleave the two.
            lines = []
            for w in page.extract_words(x_tolerance=1, y_tolerance=2, use_text_flow=True):
                if not header.bbox[3] <= w['top'] < bottom:
                    continue
                line = next((x for x in lines if abs(x[0] - w['top']) < 3), None)
                if line:
                    line[1].append(w)
                else:
                    lines.append((w['top'], [w]))
            description_end = header.rows[0].cells[1][2]
            amount_start = header.rows[0].cells[6][0]
            current = None
            for top, line in sorted(lines, key=lambda x: x[0]):
                first = re.match(r'(\d\d/\d\d/\d{4})(.*)', line[0]['text'])
                right = ' '.join(w['text'] for w in sorted(line, key=lambda w: w['x0']) if w['x0'] >= amount_start)
                if first and line[0]['x0'] < header.rows[0].cells[0][2]:
                    amount = re.fullmatch(r'([\d,]+\.\d\d)\s*(CR)?', right)
                    if not amount:
                        fail(f'{path.name} page {number}: a dated line has no amount')
                    text = ' '.join([first.group(2)] + [w['text'] for w in line[1:] if w['x0'] < description_end]).strip()
                    value, credit = minor(amount.group(1)), bool(amount.group(2))
                    current = row(f'page {number}, line at {round(top)}', datetime.strptime(first.group(1), '%d/%m/%Y').date(), text,
                                  0 if credit else value, value if credit else 0, '')
                    if value:
                        rows.append(current)
                elif re.search(r'\d\.\d\d', right):
                    fail(f'{path.name} page {number}: a line has an amount but no readable date')       # never skip money silently
                elif current and min(w['x0'] for w in line) >= header.rows[0].cells[1][0] - 2 and max(w['x1'] for w in line) <= description_end:
                    current['narration'] += ' ' + ' '.join(w['text'] for w in line)        # a wrapped description
                else:
                    current = None
            if footer:
                cells = footer.rows[0].cells
                values = {}
                for w in words:
                    if footer.bbox[3] - 2 <= w['top'] < footer.bbox[3] + 18 and re.fullmatch(r'-?[\d,]+\.\d\d', w['text']):
                        middle = (w['x0'] + w['x1']) / 2
                        column = next((i for i, c in enumerate(cells) if c and c[0] <= middle < c[2]), None)
                        values[column] = minor(w['text'])
                if sorted(k for k in values if k is not None) != list(range(9)):
                    fail(f'{path.name} page {number}: could not read the nine summary amounts')
                summaries.append(tuple(values[i] for i in range(9)))
    if not summaries or len(set(summaries)) != 1:
        fail(f'{path.name}: statement summary missing or different between pages')
    previous, purchases, payments, profits, fees, _vat, new, instalments, _due = summaries[0]      # VAT is already inside the others
    debits, credits = purchases + profits + fees, abs(payments)
    if previous + debits - credits != new:
        fail(f'{path.name}: the summary box does not add up')
    for r in rows:
        r['desc'] = label(r['narration'], 'Card entry')
    rows.sort(key=lambda r: r['date'])                                      # stable: same-day rows keep their order
    # The summary leaves out a charge that was reversed within the same statement: both sides differ by the same amount.
    extra_out, extra_in = sum(r['out'] for r in rows) - debits, sum(r['into'] for r in rows) - credits
    netted = extra_out if extra_out == extra_in and extra_out > 0 else 0
    return reconcile(dict(file=path.name, rows=rows, opening=-previous, closing=-new, debits=debits + netted, credits=credits + netted,
                          instalments=instalments, netted=netted))


# ───────────────────────── SAB (.pdf, current account; the card statements above are a different layout) ─────────────────────────
SAB_MONTHS = {m: n for n, m in enumerate('JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(), 1)}


def sab_is_account(path):
    import pdfplumber
    with pdfplumber.open(path) as pdf:
        return 'Account Statement' in (pdf.pages[0].extract_text() or '') and 'CURRENTACCOUNT' in (pdf.pages[0].extract_text() or '').replace(' ', '')


def sab_describe(kind, lines):
    """A card purchase names the merchant on the line before "MADA CARD NO"; other kinds are told by what the narrative says."""
    squashed = ''.join(lines).upper().replace(' ', '')
    at = next((i for i, l in enumerate(lines) if re.match(r'MADA\s*CARD', l.upper())), None)
    if at:
        merchant = lines[at - 1].split('×')[0].strip(' ×')
        if merchant:
            return label(merchant)
    if 'INCOMINGINSTANTPAYMENT' in squashed:
        return 'Incoming transfer'
    if 'VISACREDIT' in squashed or 'OWNCARD' in squashed:
        return 'Transfer to Visa card'
    if 'CASHBACK' in squashed:
        return 'Visa cashback moved'
    return label(kind + ' ' + (lines[0] if lines else ''))


def sab_account_statement(path):
    """The columns are told apart by where each amount is printed: money out, money in, then the running balance (not on every row).
    A date has no year, so it is taken from the period the statement covers."""
    import pdfplumber
    rows, period, summary = [], None, None
    with pdfplumber.open(path) as pdf:
        first = pdf.pages[0].extract_text() or ''
        start = re.search(r'From\s+(\d\d)/(\d\d)/(\d{4})', first)
        end = re.search(r'\bTo\s+(\d\d)/(\d\d)/(\d{4})', first)
        found = re.search(r'CURRENTACCOUNT\s*SAR\s+(\d+)\s+(\d+)\s+([\d,]+\.\d\d)\s+([\d,]+\.\d\d)\s+(-?[\d,]+\.\d\d)', first)
        if not (start and end and found):
            fail(f'{path.name}: not a SAB current account statement (period or summary line not found)')
        period = (date(int(start.group(3)), int(start.group(2)), int(start.group(1))), date(int(end.group(3)), int(end.group(2)), int(end.group(1))))
        summary = dict(debit_count=int(found.group(1)), credit_count=int(found.group(2)), debits=minor(found.group(3)), credits=minor(found.group(4)),
                       closing=minor(found.group(5)))

        def day(text):
            month, number = SAB_MONTHS[text[2:]], int(text[:2])
            options = [d for d in (date(y, month, number) for y in {period[0].year, period[1].year})
                       if period[0] - timedelta(days=31) <= d <= period[1] + timedelta(days=31)]
            if len(options) != 1:
                fail(f'{path.name}: cannot tell the year of {text}')
            return options[0]

        for number, page in enumerate(pdf.pages, 1):
            words = page.extract_words(x_tolerance=3, y_tolerance=2)
            header = next((w for w in words if w['text'] == 'Withdrawals'), None)
            if header is None:
                continue
            footer = min([w['top'] for w in words if w['text'] == 'Please' and w['x0'] < 40 and w['top'] > header['top']] or [page.height])
            lines = []
            for w in sorted(words, key=lambda w: (w['top'], w['x0'])):
                if not header['top'] + 6 <= w['top'] < footer:
                    continue
                line = next((x for x in lines if abs(x[0] - w['top']) < 3), None)
                if line:
                    line[1].append(w)
                else:
                    lines.append((w['top'], [w]))
            block = None                                     # a transaction: its dated line, the narrative lines, then the line that carries the amounts
            for top, line in sorted(lines, key=lambda x: x[0]):
                line.sort(key=lambda w: w['x0'])
                if line[0]['x0'] < 60 and re.fullmatch(r'\d\d[A-Z]{3}', line[0]['text']):
                    if block and not block['done']:
                        fail(f'{path.name} page {number}: a transaction has no amount')
                    block = dict(day=day(line[0]['text']), kind=' '.join(w['text'] for w in line if 85 <= w['x0'] < 195), lines=[], out=0, into=0, balance=None,
                                 done=False, at=round(top))
                    rows.append(block)
                elif block is None or block['done']:
                    continue                                 # the Arabic date, or the closing words after the last transaction
                amounts = [w for w in line if re.fullmatch(r'\d[\d,]*\.\d\d', w['text']) and w['x0'] >= 330]
                text = ' '.join(w['text'] for w in line if 195 <= w['x0'] < 330 and w not in amounts)
                if text:
                    block['lines'].append(text)
                for w in amounts:
                    column = 'out' if w['x0'] < 420 else 'into' if w['x0'] < 490 else 'balance'
                    if block[column] or (column == 'balance' and block['balance'] is not None):
                        fail(f'{path.name} page {number}, line at {block["at"]}: two amounts in one column')
                    block[column] = minor(w['text'])
                if amounts:
                    block['done'] = True
            if block and not block['done']:
                fail(f'{path.name} page {number}: the last transaction has no amount')
    result = []
    for n, b in enumerate(rows):
        narration = ' · '.join([b['kind']] + b['lines'])
        result.append(row(f'entry {n + 1} ({b["day"].isoformat()})', b['day'], narration, b['out'], b['into'], sab_describe(b['kind'], b['lines']), b['balance']))
    opening = summary['closing'] - summary['credits'] + summary['debits']
    return reconcile(dict(file=path.name, rows=result, opening=opening, closing=summary['closing'], debits=summary['debits'], credits=summary['credits'],
                          counts=(summary['debit_count'], summary['credit_count'])))


# ───────────────────────── SNB (.xls, account, newest row first, no summary box) ─────────────────────────
SNB_HEADER = ['Date', 'Transaction type', 'Description', 'Amount', 'Balance']


def snb_describe(kind, text):
    """The merchant of a purchase (printed before "CARD:…" and the like), otherwise the kind of transaction."""
    if re.search(r'purchase|refund|reversal', kind, re.I):
        merchant = re.split(r'\b[A-Z]{4}:', text)[0].strip(' *-')
        if merchant:
            return label(merchant)
    return label(kind)


def snb_statement(path):
    """Opening and closing come from the running balance: there is no summary to compare with, so every row must follow from the last."""
    import xlrd
    book = xlrd.open_workbook(path)
    sheet = book.sheet_by_index(0)
    head = next((r for r in range(min(sheet.nrows, 20)) if [str(v).strip() for v in sheet.row_values(r) if str(v).strip()] == SNB_HEADER), None)
    if head is None:
        fail(f'{path.name}: not an SNB account statement (header not found)')
    rows = []
    for r in range(head + 1, sheet.nrows):
        v = sheet.row_values(r)
        if not any(str(x).strip() for x in v):
            continue
        if sheet.cell(r, 1).ctype != xlrd.XL_CELL_DATE or sheet.cell(r, 5).ctype != 2 or sheet.cell(r, 7).ctype != 2 or {v[6], v[8]} != {'SAR'}:
            fail(f'{path.name} row {r + 1}: not a dated SAR transaction')
        kind, text, amount = str(v[2]).strip(), str(v[3]).strip(), minor(v[5])
        rows.append(row(f'row {r + 1}', xlrd.xldate_as_datetime(v[1], book.datemode).date(), f'{kind} · {text}',
                        -amount if amount < 0 else 0, amount if amount > 0 else 0, snb_describe(kind, text), minor(v[7])))
    if not rows:
        fail(f'{path.name}: no transactions')
    rows.reverse()                                                           # oldest first
    opening = rows[0]['balance'] - rows[0]['into'] + rows[0]['out']
    return reconcile(dict(file=path.name, rows=rows, opening=opening, closing=rows[-1]['balance'],
                          debits=sum(r['out'] for r in rows), credits=sum(r['into'] for r in rows)))


# ───────────────────────── Canara (.csv) ─────────────────────────
CANARA_HEADER = ['Txn Date', 'Value Date', 'Cheque No.', 'Description', 'Branch Code', 'Debit', 'Credit', 'Balance']


def canara_cells(line):
    """Fields are written as ="text", "text" or text; a quoted one may hold commas."""
    return [c.removeprefix('=').strip('"').strip() for c in re.findall(r'(?:^|,)(="[^"]*"|"[^"]*"|[^,]*)', line)]


def canara_describe(narration):
    """The payee of a UPI or NEFT line, otherwise the narration itself."""
    parts = [p.strip() for p in narration.split('/')]
    if parts[0] == 'UPI' and len(parts) > 3:
        return label(parts[3])
    if narration.startswith('NEFT') and len(narration.split('-')) > 3:
        return label(narration.split('-')[3])
    if narration.startswith('ATM Cash'):
        return 'ATM cash withdrawal'
    if narration.startswith('SBINT'):
        return 'Interest'
    if narration.startswith('APY Contri'):
        return 'Atal Pension Yojana contribution'
    return label(narration)


def canara_statement(path):
    """A download without a summary: every row must follow from the running balance of the one before."""
    lines = [line for line in path.read_text(encoding='utf-8-sig').splitlines() if line.strip()]
    head = next((n for n, line in enumerate(lines) if canara_cells(line)[:8] == CANARA_HEADER), None)     # some exports start with account details
    if head is None:
        fail(f'{path.name}: not a Canara account statement (header not found)')
    rows = []
    for n, line in enumerate(lines[head + 1:], head + 2):
        v = canara_cells(line)
        if len(v) < 8 or not re.match(r'\d\d-\d\d-\d{4} ', v[0]):
            fail(f'{path.name} line {n}: a line in the table is not a transaction')
        net = (minor(v[6]) if v[6] else 0) - (minor(v[5]) if v[5] else 0)       # a reversal is a debit below zero
        rows.append(row(f'line {n}', datetime.strptime(v[0][:10], '%d-%m-%Y').date(), v[3], max(-net, 0), max(net, 0),
                        canara_describe(v[3]), minor(v[7])))
    if not rows:
        fail(f'{path.name}: no transactions')
    opening = rows[0]['balance'] - rows[0]['into'] + rows[0]['out']
    return reconcile(dict(file=path.name, rows=rows, opening=opening, closing=rows[-1]['balance'],
                          debits=sum(r['out'] for r in rows), credits=sum(r['into'] for r in rows), unsummed=True))


# ───────────────────────── accounts → backups ─────────────────────────
def chain(account, statements):
    """Oldest first, each statement starting where the one before ended. Rows two downloads share are taken from the later one."""
    statements.sort(key=lambda s: (max(r['date'] for r in s['rows']), min(r['date'] for r in s['rows'])))
    same = lambda r: (r['date'], r['narration'], r['out'], r['into'], r['balance'])
    for before, after in zip(statements, statements[1:]):
        a, b = before['rows'], after['rows']
        # only with a running balance can a repeated row be told from a second payment of the same amount
        shared = next((k for k in range(min(len(a), len(b)) - 1, 0, -1)
                       if a[-1]['balance'] is not None and [same(r) for r in a[-k:]] == [same(r) for r in b[:k]]), 0)
        if shared:
            del a[-shared:]
            before.update(closing=a[-1]['balance'], debits=sum(r['out'] for r in a), credits=sum(r['into'] for r in a), overlap=shared)
    for before, after in zip(statements, statements[1:]):
        if before['closing'] != after['opening']:
            fail(f"{account}: {after['file']} does not follow on from {before['file']} (a statement is missing or repeated)")
    return statements


def load_accounts(source):
    accounts, deposits = [], []
    hdfc = source / 'HDFC'
    grouped = {}
    for path in sorted(hdfc.glob('*_*.xls')):
        grouped.setdefault(path.name.split('_')[0], []).append(hdfc_statement(path))
    for name, statements in grouped.items():
        accounts.append(dict(bank='hdfc', name=name, slug=re.sub(r'[^a-z0-9]', '', name.lower()), currency='INR', card=False, statements=chain(name, statements)))
    if (hdfc / 'FD.xls').exists():
        deposits = hdfc_deposits(hdfc / 'FD.xls')
    for bank, name, slug, card, pattern, reader in (('d360', 'D360', 'account', False, '*.pdf', d360_statement),
                                                    ('snb', 'SNB', 'account', False, '*.xls', snb_statement)):
        statements = [reader(path) for path in sorted((source / bank.upper()).glob(pattern))]
        if statements:
            accounts.append(dict(bank=bank, name=name, slug=slug, currency='SAR', card=card, statements=chain(name, statements)))
    pdfs = sorted((source / 'SAB').glob('*.pdf'))              # card statements and account statements come in one folder
    for is_account, name, slug, card, reader in ((False, 'SAB card', 'card', True, sab_statement), (True, 'SAB', 'account', False, sab_account_statement)):
        statements = [reader(path) for path in pdfs if sab_is_account(path) == is_account]
        if statements:
            accounts.append(dict(bank='sab', name=name, slug=slug, currency='SAR', card=card, statements=chain(name, statements)))
    canara = []
    for path in sorted((source / 'CANARA').glob('*.[cC][sS][vV]')):
        if path.read_text(encoding='utf-8-sig').strip():
            canara.append(canara_statement(path))
        else:
            print(f'  CANARA: {path.name} is empty, nothing read from it')
    if canara:
        accounts.append(dict(bank='canara', name='Canara', slug='account', currency='INR', card=False, statements=chain('Canara', canara)))
    known = {'HDFC', 'D360', 'SAB', 'SNB', 'CANARA'}
    for folder in sorted(p for p in source.iterdir() if p.is_dir() and p.name != 'generated' and p.name not in known):
        files = [p for p in folder.rglob('*') if p.is_file()]
        if files:
            fail(f'{folder.name}: there is no reader for this bank yet')
        print(f'  {folder.name}: folder is empty, nothing to read')
    return accounts, deposits


def number(account_id, statements, numbers):
    """The number each statement's entry ids carry: kept once given, the next free one for a new file."""
    known = numbers.setdefault(account_id, {})
    for s in statements:
        if s['file'] not in known:
            known[s['file']] = max(known.values(), default=-1) + 1
    return [known[s['file']] for s in statements]


def build(accounts, deposits, numbers, ids=None):
    me = 'all-me'
    rows_in = lambda c: sum(len(s['rows']) for a in accounts if a['currency'] == c for s in a['statements'])
    base = max(sorted({a['currency'] for a in accounts}), key=rows_in)        # the currency used most leads in the app
    people = {me: dict(id=me, name=ME_NAME, isMe=True, createdAt=1, updatedAt=1)}
    books = {'my-money': dict(id='my-money', name='My money', emoji='👛', currency=base, memberIds=[me], personal=True, createdAt=1, updatedAt=2)}
    book_accounts, entries, expected = {}, {}, dict(base=base, me=me, accounts={}, months={}, deposits=[])
    stamp = lambda d, n: int(datetime(d.year, d.month, d.day).timestamp() * 1000) + n

    def account(account_id, name, kind, currency, opening=0, opened=None, **more):
        order = len(book_accounts) + 1
        book_accounts[account_id] = dict(id=account_id, name=name, type=kind, currency=currency, opening=opening,
                                         openingDate=opened.isoformat() if opened else '', createdAt=order, updatedAt=2, **more)

    for source in accounts:
        statements = source['statements']
        account_id = f"{source['bank']}-{source['slug']}"
        account_id = (ids or {}).get(account_id, account_id)       # an account the app already holds keeps its id, so the entries join it
        name = f"HDFC {source['name']}" if source['bank'] == 'hdfc' else source['name']
        opening = statements[0]['opening']
        first = min(r['date'] for r in statements[0]['rows'])
        account(account_id, name, 'card' if source['card'] else 'bank', source['currency'], opening, first - timedelta(days=1) if opening else None)
        for n, statement in zip(number(account_id, statements, numbers), statements):
            for order, r in enumerate(statement['rows']):
                income = r['into'] > 0
                amount = r['into'] or r['out']
                entry_id = f'{account_id}-{n}-{order}'
                if entry_id in entries:
                    fail('duplicate id ' + entry_id)
                entries[entry_id] = dict(
                    id=entry_id, bookId='my-money', accountId=account_id, type='income' if income else 'expense', desc=r['desc'], amount=amount,
                    paidBy=me, split={} if income else {me: amount}, method='equal', date=r['date'].isoformat(), note=tidy(r['narration'], 300),
                    cat=category(r['narration'], INCOME_CATS, '➕') if income else category(r['narration'], EXPENSE_CATS, '🧾'),
                    createdAt=stamp(r['date'], order), updatedAt=stamp(r['date'], order))
                month = expected['months'].setdefault(source['currency'], {}).setdefault(r['date'].isoformat()[:7], dict(inc=0, exp=0))
                month['inc' if income else 'exp'] += amount
        expected['accounts'][name] = dict(
            id=account_id, currency=source['currency'], type=book_accounts[account_id]['type'], statements=len(statements),
            opening=opening, closing=statements[-1]['closing'],
            debits=sum(s['debits'] for s in statements), credits=sum(s['credits'] for s in statements),
            debitCount=sum(1 for s in statements for r in s['rows'] if r['out']), creditCount=sum(1 for s in statements for r in s['rows'] if r['into']))

    # an empty cash account for every currency with a bank account, so cash withdrawals have somewhere to go
    for currency in sorted({a['currency'] for a in accounts if not a['card']}):
        account(f'acc-cash-{currency}', '', 'cash', currency)

    for n, d in enumerate(deposits):
        account_id = f'hdfc-fd-{n}'
        account(account_id, f'HDFC FD {n + 1}', 'deposit', 'INR', d['principal'], d['opened'], rate=d['rate'], maturity=d['due'].isoformat())
        expected['deposits'].append(dict(id=account_id, principal=d['principal'], rate=d['rate'], opened=d['opened'].isoformat(),
                                         due=d['due'].isoformat(), maturity=d['maturity']))

    expected['entries'] = len(entries)
    expected['generated'] = date.today().isoformat()
    return dict(v=1, people=people, books=books, accounts=book_accounts, entries=entries), expected


# ───────────────────────── cash ledger (what happened to withdrawn cash, told by the owner) ─────────────────────────
def apply_ledger(backup, ledger):
    """A copy of the backup with the owner's account of their cash applied:

    transfers   statement withdrawals that put money into a cash account  {account, date, amount, to, received?}
    deposits    statement receipts that were cash handed over (optional)  {account, date, amount, from}
    categorise  statement entries to relabel                              {account, date, amount, cat, desc, type?, notCash?}
    own         money moved between your own accounts, seen on both sides (optional)  {from, to, date, amount}
    cash        what statements cannot show, spent from or paid into cash {account, date, type, amount, desc, cat}
    balances    what each cash account must hold at the end, in major units

    Changed and added entries carry the ledger's time, so importing again replaces what the app already holds.
    """
    result = json.loads(json.dumps(backup))
    entries, accounts = result['entries'], result['accounts']
    stamp = int(datetime.fromisoformat(ledger['decidedAt'].replace('Z', '+00:00')).timestamp() * 1000)
    me = next(iter(result['people']))

    def the_one(item, kind='expense'):
        found = [e for e in entries.values() if not e.get('deleted') and e['type'] == kind and e['accountId'] == item['account']
                 and e['date'] == item['date'] and e['amount'] == minor(item['amount'])]
        if len(found) != 1:
            fail(f"cash ledger: {len(found)} statement entries match {item['account']} {item['date']} (exactly one expected)")
        return found[0]

    def account(account_id):
        if account_id not in accounts:
            fail(f'cash ledger: no account {account_id}')
        return account_id

    for item in ledger['transfers']:
        e = the_one(item)
        to = account(item['to'])
        if 'received' not in item and accounts[to]['currency'] != accounts[e['accountId']]['currency']:
            fail(f"cash ledger: {item['date']} crosses currencies, so it needs the amount received")
        e.update(type='transfer', toAccountId=to, toAmount=minor(item.get('received', item['amount'])), split={}, cat='🔁', updatedAt=stamp)
    for item in ledger.get('deposits', []):
        e = the_one(item, 'income')
        source = account(item['from'])
        if accounts[source]['currency'] != accounts[e['accountId']]['currency']:
            fail(f"cash ledger: {item['date']} crosses currencies, which deposits do not handle")
        e.update(type='transfer', accountId=source, toAccountId=e['accountId'], toAmount=e['amount'], split={}, cat='🔁', updatedAt=stamp)
    for item in ledger['categorise']:
        e = the_one(item, item.get('type', 'expense'))
        e.update(cat=item['cat'], desc=item['desc'], updatedAt=stamp)
        if item.get('notCash'):            # a withdrawal that was simply spent: the app is not to suggest moving it into cash
            e['skip'] = ['cash']
    for item in ledger.get('own', []):
        sent = the_one(dict(item, account=item['from']))
        got = the_one(dict(item, account=account(item['to'])), 'income')
        if accounts[item['from']]['currency'] != accounts[item['to']]['currency']:
            fail(f"cash ledger: {item['date']} crosses currencies, which \"own\" does not handle")
        sent.update(type='transfer', toAccountId=item['to'], toAmount=got['amount'], split={}, cat='🔁', updatedAt=stamp)
        # the other side is the same money: marked deleted, so importing again also removes it from the app
        entries[got['id']] = dict(id=got['id'], bookId='my-money', deleted=True, updatedAt=stamp)
    for n, item in enumerate(ledger['cash']):
        income, amount = item['type'] == 'income', minor(item['amount'])
        when = date.fromisoformat(item['date'])
        entry_id = f"cash-{item['date']}-{n}"
        entries[entry_id] = dict(
            id=entry_id, bookId='my-money', accountId=account(item['account']), type=item['type'], desc=item['desc'], amount=amount, paidBy=me,
            split={} if income else {me: amount}, method='equal', date=when.isoformat(), note=item.get('note', ''), cat=item['cat'],
            createdAt=int(datetime(when.year, when.month, when.day).timestamp() * 1000) + 500 + n, updatedAt=stamp)

    # cash can never be spent before it is in hand, and must end at what the owner holds
    for account_id, held in ledger['balances'].items():
        moves = {}
        for e in entries.values():
            if e.get('deleted'):
                continue
            change = 0
            if e['accountId'] == account(account_id):
                change = e['amount'] if e['type'] == 'income' else -e['amount']
            if e['type'] == 'transfer' and e['toAccountId'] == account_id:
                change += e['toAmount']
            moves[e['date']] = moves.get(e['date'], 0) + change
        running = accounts[account_id]['opening']
        for day in sorted(moves):
            running += moves[day]
            if running < 0:
                fail(f'cash ledger: {account_id} is overspent on {day}')
        if running != minor(held):
            fail(f'cash ledger: {account_id} ends at {running / 100:,.2f}, not the {held:,.2f} given')
    return result


def main(source, target):
    source, out = Path(source), Path(target)
    accounts, deposits = load_accounts(source)
    if not accounts:
        fail(f'no statements found under {source}')
    numbers_file = source / 'statement-numbers.json'
    numbers = json.loads(numbers_file.read_text(encoding='utf-8')) if numbers_file.exists() else {}
    ids_file = source / 'account-ids.json'
    ids = json.loads(ids_file.read_text(encoding='utf-8')) if ids_file.exists() else {}
    backup, expected = build(accounts, deposits, numbers, ids)   # everything is read and checked before a file is written
    ledger_file = source / 'cash-ledger.json'
    with_cash = apply_ledger(backup, json.loads(ledger_file.read_text(encoding='utf-8'))) if ledger_file.exists() else None
    out.mkdir(parents=True, exist_ok=True)
    numbers_file.write_text(json.dumps(numbers, indent=1), encoding='utf-8')
    if with_cash:
        (out / 'splitbook-with-cash.json').write_text(json.dumps(with_cash, ensure_ascii=False, indent=1), encoding='utf-8')
        print(f"Cash ledger applied: {out / 'splitbook-with-cash.json'} ({sum(1 for e in with_cash['entries'].values() if not e.get('deleted'))} entries) – import this one")
    (out / 'splitbook-all.json').write_text(json.dumps(backup, ensure_ascii=False, indent=1), encoding='utf-8')
    (out / 'expected-all.json').write_text(json.dumps(expected, indent=1), encoding='utf-8')
    print(f"Reconciled and written: {out / 'splitbook-all.json'}")
    for name, a in expected['accounts'].items():
        print(f"  {name} ({a['currency']} {a['type']}): {a['statements']} statement(s), {a['debitCount']} out, {a['creditCount']} in")
    print(f"  fixed deposits: {len(expected['deposits'])} · accounts: {len(backup['accounts'])} · entries: {expected['entries']}")
    netted = [s['file'] for a in accounts for s in a['statements'] if s.get('netted')]
    if netted:
        print(f'Note: {len(netted)} card statement(s) leave matching money out and in off the summary box; the rows still give its closing balance.')
    shared = [s for a in accounts for s in a['statements'] if s.get('overlap')]
    for s in shared:
        print(f"Note: the last {s['overlap']} row(s) of {s['file']} are repeated in the next statement and are taken once.")
    unsummed = [s['file'] for a in accounts for s in a['statements'] if s.get('unsummed')]
    if unsummed:
        print(f"Note: no summary in {', '.join(unsummed)}; checked by running balance only.")
    held = [s['file'] for a in accounts for s in a['statements'] if s.get('instalments')]
    if held:
        print(f'Note: {len(held)} card statement(s) list an instalment balance that is not part of the statement balance; it is not imported.')


if __name__ == '__main__':
    args = sys.argv[1:]
    main(args[0] if args else 'sample_data', args[1] if len(args) > 1 else 'sample_data/generated')
