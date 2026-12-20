#!/usr/bin/env node
// ui-tells.mjs - the mechanical half of the /mock expert pass.
//
// WHY: written "be distinctive" design guidance scored equal to or worse than no guidance at all,
// and only MECHANICAL checks drove the generic-AI tells toward zero. So the tells that can be
// detected from the HTML are detected here, and the skill refuses to show a mock that fails.
//
// Static scan of one self-contained HTML file (inline CSS + markup). No network, no browser.
// It cannot judge hierarchy or taste; that is the rubric pass in the skill. It catches defaults.
//
//   node ui-tells.mjs <file.html> [--json]
//   node ui-tells.mjs --selftest            prove each rule goes red, then green
//
// Exit 0 = no BLOCK findings. Exit 1 = at least one BLOCK. WARN findings never fail the run.

import { readFileSync } from 'node:fs'

const BANNED_FIRST_FONTS = ['inter', 'roboto', 'arial', 'helvetica', 'geist', 'space grotesk',
  'instrument serif', 'poppins', 'montserrat', 'open sans', 'lato']

function cssOf(html) {
  const blocks = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map(m => m[1])
  const inline = [...html.matchAll(/\sstyle="([^"]*)"/gi)].map(m => m[1])
  return { sheet: blocks.join('\n'), inline: inline.join(';\n') }
}

function rules(sheet) {
  // flat list of {sel, body}; good enough for single-file mocks (media queries flattened)
  const out = []
  const re = /([^{}]+)\{([^{}]*)\}/g
  let m
  while ((m = re.exec(sheet))) out.push({ sel: m[1].trim(), body: m[2] })
  return out
}

