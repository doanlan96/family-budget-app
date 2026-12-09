# Contrast report (generated)

Pairs checked: 684. Failing: 0.

## Minimum ratio per pair, across all 12 theme variants

| Pair | worst variant | min ratio | needs |
|---|---|---|---|
| text on bg | ocean/light | 14.96 | 4.5 |
| text-2 on bg | ocean/light | 7.13 | 4.5 |
| text-3 on bg | ocean/light | 5.16 | 4.5 |
| text on surface | ocean/dark | 14.39 | 4.5 |
| text-2 on surface | ocean/light | 7.77 | 4.5 |
| text-3 on surface | ocean/light | 5.62 | 4.5 |
| text on surface-2 | ocean/dark | 12.46 | 4.5 |
| text-2 on surface-2 | ocean/light | 6.68 | 4.5 |
| text-3 on surface-2 | ocean/light | 4.84 | 4.5 |
| on-accent on accent (button text) | orange/light | 5.27 | 4.5 |
| accent-text on bg | forest/light | 5.66 | 4.5 |
| accent-text on surface | forest/light | 6.13 | 4.5 |
| accent-text on accent-soft | forest/light | 5.15 | 4.5 |
| text on accent-soft | slate/dark | 11.54 | 4.5 |
| income on bg | violet/light | 5.79 | 4.5 |
| income on surface | ocean/light | 6.37 | 4.5 |
| income on income-soft | ocean/light | 5.44 | 4.5 |
| expense on bg | violet/light | 5.97 | 4.5 |
| expense on surface | ocean/light | 6.57 | 4.5 |
| expense on expense-soft | ocean/light | 5.69 | 4.5 |
| warning-text on warning-soft (hint) | ocean/light | 5.67 | 4.5 |
| warning-text on bg (banner/pct) | violet/light | 5.75 | 4.5 |
| warning-text on surface | ocean/light | 6.33 | 4.5 |
| danger on danger-soft (alert/hint/toast) | ocean/light | 5.69 | 4.5 |
| danger on surface | ocean/light | 6.57 | 4.5 |
| bg on text (inverse toast) | ocean/light | 14.96 | 4.5 |
| surface on danger (destructive dialog button) | ocean/light | 6.57 | 4.5 |
| border-strong on surface (inputs, chips) | forest/light | 3.25 | 3 |
| border-strong on bg | forest/light | 3.00 | 3 |
| accent on bg (fill vs page) | orange/light | 4.82 | 3 |
| accent on surface-2 (progress fill vs track) | orange/light | 4.38 | 3 |
| warning on surface-2 (progress fill) | violet/light | 3.41 | 3 |
| danger on surface-2 (progress fill) | violet/light | 5.46 | 3 |
| warning on surface | ocean/light | 4.11 | 3 |
| income on income-soft (split bar edge) | ocean/light | 5.44 | 3 |
| surface (switch knob) on border-strong (switch off) | forest/light | 3.25 | 3 |
| surface (switch knob) on accent (switch on) | orange/light | 5.27 | 3 |
| cat: glyph on fill | ocean/light | 4.92 | 3 |
| cat: fill on surface | ocean/light | 4.92 | 3 |

## Per preset: key pairs

| Variant | text/bg | text-3/surface | on-accent/accent | accent-text/surface | accent/bg | income/surface | expense/surface |
|---|---|---|---|---|---|---|---|
| ocean/light | 14.96 | 5.62 | 6.07 | 6.59 | 5.57 | 6.37 | 6.57 |
| ocean/dark | 16.14 | 6.58 | 7.81 | 9.44 | 8.81 | 7.72 | 8.15 |
| forest/light | 15.70 | 6.16 | 5.35 | 6.13 | 4.94 | 6.37 | 6.57 |
| forest/dark | 16.11 | 6.67 | 8.59 | 10.13 | 9.57 | 7.96 | 8.41 |
| violet/light | 16.17 | 6.61 | 6.50 | 7.58 | 5.91 | 6.37 | 6.57 |
| violet/dark | 16.14 | 6.26 | 7.72 | 9.47 | 8.27 | 8.30 | 8.76 |
| orange/light | 15.69 | 6.58 | 5.27 | 6.22 | 4.82 | 6.37 | 6.57 |
| orange/dark | 16.18 | 6.45 | 9.01 | 10.11 | 9.55 | 8.20 | 8.66 |
| rose/light | 15.62 | 6.73 | 5.69 | 6.58 | 5.20 | 6.37 | 6.57 |
| rose/dark | 16.44 | 6.76 | 7.93 | 9.66 | 8.89 | 8.32 | 8.79 |
| slate/light | 16.34 | 6.29 | 10.22 | 10.22 | 9.36 | 6.37 | 6.57 |
| slate/dark | 16.40 | 6.53 | 11.19 | 12.14 | 11.64 | 8.10 | 8.56 |

