"""Sam's duck (the app icon's drawing), inked for this style. Groups {id}-eyes and {id}-jaw move from hooks."""
from ink_kit import *

SHELL = 'M14 68Q14 25 48 25H80Q114 25 114 68V73Q114 88 97 88H93Q88 106 64 106Q40 106 35 88H31Q14 88 14 73Z'


def duck(id='duck', s=3, happy=False, mono=False, rot=-7):
    sw, I = 7 / s if s > 1 else 6, C['ink']
    sw = max(sw, 3.2)
    bill = C['cream'] if mono else C['marigold']
    eyes = (f'<path d="M38 59Q46 46 54 59M74 59Q82 46 90 59" fill="none" stroke="{C["cream"]}" stroke-width="5.5" stroke-linecap="round"/>' if happy
            else f'<circle cx="46" cy="56" r="8" fill="{C["cream"]}"/><circle cx="82" cy="56" r="8" fill="{C["cream"]}"/>')
    depth = '' if mono else ''.join(f'<path d="{SHELL}" transform="translate({k * 4 / s:.1f} {k * 4 / s:.1f})" fill="{I}" stroke="{I}" stroke-width="{sw}"/>' for k in range(1, 4))
    svg = (f'{depth}<path d="{SHELL}" fill="{C["cream"]}" stroke="{I}" stroke-width="{sw}"/><rect x="25" y="36" width="78" height="41" rx="20" fill="{I}"/>'
           f'<g transform="translate(64 56)"><g id="{id}-eyes"><g transform="translate(-64 -56)">{eyes}</g></g></g>'
           f'<g transform="translate(64 80)"><g id="{id}-jaw"><path transform="translate(-64 -80)" d="M34 80Q64 63 94 80Q91 104 64 104Q37 104 34 80Z" fill="{I}" stroke="{I}" stroke-width="{sw}"/></g></g>'
           f'<path d="M33 81Q64 60 95 81Q91 89 64 89Q37 89 33 81Z" fill="{bill}" stroke="{I}" stroke-width="{sw}"/>')
    return f'<g transform="rotate({rot}) scale({s}) translate(-64 -65)" stroke-linejoin="round">{svg}</g>'
