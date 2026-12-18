"""Adds older HDFC statements to a SplitBook backup, as an import file and as an updated backup.

    pip install xlrd==2.0.1
    python tools/hdfc_history.py <folder with the .xls / .pdf statements> <backup.json> [--account hdfc-nro] [--last4 6721] [--begins 2022-01-01] [--out sample_data/generated]

What it does
    * reads every HDFC account statement (.xls, or .pdf as downloaded for the years before 2022; needs pdfplumber) in the folder (only those of the account, when --last4 is given),
    * keeps the ones that end before the account's data in the backup begins (its opening date), and ignores the rest and exact repeats,
    * checks each statement against its own balances, that they follow on from one another, and that the last of them ends
      at exactly the opening balance the backup holds,
    * writes   <out>/<account>-history.json            the older rows only, and the account with its new, earlier opening balance;
                                                        import it in the app with Settings -> Backup -> Import (it merges: nothing is repeated),
               <out>/splitbook-backup-with-history.json   your backup with the same changes applied, to import or keep.
The balance of the account does not change: the opening balance moves back to the start of the older statements, and the older rows account for the difference.
Entry ids are <account>-<number>-<row>, numbers continuing after the ones in the backup, and kept in <out>/history-numbers.json so running it again gives the same ids.
The output is personal financial data: keep it out of version control.
"""
import argparse
import json
import re
import sys
import time
from datetime import timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import statements_to_backup as conv          # the reader, the checks and the entry layout are the converter's own


def account_number(path):
    """The account number printed in the sheet, or None (the older downloads do not print it)."""
    import xlrd
    sheet = xlrd.open_workbook(path).sheet_by_index(0)
    for r in range(min(sheet.nrows, 25)):
        found = re.search(r'Account No\s*:\s*(\d+)', ' '.join(str(c) for c in sheet.row_values(r)))
        if found:
            return found.group(1)
    return None


def pdf_account_number(path):
    import pdfplumber
    with pdfplumber.open(path) as pdf:
        found = re.search(r'Account (?:No|number)\s*:?\s*(\d{8,})', pdf.pages[0].extract_text() or '')
    return found.group(1) if found else None