## Income vs expense under colour blindness (CIE76 deltaE, >= 20 is easy to tell apart)

| Scheme | normal | protanopia | deuteranopia | tritanopia | luminance ratio |
|---|---|---|---|---|---|
| light | 108.57 | 88.42 | 108.83 | 105.53 | 1.03 |
| dark | 73.53 | 55.54 | 71.75 | 81.76 | 1.06 |

## Custom accent derivation (12 stress colours x 2 schemes)

| Picked | Scheme | accent | on-accent | accent-text | button text | fill/bg | text/bg | text/surface | text/soft | ok |
|---|---|---|---|---|---|---|---|---|---|---|
| #ffd60a | light | #a38800 | #10151c | #7f6a00 | 5.30 | 3.16 | 4.85 | 5.30 | 4.55 | yes |
| #ffd60a | dark | #ffd60a | #10151c | #ffd60a | 12.98 | 13.39 | 13.39 | 12.24 | 6.95 | yes |
| #ffffff | light | #8c8c8c | #10151c | #6b6b6b | 5.45 | 3.08 | 4.88 | 5.33 | 4.63 | yes |
| #ffffff | dark | #ffffff | #10151c | #ffffff | 18.32 | 18.91 | 18.91 | 17.28 | 8.48 | yes |
| #000000 | light | #000000 | #ffffff | #000000 | 21.00 | 19.24 | 19.24 | 21.00 | 15.17 | yes |
| #000000 | dark | #616161 | #ffffff | #919191 | 6.19 | 3.05 | 6.00 | 5.48 | 4.56 | yes |
| #00ff00 | light | #00a300 | #10151c | #007a00 | 5.44 | 3.08 | 5.08 | 5.55 | 4.69 | yes |
| #00ff00 | dark | #00ff00 | #10151c | #00ff00 | 13.35 | 13.78 | 13.78 | 12.59 | 7.28 | yes |
| #ff00ff | light | #f500f5 | #10151c | #b300b3 | 5.41 | 3.10 | 5.39 | 5.89 | 4.70 | yes |
| #ff00ff | dark | #ff00ff | #10151c | #ff1fff | 5.84 | 6.03 | 6.21 | 5.67 | 4.53 | yes |
| #1a237e | light | #1a237e | #ffffff | #1a237e | 13.24 | 12.13 | 12.13 | 13.24 | 10.11 | yes |
| #1a237e | dark | #4452d8 | #ffffff | #7f89e4 | 6.10 | 3.10 | 5.94 | 5.43 | 4.55 | yes |
| #8bc34a | light | #699832 | #10151c | #517527 | 5.36 | 3.13 | 4.90 | 5.35 | 4.63 | yes |
| #8bc34a | dark | #8bc34a | #10151c | #8bc34a | 8.73 | 9.01 | 9.01 | 8.23 | 5.28 | yes |
| #e91e63 | light | #e6175d | #ffffff | #ca1452 | 4.52 | 4.14 | 5.15 | 5.63 | 4.52 | yes |
| #e91e63 | dark | #eb3170 | #10151c | #f06493 | 4.54 | 4.69 | 6.26 | 5.72 | 4.60 | yes |
| #795548 | light | #795548 | #ffffff | #795548 | 6.55 | 6.00 | 6.00 | 6.55 | 5.34 | yes |
| #795548 | dark | #7f594c | #ffffff | #b0897c | 6.11 | 3.09 | 6.05 | 5.53 | 4.57 | yes |
| #ff5722 | light | #ff4f18 | #10151c | #c52f00 | 5.57 | 3.01 | 5.09 | 5.55 | 4.66 | yes |
| #ff5722 | dark | #ff5722 | #10151c | #ff6a3c | 5.79 | 5.98 | 6.64 | 6.07 | 4.54 | yes |
| #9e9e9e | light | #8c8c8c | #10151c | #6b6b6b | 5.45 | 3.08 | 4.88 | 5.33 | 4.63 | yes |
| #9e9e9e | dark | #9e9e9e | #10151c | #a1a1a1 | 6.84 | 7.06 | 7.32 | 6.69 | 4.57 | yes |
| #00bcd4 | light | #009cb0 | #10151c | #007382 | 5.57 | 3.01 | 5.10 | 5.56 | 4.74 | yes |
| #00bcd4 | dark | #00bcd4 | #10151c | #00bcd4 | 7.98 | 8.23 | 8.23 | 7.52 | 5.06 | yes |
