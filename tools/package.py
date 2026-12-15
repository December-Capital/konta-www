"""Copy exactly what belongs on the web server into a folder you can drag into public_html.

Run from the repository root:
    python tools/package.py            # writes ../kontamd-deploy/
    python tools/package.py --zip      # also writes ../kontamd-deploy.zip
    python tools/package.py <path>     # somewhere else

This repository is not the same thing as the website. It also holds the README and tools/, the
font fetcher, the catalogue checker, the screenshot renderer, none of which should ever be
readable over HTTP. The site is the entries in SERVED below, and nothing else.

Every indexable page is also written in Russian and English under /ru/ and /en/, from the
catalogues, with hreflang alternates and a sitemap listing all three (tools/languages.py). Those
copies exist only in the package. The calendar's months, its .ics feeds and the RSS of changes in
the law are then written into all three from ../konta-rulebook (tools/fiscal_calendar.py).

The destination is emptied first, so it is a mirror rather than an accumulation: a file deleted
here disappears there, and you never upload something that was removed three commits ago.

The folder is the useful shape for a partial upload, which is the normal case, a copy edit is
index.html and two JSON files. Use --zip when you want the file manager's upload-and-extract
route instead, for a first deploy or after a lot has changed.
"""

import os
import shutil
import sys
import zipfile

import fiscal_calendar
import instrumente
import years
import languages
import salary_calculator

# Everything here is served. Everything not here is not. Dotted names are listed like any other:
# .well-known/ holds security.txt, and nothing here skips a name for starting with a dot.
SERVED = [
    'index.html', '404.html', 'robots.txt', 'sitemap.xml', '.htaccess', '.well-known', 'assets',
    'status', 'e-factura', 'trecerea-de-la-1c', 'parteneri', 'transparenta',
    'contact', 'privacy', 'intrebari', 'securitate', 'calendar', 'instrumente', 'ghid', 'llms.txt',
]

DEFAULT = os.path.join('..', 'kontamd-deploy')


def build(out, make_zip=False):
    """Mirror the served files into `out`.

    Separate from main() so tools/publish.py can call it without its own flags being read as a
    destination path, which is exactly what happened, and left a folder named --dry-run.
    """
    if not os.path.exists('index.html') or not os.path.isdir('assets'):
        sys.exit('Run this from the repository root.')

    missing = [name for name in SERVED if not os.path.exists(name)]
    if missing:
        sys.exit('Missing from the repository: %s' % ', '.join(missing))

    # Refuse to empty something that is not ours to empty. A bare git repository counts as ours:
    # that is what the destination looks like the first time it is packaged after being cloned.
    if os.path.isdir(out):
        stray = [n for n in os.listdir(out) if n != '.git']
        if stray and not os.path.exists(os.path.join(out, 'index.html')):
            sys.exit('%s exists, is not empty, and does not look like a previous package.' % out)

    # Everything except .git: the destination is usually a git repository, and deleting its
    # history to publish a copy of the site would be a memorable way to lose the deploy remote.
    for name in os.listdir(out) if os.path.isdir(out) else []:
        if name == '.git':
            continue
        path = os.path.join(out, name)
        shutil.rmtree(path) if os.path.isdir(path) else os.remove(path)

    os.makedirs(out, exist_ok=True)

    files = 0
    for name in SERVED:
        target = os.path.join(out, name)
        if os.path.isdir(name):
            shutil.copytree(name, target)
            files += sum(len(f) for _r, _d, f in os.walk(name))
        else:
            shutil.copy2(name, target)
            files += 1

    # Served as text/plain, and the host's CDN drops the charset: anything but ASCII is mangled.
    for name in ('llms.txt', os.path.join('.well-known', 'security.txt')):
        text = open(os.path.join(out, name), 'rb').read()
        if any(byte > 127 for byte in text):
            sys.exit('Not packaged: %s is not plain ASCII, and the host serves it without a charset.' % name)

    try:
        pages, copies, checked, hashes = languages.build(out)
    except languages.Refused as refusal:
        sys.exit('Not packaged: %s' % refusal)
    files += copies

    # The calendar's months, feeds and RSS, from konta-rulebook, into every language's copy.
    try:
        made = fiscal_calendar.build(out)
    except fiscal_calendar.Refused as refusal:
        sys.exit('Not packaged: %s' % refusal)
    files += made['files']

    # The salary calculator's rates and acts, from konta-rulebook, once it agrees with the product.
    try:
        salary = salary_calculator.build(out)
    except salary_calculator.Refused as refusal:
        sys.exit('Not packaged: %s' % refusal)

    # The other tools' rules, days off and tables, from konta-rulebook, once they pass their tests.
    try:
        tools = instrumente.build(out)
    except instrumente.Refused as refusal:
        sys.exit('Not packaged: %s' % refusal)

    # The front page's rulebook panel, year by year, and the year radios.
    try:
        panel = years.build(out)
    except years.Refused as refusal:
        sys.exit('Not packaged: %s' % refusal)

    total = 0
    for root, dirs, names in os.walk(out):
        dirs[:] = [d for d in dirs if d != '.git']
        total += sum(os.path.getsize(os.path.join(root, n)) for n in names)
    print('%s\n  %d files, %.0f KB' % (out, files, total / 1024))
    print('  contents go to public_html, keeping this structure:')
    for name in SERVED:
        print('    %s%s' % (name, '/' if os.path.isdir(name) else ''))
    for lang in languages.COPIES:
        print('    %s/' % lang)
    print('  %d pages also in %s, %d pages under the CSP hash %s' % (
        pages, ' and '.join(languages.COPIES), checked, ', '.join(sorted(hashes))))
    print('  calendar from konta-rulebook %s%s: %d dated deadlines, %d days off, %d changes, %d feeds' % (
        made['commit'], ' (uncommitted data)' if made['dirty'] else '', made['deadlines'], made['days'],
        made['changes'], made['files']))
    print('  salary calculator from konta-rulebook %s%s: %d payroll vectors, %d months, agreed to the ban' % (
        salary['commit'], ' (uncommitted data)' if salary['dirty'] else '', salary['cases'], salary['months']))
    print('  tools from konta-rulebook %s%s: %d pages, %d checks passed' % (
        tools['commit'], ' (uncommitted data)' if tools['dirty'] else '', tools['pages'], tools['checks']))
    print('  front page panel from konta-rulebook %s%s: years %s, %d shown without JavaScript' % (
        panel['commit'], ' (uncommitted data)' if panel['dirty'] else '', ', '.join(map(str, panel['years'])), panel['shown']))
    # Plain ASCII: the Windows console encoding mangles anything else.
    print('\n  .htaccess is a dotfile. The file manager hides it - check it arrived.')

    if make_zip:
        archive = out + '.zip'
        with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED) as z:
            for root, _dirs, names in os.walk(out):
                for name in sorted(names):
                    full = os.path.join(root, name)
                    z.write(full, os.path.relpath(full, out).replace(os.sep, '/'))
        print('\n%s\n  %.0f KB zipped' % (archive, os.path.getsize(archive) / 1024))


def main():
    args = [a for a in sys.argv[1:] if a != '--zip']
    return build(os.path.abspath(args[0] if args else DEFAULT), '--zip' in sys.argv[1:])


if __name__ == '__main__':
    sys.exit(main())
