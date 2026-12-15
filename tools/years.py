"""Figures that differ from one year to the next, on one page, and the year that shows.

The front page's rulebook panel, the salary calculator and the IT Park tool show more than one year
(YEARS). Each carries a group of radios named "year" (YEAR_MARK, written here) and, wherever a
figure differs between years, one element per year:

    <span data-for-year="2026">29 700</span><span data-for-year="2027" hidden>40 020</span>

assets/site.js shows the year of the reader's own day in Chișinău, so on 1 January the next year
shows without anything being published; a click on a year shows that one. Without JavaScript the
year of the day the site was packaged shows (package_year). A figure the same in every year is
written once.

This also fills the front page's panel (build): every value and the date it holds from, read from
konta-rulebook the way the product reads it (tools/salary_calculator.py's lookup), never typed.
Called from package.build() after the tools, never on its own.
"""

# Above the imports: tools/salary_calculator.py, imported below, reads it while it loads.
YEARS = (2026, 2027)

import datetime
import html
import io
import os
import re

import languages
import salary_calculator as salary

YEAR_MARK = '<!-- years:pick -->'
HOME = '/'
PANEL = re.compile(r'\{(set|since|prov):([A-Za-z0-9_.]+)\}')
PROV_WORD = re.compile(r'<span hidden data-t="set\.prov" data-word>([^<]*)</span>')


class Refused(Exception):
    pass


def chisinau_today():
    """The day in Chișinău, which is UTC+2 in winter and UTC+3 from the last Sunday of March to the
    last Sunday of October; the hour of a change does not matter to a year."""
    now = datetime.datetime.now(datetime.timezone.utc)
    year = now.year

    def last_sunday(month):
        day = datetime.date(year, month, 31)
        return day - datetime.timedelta(days=(day.isoweekday() % 7))

    summer = last_sunday(3) <= now.date() < last_sunday(10)
    return (now + datetime.timedelta(hours=3 if summer else 2)).date()


def package_year():
    year = chisinau_today().year
    return min(max(year, YEARS[0]), YEARS[-1])


def either(by_year):
    """One figure per year: written once when every year has the same, else one span a year."""
    values = [by_year[y] for y in YEARS]
    if all(v == values[0] for v in values):
        return values[0]
    shown = package_year()
    return ''.join('<span data-for-year="%d"%s>%s</span>' % (y, '' if y == shown else ' hidden', by_year[y]) for y in YEARS)


def picker():
    """The radios: assets/site.js checks the reader's year and shows its figures."""
    shown = package_year()
    return ''.join(
        '<label class="years__pick"><input type="radio" name="year" value="%d" data-year-pick%s /><span>%d</span></label>'
        % (y, ' checked' if y == shown else '', y) for y in YEARS)


def put_picker(text, where):
    if YEAR_MARK not in text:
        raise Refused('%s: no %s' % (where, YEAR_MARK))
    return text.replace(YEAR_MARK, picker())


# --- The front page's panel ------------------------------------------------------------------

def held(sets, key, year):
    """(set, value, since): the value on the year's last day and the first day of the year from
    which it holds unchanged to then."""
    start, end = datetime.date(year, 1, 1), datetime.date(year, 12, 31)
    days = {start}
    for s in sets:
        for d in (s['from'], s['to'] + datetime.timedelta(days=1) if s['to'] else None):
            if d and start < d <= end:
                days.add(d)
    try:
        s, value = salary.lookup(sets, key, end)
    except salary.Refused as refusal:
        raise Refused(str(refusal))
    since = start
    for d in sorted(days):
        try:
            _, earlier = salary.lookup(sets, key, d)
        except salary.Refused:
            since = None
            continue
        if earlier != value:
            since = None
        elif since is None:
            since = d
    if value.get('confidence') not in (None, 'unverified') or s['status'] == 'approved':
        raise Refused('%s is no longer "unverified" in %s: change the panel\'s "în verificare" first' % (key, s['id']))
    return s, value, since or start


def shown_value(key, value, lang):
    unit = value.get('unit')
    if 'number' not in value:
        raise Refused('%s is not a number' % key)
    if unit == 'ratio':
        return salary.percent(value['number'])
    if unit in ('MDL', 'MDL/year'):
        return salary.lei(salary.cents(value['number']), lang, False) + ' MDL'
    raise Refused('the panel writes ratios and lei; %s is in %s' % (key, unit))


def fill_panel(text, lang, sets, where):
    prov = PROV_WORD.search(text)
    if not prov:
        raise Refused('%s: no hidden set.prov word' % where)
    word = prov.group(1)

    def one(match):
        kind, key = match.group(1), match.group(2)
        per_year = {y: held(sets, key, y) for y in YEARS}
        if kind == 'set':
            return either({y: html.escape(shown_value(key, v, lang)) for y, (_s, v, _d) in per_year.items()})
        if kind == 'since':
            return either({y: d.strftime('%d.%m.%Y') for y, (_s, _v, d) in per_year.items()})
        return either({y: (' <span class="ruleset__prov">%s</span>' % html.escape(word)) if v.get('provisional') else ''
                       for y, (_s, v, _d) in per_year.items()})

    text = PANEL.sub(one, text)
    left = re.search(r'\{(?:set|since|prov):[^}]*\}', text)
    if left:
        raise Refused('%s: %s left unfilled' % (where, left.group(0)))
    return text


def build(site):
    rulebook = salary.rulebook_dir()
    try:
        commit, dirty = salary.rulebook_state(rulebook)
    except salary.Refused as refusal:
        raise Refused(str(refusal))
    sets = salary.rule_sets(rulebook)
    pages = 0
    for lang in languages.LANGS:
        where = languages.source_file(os.path.join(site, lang) if lang != languages.SOURCE else site, HOME)
        text = io.open(where, encoding='utf-8').read()
        text = put_picker(text, where)
        text = fill_panel(text, lang, sets, where)
        with io.open(where, 'w', encoding='utf-8', newline='\n') as f:
            f.write(text)
        pages += 1
    return {'commit': commit[:7], 'dirty': dirty, 'pages': pages, 'years': YEARS, 'shown': package_year()}
