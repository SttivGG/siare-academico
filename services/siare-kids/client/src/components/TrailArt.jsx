const terrain = {
  mates:['#141653','#28288c','#3846a2','#7765d9','#4b82c4'],
  lengua:['#112e42','#15575c','#207e75','#4eac89','#387ac4'],
  ciencia:['#2e1749','#5c2b73','#854485','#c376ab','#6175ba'],
  optima:['#221943','#482e81','#6850a7','#9b77d3','#568ad3']
};

export const trailPoints = (count) => count === 4 ? [[120,235],[355,285],[600,160],[834,210]] : [[160,207],[480,280],[804,154]];

const treeSites = [[22,74],[74,103],[220,99],[263,106],[312,71],[403,91],[493,60],[732,104],[889,90],[930,128],[53,340],[112,365],[208,343],[391,357],[451,379],[656,317],[699,348],[849,336],[922,365]];

export function TrailArt({ world, count }) {
  const [sky, earth, ridge, leaf, water] = terrain[world];
  const route = count === 4 ? 'M0 272 Q61 235 120 235 C230 234 231 320 355 285 S485 163 600 160 S743 213 834 210 Q916 206 960 170' : 'M0 253 Q83 207 160 207 C288 207 340 318 480 280 S659 157 804 154 Q902 154 960 209';
  return <svg className="trail-art" viewBox="0 0 960 410" preserveAspectRatio="none" aria-hidden="true">
    <rect width="960" height="410" fill={sky}/>
    <circle cx="771" cy="54" r="83" fill={ridge}/><circle cx="771" cy="54" r="57" fill="#f9d88a" opacity=".87"/>
    {Array.from({length:37},(_, i) => <circle key={i} cx={(i * 131 + 37) % 960} cy={(i * 29) % 130} r={i % 5 === 0 ? 2.3 : 1.25} fill="#fff7c4" opacity=".64"/>)}
    <path d="M0 135Q101 71 192 132T394 125T597 106T791 126T960 113V410H0Z" fill={earth}/>
    <path d="M0 289Q104 232 226 264Q334 315 469 213T724 216Q858 276 960 234V410H0Z" fill={ridge}/>
    <path d="M0 379Q125 311 247 369T502 367Q650 309 785 348T960 323V410H0Z" fill={earth}/>
    <path d="M561-5C496 56 506 91 532 147S584 256 537 343Q522 381 551 415h76Q576 379 591 342c43-107-28-179-45-229s4-80 76-118Z" fill={water} opacity=".7"/>
    <path d="M573 19q-43 51-20 99m24 163q9 33-11 76m33 30 15 17" stroke="#c7effc" opacity=".45" strokeWidth="4" strokeLinecap="round" fill="none"/>
    {treeSites.map(([x,y],i) => <g key={x} transform={`translate(${x} ${y}) scale(${.65 + (i % 4)*.19})`}><ellipse cy="11" rx="27" ry="8" fill={sky} opacity=".52"/><path d="M-2 8v-31" stroke={sky} strokeWidth="7"/><path d="M0-65 19-37h-8l17 23h-55l16-23h-8Z" fill={i % 3 ? leaf : water}/><path d="M0-62V-15h26L11-37h8Z" fill={sky} opacity=".2"/></g>)}
    <g transform="translate(78 166)"><ellipse cy="10" rx="46" ry="13" fill={sky} opacity=".5"/><path d="M-27 8v-27L0-40l29 21V8Z" fill="#f4b565"/><path d="M-35-17 0-48l37 30-9 7L0-35l-28 24Z" fill="#f57b65"/><rect x="-6" y="-10" width="13" height="19" rx="3" fill="#583b79"/><rect x="12" y="-17" width="9" height="10" rx="2" fill="#fff4b3"/></g>
    <g transform="translate(873 296)"><ellipse cy="17" rx="46" ry="12" fill={sky} opacity=".5"/><path d="M-25 16v-41l25-22 25 22v41Z" fill="#b7c6ff"/><path d="m-25-25 25-28 25 28Z" fill="#7be7e1"/><path d="M-8 16V1a8 8 0 0 1 16 0v15Z" fill={sky}/><circle cy="-16" r="6" fill="#fff1a0"/></g>
    <path d={route} transform="translate(0 7)" fill="none" stroke={sky} strokeWidth="43" opacity=".5"/>
    <path d={route} fill="none" stroke="#c79655" strokeWidth="34"/>
    <path d={route} fill="none" stroke="#ffe19b" strokeWidth="26"/>
    <path d={route} fill="none" stroke="#d9a65d" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="1 11"/>
  </svg>;
}