def balance_of(account_id, entries, opening):
    total = opening
    for e in entries.values():
        if e.get('deleted'):
            continue
        if e.get('accountId') == account_id:
            total += e['amount'] if e['type'] == 'income' else -e['amount'] if e['type'] in ('expense', 'transfer') else 0
        if e.get('type') == 'transfer' and e.get('toAccountId') == account_id:
            total += e.get('toAmount', 0)
    return total


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('folder'), ap.add_argument('backup')
    ap.add_argument('--account', default='hdfc-nro', help='id of the account in the backup (default hdfc-nro)')
    ap.add_argument('--last4', help='only statements of the account whose number ends like this')
    ap.add_argument('--begins', help='the day the backup\'s own rows begin (default: the account\'s opening date; give it when that date is only a placeholder)')
    ap.add_argument('--out', default='sample_data/generated')
    args = ap.parse_args()

    backup = json.loads(Path(args.backup).read_text(encoding='utf-8'))
    account = backup['accounts'].get(args.account)
    if not account or account.get('deleted'):
        conv.fail(f'the backup has no account {args.account}')
    if not account.get('openingDate'):
        conv.fail(f'{args.account} has no opening date in the backup, so it is not clear where its data begins')
    begins = args.begins or account['openingDate']                           # the opening balance is the balance at the end of this day
    bank, slug = args.account.split('-', 1)
    if bank != 'hdfc':
        conv.fail('this reads HDFC statements: the account id should start with hdfc-')

    # read what is in the folder
    found, skipped = [], []
    for path in sorted(list(Path(args.folder).glob('*.xls')) + list(Path(args.folder).glob('*.pdf'))):
        pdf = path.suffix.lower() == '.pdf'
        number = pdf_account_number(path) if pdf else account_number(path)
        if args.last4 and number and not number.endswith(args.last4):
            skipped.append(f'{path.name}: another account ({number[-4:]})'); continue
        if args.last4 and not number and args.last4 not in path.name:
            skipped.append(f'{path.name}: cannot tell which account it is'); continue
        statement = conv.hdfc_pdf_statement(path) if pdf else conv.hdfc_statement(path)                 # stops here unless the statement reconciles
        first, last = min(r['date'] for r in statement['rows']).isoformat(), max(r['date'] for r in statement['rows']).isoformat()
        if last > begins:
            skipped.append(f'{path.name}: runs past {begins}, so the backup already has it'); continue
        found.append(dict(statement, first=first, last=last))
    if not found:
        conv.fail('no older statements found' + (' (' + '; '.join(skipped) + ')' if skipped else ''))

    # exact repeats (the same period downloaded twice) are taken once
    unique = {}
    for s in found:
        key = (s['first'], s['last'], len(s['rows']), s['opening'], s['closing'])
        if key in unique:
            skipped.append(f"{s['file']}: same as {unique[key]['file']}")
        else:
            unique[key] = s
    statements = conv.chain(args.account, list(unique.values()))
    if statements[-1]['closing'] != account['opening']:
        conv.fail(f"the older statements end at {statements[-1]['closing'] / 100:,.2f}, but the backup opens {args.account} with {account['opening'] / 100:,.2f}: "
                  f"a statement between them is missing, or the backup's opening date ({begins}) is not the end of the last one")

    # entry numbers continue after the backup's, and are remembered
    out = Path(args.out); out.mkdir(parents=True, exist_ok=True)
    numbers_file = out / 'history-numbers.json'
    numbers = json.loads(numbers_file.read_text(encoding='utf-8')) if numbers_file.exists() else {}
    used = [int(m.group(1)) for k in backup['entries'] if (m := re.fullmatch(re.escape(args.account) + r'-(\d+)-\d+', k))]
    known = numbers.setdefault(args.account, {})
    for s in statements:
        if s['file'] not in known:
            known[s['file']] = max(used + list(known.values()), default=-1) + 1
    source = dict(bank=bank, name=slug.upper(), slug=slug, currency=account['currency'], card=False, statements=statements)
    mine = {args.account: {s['file']: known[s['file']] for s in statements}}
    result, expected = conv.build([source], [], mine)

    entries = {k: v for k, v in result['entries'].items() if k not in backup['entries']}
    stamp = int(time.time() * 1000)
    new_account = dict(backup['accounts'][args.account], opening=statements[0]['opening'], openingDate=(min(r['date'] for r in statements[0]['rows']) - timedelta(days=1)).isoformat(), updatedAt=stamp)
    if statements[0]['opening'] == 0 and account.get('openingDate') and account['openingDate'] < new_account['openingDate']:
        new_account['openingDate'] = account['openingDate']         # a new account: it was opened (empty) on the date the backup already had
    history = dict(v=1, people={}, books={}, accounts={args.account: new_account}, entries=entries, subs={}, assets={})

    merged = json.loads(json.dumps(backup))
    merged['accounts'][args.account] = new_account
    merged['entries'].update(entries)
    before, after = balance_of(args.account, backup['entries'], account['opening']), balance_of(args.account, merged['entries'], new_account['opening'])
    if before != after:
        conv.fail(f'the balance would change ({before / 100:,.2f} -> {after / 100:,.2f}); nothing is written')

    numbers_file.write_text(json.dumps(numbers, indent=1), encoding='utf-8')
    (out / f'{args.account}-history.json').write_text(json.dumps(history, ensure_ascii=False, indent=1), encoding='utf-8')
    (out / 'splitbook-backup-with-history.json').write_text(json.dumps(merged, ensure_ascii=False, indent=2), encoding='utf-8')
    first_day, last_day = min(e['date'] for e in entries.values()), max(e['date'] for e in entries.values())
    print(f"{args.account}: {len(statements)} older statement(s) read, all reconciled and following on; they end at the backup's opening balance {account['opening'] / 100:,.2f}")
    for s in statements:
        print(f"  {s['file']}: {s['first']} to {s['last']}, {len(s['rows'])} rows (numbered {known[s['file']]}), {s['opening'] / 100:,.2f} -> {s['closing'] / 100:,.2f}")
    for line in skipped:
        print('  skipped', line)
    print(f"{len(entries)} entries added ({first_day} to {last_day}); opening balance now {new_account['opening'] / 100:,.2f} on {new_account['openingDate']}; "
          f"balance of the account unchanged at {after / 100:,.2f}")
    print(f"Import file:     {out / (args.account + '-history.json')}")
    print(f"Updated backup:  {out / 'splitbook-backup-with-history.json'}")


if __name__ == '__main__':
    main()