function hexToRgb(h) {
  h = h.replace('#', '')
  if (h.length === 3) h = h.split('').map(c => c + c).join('')
  const n = parseInt(h.slice(0, 6), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
function hueOf([r, g, b]) {
  r /= 255; g /= 255; b /= 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min
  if (d < 0.12) return null // near-gray, no meaningful hue
  let h
  if (max === r) h = ((g - b) / d) % 6
  else if (max === g) h = (b - r) / d + 2
  else h = (r - g) / d + 4
  return (h * 60 + 360) % 360
}

export function check(html) {
  const f = []
  const add = (level, id, msg) => f.push({ level, id, msg })
  const { sheet, inline } = cssOf(html)
  const all = sheet + '\n' + inline
  const rs = rules(sheet)
  const text = html.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<svg[\s\S]*?<\/svg>/gi, '').replace(/<[^>]+>/g, ' ')

  // 1. default font as the lead family
  const fams = [...all.matchAll(/font-family\s*:\s*([^;}{]+)/gi)].map(m => m[1].trim())
  const leads = fams.map(x => x.split(',')[0].replace(/["']/g, '').trim().toLowerCase())
  for (const l of new Set(leads)) {
    if (BANNED_FIRST_FONTS.includes(l)) add('BLOCK', 'default-font', `lead font "${l}" is a convergence default; pick a face for the register`)
  }
  const bareSystem = leads.filter(l => ['-apple-system', 'system-ui', 'blinkmacsystemfont', 'ui-sans-serif', 'sans-serif'].includes(l))
  if (fams.length && bareSystem.length === leads.length)
    add('WARN', 'system-font-only', 'every font-family leads with the system sans: no deliberate typeface choice was made (offline options: ui-serif, ui-rounded, "Avenir Next", Charter, "Iowan Old Style", ui-monospace for data)')

  // 2. gradient text
  if (/background-clip\s*:\s*text|-webkit-background-clip\s*:\s*text/i.test(all)) add('BLOCK', 'gradient-text', 'gradient text: emphasise with size, weight or copy instead')

  // 3. side-stripe accent border
  const stripe = all.match(/border-left\s*:\s*([2-9]|\d{2})px\s+solid\s+(?!transparent)[^;]+/gi) || []
  const stripeW = all.match(/border-left-width\s*:\s*([2-9]|\d{2})px/gi) || []
  if (stripe.length + stripeW.length) add('BLOCK', 'side-stripe', `${stripe.length + stripeW.length} colored left-border stripe(s): use a tint, a full border, or a leading icon`)

  // 4. glassmorphism
  if (/backdrop-filter\s*:\s*blur/i.test(all)) add('WARN', 'glass', 'backdrop-filter blur: only for true overlays')

  // 5. transition: all
  if (/transition\s*:\s*all\b/i.test(all)) add('BLOCK', 'transition-all', 'transition: all; animate transform and opacity only')

  // 6. purple / indigo default accent
  const hexes = [...new Set((all.match(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi) || []).map(h => h.toLowerCase()))]
  const purple = hexes.filter(h => { const hu = hueOf(hexToRgb(h)); return hu !== null && hu >= 235 && hu <= 285 })
  if (purple.length) add('WARN', 'purple-accent', `indigo/violet values ${purple.slice(0, 4).join(' ')}: the most common AI accent; justify from the subject or replace`)
  if (/linear-gradient\([^)]*(#6366f1|#8b5cf6|#7c3aed|#4f46e5|#a855f7)/i.test(all)) add('BLOCK', 'purple-gradient', 'purple/indigo gradient')

  // 7. pure black / white
  if (/#000000\b|#000\b|#ffffff\b|#fff\b/i.test(sheet.replace(/rgba?\([^)]*\)/g, ''))) add('WARN', 'pure-bw', 'pure #000 or #fff: tint neutrals toward the brand hue')

  // 8. card soup: many rules that draw a bordered/shadowed rounded box with its own background
  const boxy = rs.filter(r => !/\b(button|btn|input|select|textarea|kbd|chip|tag|badge|pill)\b|(^|[\s,>+~])a[\s.:\[]/i.test(r.sel) && /border-radius/i.test(r.body) && /background/i.test(r.body) && /(border\s*:|box-shadow)/i.test(r.body))
  const boxClasses = boxy.flatMap(r => [...r.sel.matchAll(/\.([a-z0-9_-]+)/gi)].map(m => m[1]))
  let boxUses = 0
  for (const c of new Set(boxClasses)) boxUses += (html.match(new RegExp(`class="[^"]*\\b${c}\\b`, 'g')) || []).length
  if (boxUses >= 12) add('BLOCK', 'card-soup', `${boxUses} bordered rounded boxes on one screen: group with spacing and a background shift; cards only for things acted on as units`)
  else if (boxUses >= 7) add('WARN', 'card-soup', `${boxUses} bordered rounded boxes: check this is not card soup`)

  // 9. one radius everywhere
  const radii = [...new Set((sheet.match(/border-radius\s*:\s*([^;]+)/gi) || []).map(x => x.split(':')[1].trim()))]
  if (radii.length === 1 && boxy.length > 2) add('WARN', 'one-radius', `a single radius (${radii[0]}) on everything: use a radius scale tied to hierarchy`)

  // 10. emoji
  // Extended_Pictographic includes text symbols like (c) (r) TM and arrows; count only real emoji
  const emoji = (text.match(/\p{Extended_Pictographic}/gu) || []).filter(ch => !/[\u00a9\u00ae\u2122\u2190-\u21ff\u2300-\u23ff\u25a0-\u25ff\u2600-\u26ff\u2700-\u27bf]/u.test(ch) || /\p{Emoji_Presentation}/u.test(ch))
  if (emoji.length) add('BLOCK', 'emoji', `${emoji.length} emoji in visible text: Lucide inline SVG only`)

  // 11. em dash
  const em = (html.match(/\u2014|&mdash;/g) || []).length
  if (em) add('BLOCK', 'em-dash', `${em} em dash(es)`)

  // 12. uppercase tracked eyebrows everywhere
  const caps = rs.filter(r => /text-transform\s*:\s*uppercase/i.test(r.body) && /letter-spacing/i.test(r.body))
  let capsUses = 0
  for (const r of caps) for (const c of r.sel.matchAll(/\.([a-z0-9_-]+)/gi)) capsUses += (html.match(new RegExp(`class="[^"]*\\b${c[1]}\\b`, 'g')) || []).length
  if (capsUses >= 6) add('WARN', 'eyebrows', `${capsUses} tracked all-caps labels: no eyebrow unless it carries information`)

  // 13. off-scale spacing (4px base)
  const sp = [...all.matchAll(/(?:padding|margin|gap)[a-z-]*\s*:\s*([^;}{]+)/gi)].flatMap(m => m[1].match(/\d+(?:\.\d+)?px/g) || [])
  const off = sp.map(v => parseFloat(v)).filter(v => v > 2 && v % 4 !== 0)
  if (sp.length && off.length / sp.length > 0.25) add('WARN', 'off-scale-spacing', `${off.length}/${sp.length} spacing values off the 4px scale (${[...new Set(off)].slice(0, 6).join(', ')}px)`)

  // 14. type scale: too many sizes, or flat steps
  const sizes = [...new Set((all.match(/font-size\s*:\s*(\d+(?:\.\d+)?)px/gi) || []).map(x => parseFloat(x.split(':')[1])))].sort((a, b) => a - b)
  if (sizes.length > 9) add('WARN', 'too-many-sizes', `${sizes.length} distinct font sizes (${sizes.join(', ')}): hand-pick 6 to 8`)
  const top = sizes[sizes.length - 1], body = sizes.find(s => s >= 13) || sizes[0]
  if (sizes.length >= 2 && top / body < 1.6) add('WARN', 'flat-type', `largest size ${top}px is only ${(top / body).toFixed(2)}x body ${body}px: hierarchy will read flat`)
  const tiny = sizes.filter(s => s < 12)
  if (tiny.length) add('WARN', 'tiny-text', `text under 12px: ${tiny.join(', ')}px`)

  // 15. stat-tile row: big number + small label repeated
  const statLike = (html.match(/class="[^"]*\b(stats?|kpis?|metrics?|tiles?)(-[a-z]+)*(?![a-z])/gi) || []).length
  if (statLike >= 4) add('WARN', 'stat-tiles', `${statLike} stat/kpi tiles: show a rate, delta or ratio-to-next the user can act on, or cut them`)

  // 16. fade-up on everything
  const anims = (all.match(/animation\s*:/gi) || []).length
  if (anims >= 6) add('WARN', 'animate-everything', `${anims} animations: one orchestrated moment beats motion everywhere`)

  return f
}

function report(file, f, json) {
  if (json) { console.log(JSON.stringify({ file, findings: f, block: f.filter(x => x.level === 'BLOCK').length }, null, 2)); return }
  const b = f.filter(x => x.level === 'BLOCK'), w = f.filter(x => x.level === 'WARN')
  console.log(`ui-tells: ${file}`)
  for (const x of [...b, ...w]) console.log(`  ${x.level.padEnd(5)} ${x.id.padEnd(20)} ${x.msg}`)
  console.log(`  ${b.length} block, ${w.length} warn${b.length ? '  -> FIX before showing' : '  -> mechanical pass clean; now run the rubric'}`)
}

function selftest() {
  const base = '<!doctype html><style>body{font-family:"Avenir Next",sans-serif;font-size:15px}h1{font-size:32px}</style><body><h1>x</h1></body>'
  const cases = [
    ['default-font', '<style>body{font-family:Inter,sans-serif}</style>'],
    ['gradient-text', '<style>h1{background-clip:text}</style>'],
    ['side-stripe', '<style>.a{border-left:3px solid #e33}</style>'],
    ['transition-all', '<style>.a{transition:all .2s}</style>'],
    ['emoji', '<p>Crash \u{1F525}</p>'],
    ['em-dash', '<p>a \u2014 b</p>'],
    ['card-soup', '<style>.c{background:#111;border:1px solid #222;border-radius:8px}</style>' + '<div class="c"></div>'.repeat(12)],
  ]
  let bad = 0
  const clean = check(base).filter(x => x.level === 'BLOCK')
  if (clean.length) { console.log('FAIL clean base has blocks', clean); bad++ } else console.log('ok   clean base is green')
  for (const [id, frag] of cases) {
    const hit = check(base.replace('</body>', frag + '</body>')).some(x => x.id === id && x.level === 'BLOCK')
    console.log(`${hit ? 'ok  ' : 'FAIL'} ${id} goes red`)
    if (!hit) bad++
  }
  process.exit(bad ? 1 : 0)
}

const args = process.argv.slice(2)
if (args.includes('--selftest')) selftest()
else {
  const file = args.find(a => !a.startsWith('--'))
  if (!file) { console.error('usage: ui-tells.mjs <file.html> [--json] | --selftest'); process.exit(2) }
  const f = check(readFileSync(file, 'utf8'))
  report(file, f, args.includes('--json'))
  process.exit(f.some(x => x.level === 'BLOCK') ? 1 : 0)
}
