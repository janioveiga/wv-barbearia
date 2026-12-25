from pathlib import Path
a=Path('assets')
mark='<path fill="#ffffff" d="M0 0h14l9 32L34 0h11l10 32L65 0h14L61 54H49L39 24 29 54H17Z"/><path fill="#ffffff" d="M83 0h13l10 32 11-32h14l-19 54H99Z"/>'
for kind,w,h,content in [('WV',131,54,mark),('icone',180,180,'<rect width="180" height="180" rx="38" fill="#090909"/><g transform="translate(24 63)">'+mark+'</g>'),('assinatura',360,110,'<rect width="360" height="110" fill="#090909"/><g transform="translate(22 28)">'+mark+'</g><text fill="#ffffff" x="174" y="56" font-family="sans-serif" font-weight="bold" letter-spacing="2" font-size="21">BARBEARIA</text><text fill="#ffffff" x="175" y="77" font-family="sans-serif" letter-spacing="2" font-size="12">MONTE CARMELO</text>')]:
 (a/(kind+'.svg')).write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}">{content}</svg>')
teeth=''.join(f'<path d="M{x} 5v14" stroke="#d6d6d6" stroke-width="3"/>' for x in range(3,126,5))
lines=''.join(f'<path d="M{33+i*.11} {i}h{62-i*.22}" stroke="#161616" stroke-width="2"/>' for i in range(45,151,6))
(a/'maquina.svg').write_text(f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 270 330">
<defs>
<pattern id="grain" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".8" fill="#090909"/></pattern>
<pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(34)"><path d="M2 0v6" stroke="#090909" stroke-width="2"/></pattern>
</defs>
<g transform="translate(140 0) rotate(26)" stroke-linejoin="round">
<path d="M11 18H138V58H120Q117 107 110 173L117 264Q110 326 60 316Q19 308 30 257L45 164 26 58H11Z" fill="url(#grain)"/>
<path d="M19 40C9 90 31 131 29 173L21 262Q20 304 65 306T106 262L98 173C96 131 118 90 109 40Z" fill="#121212" stroke="#090909" stroke-width="3"/>
<path d="M22 45Q18 71 37 152L31 278Q50 300 82 287L94 266L89 150 108 44Z" fill="#ebebeb"/>
<path d="M31 44Q21 60 44 155L37 278Q53 298 82 280L92 266 85 159 101 44" fill="url(#hatch)"/>
<path d="M38 133Q62 157 90 133L96 263Q67 307 30 263Z" fill="#111"/>
<path d="M40 157L38 256Q65 291 88 256L84 157Z" fill="url(#grain)" stroke="#e5e5e5" stroke-width="2"/>
<path d="M35 48L47 129Q64 146 81 129L97 48Z" fill="#e1e1e1"/>{lines}
<rect x="1" y="13" width="126" height="34" fill="#ebebeb" stroke="#090909" stroke-width="4"/><path d="M0 10h128" stroke="black" stroke-width="20"/>{teeth}
<path d="M6 24H122M7 39H121" stroke="#111" stroke-width="3"/>
<g fill="#111"><circle cx="30" cy="31" r="6"/><circle cx="98" cy="31" r="6"/></g>
<path d="M11 47L1 103Q-2 114 8 115L21 109 21 101H13L19 47" fill="#eee" stroke="#111" stroke-width="4"/>
<rect x="55" y="162" width="17" height="44" rx="8" fill="#ffffff"/><rect x="57" y="166" width="13" height="23" rx="5" fill="#111"/>
<g transform="translate(42 230) scale(.33)">{mark}</g>
<path d="M21 75L34 129M27 71L37 110M106 78L97 120M98 199L102 258M24 257L31 202" stroke="white" stroke-width="1.5"/>
<path d="M26 31h8m60 0h8" stroke="#fff" stroke-width="1.6"/>
<path d="M40 259Q60 286 85 259M42 266Q63 290 82 266" fill="none" stroke="#eee" stroke-width="1.4"/>
</g></svg>''')
