import { useId } from 'react';

export function Chispa({ outfit = {}, mood = 'happy', motion = 'float', onClick, className = '' }) {
  const id = useId();
  const body = `url(#${id}-body)`;
  const blue = `url(#${id}-blue)`;
  const metal = `url(#${id}-metal)`;
  const display = `url(#${id}-display)`;
  const shirt = outfit.shirt === 'yellow' ? '#ffce44' : outfit.shirt === 'purple' ? '#9a77f9' : blue;
  const shoes = outfit.shoes === 'sneakers' ? '#f46165' : outfit.shoes === 'boots' ? '#31b86c' : blue;
  const mouth = { happy:'M112 118q8 9 16 0', sad:'M113 123q7-8 14 0', thinking:'M116 122h9' };
  const robot = <svg className={`chispa ${motion} ${className}`} viewBox="0 0 240 255" role="img" aria-label="Chispa, robot compañero">
    <defs>
      <linearGradient id={`${id}-body`} x2=".8" y2="1"><stop stopColor="#fff"/><stop offset=".58" stopColor="#f8fbff"/><stop offset="1" stopColor="#a5d7e5"/></linearGradient>
      <linearGradient id={`${id}-blue`} x2=".6" y2="1"><stop stopColor="#8af4f9"/><stop offset=".42" stopColor="#28c5da"/><stop offset="1" stopColor="#168cae"/></linearGradient>
      <linearGradient id={`${id}-metal`} x2=".6" y2="1"><stop stopColor="#687399"/><stop offset="1" stopColor="#263351"/></linearGradient>
      <linearGradient id={`${id}-display`} x2="0" y2="1"><stop stopColor="#21243f"/><stop offset="1" stopColor="#142c4a"/></linearGradient>
      <radialGradient id={`${id}-light`}><stop stopColor="#fff5b1"/><stop offset="1" stopColor="#ffd153"/></radialGradient>
    </defs>
    <ellipse cx="120" cy="234" rx="71" ry="10" fill="#20154e" opacity=".22"/>
    <g stroke="#20617e" strokeWidth="2.2" strokeLinejoin="round">
      {outfit.costume === 'cape' && <path d="M81 154q38-16 76-2l28 68q-27-14-53 3-27-13-76 0Z" fill="#f36286" stroke="#96336b"/>}
      {outfit.bag === 'backpack' && <rect x="145" y="145" width="38" height="52" rx="13" fill="#66df92" stroke="#167b4e"/>}
      {outfit.bag === 'rocket' && <g><path d="M155 194q-7 7-4 18 6-2 10-10 3 14 10 20 6-13-2-25" fill="#ffab53"/><path d="M155 192q-10-29 9-52 19 17 15 50l-5 7h-15z" fill={body}/><circle cx="165" cy="167" r="7" fill="#9e83ff"/></g>}
      <rect x="88" y="188" width="20" height="33" rx="8" fill={metal}/><rect x="132" y="188" width="20" height="33" rx="8" fill={metal}/>
      <path d="M108 226H74v-7q1-13 17-14h11q8 0 10 11zM132 226h34v-7q-1-13-17-14h-11q-8 0-10 11z" fill={shoes}/>
      <path d="M77 225h32m22 0h32" stroke="#e9fbff" strokeWidth="3"/>
      <path d="M81 155q-17 4-21 20l-4 15q3 10 12 9l15-23Z" fill={body}/><path d="M59 190q8-1 11 8-5 10-13 6-6-4 2-14Z" fill={metal}/>
      <g className="waving-arm"><path d="M151 158q17 3 22-10l5-13 13 6-3 18q-5 21-29 20Z" fill={body}/><path d="M176 137q-5-10 2-13l5 5 3-13q2-4 5-1l1 9 4-5q3-1 5 2l-5 13q-2 8-13 9Z" fill={metal}/><path d="M178 143l12 6" stroke="#fb9850" strokeWidth="4"/></g>
      <path d="M83 150q-9 12-6 30l4 12q9 11 39 11t39-11l4-12q3-18-6-30Z" fill={body}/>
      <path d="M92 151h56l9 20-7 17q-30 13-60 0l-7-17Z" fill={shirt}/>
      <circle cx="120" cy="175" r="11" fill={`url(#${id}-light)`} stroke="#e39828"/>
      <path d="m121 168-5 8h4l-1 6 6-9h-5Z" fill="#fff8d1" stroke="none"/>
      <rect x="108" y="139" width="24" height="15" rx="5" fill={metal}/>
      <path d="M124 49l-5-22" fill="none" stroke="#dff6ff" strokeWidth="5"/><circle cx="118" cy="24" r="7" fill="#ffd057" stroke="#ff9b43"/>
      <rect x="42" y="77" width="156" height="51" rx="19" fill={blue}/>
      <rect x="42" y="84" width="17" height="35" rx="8" fill="#ff9c54"/><rect x="181" y="84" width="17" height="35" rx="8" fill="#ff9c54"/>
      <path d="M56 87q0-35 30-44 34-7 68 0 30 9 30 44v28q-2 32-33 35H89q-31-3-33-35Z" fill={body}/>
      <path d="M74 54q12-16 45-16 26 0 43 14l-5 9q-34-10-75 1Z" fill={blue}/>
      <path d="M96 42q14-4 35-3l3 13-36 2z" fill="#ffad62" stroke="#c5693f"/>
      <rect x="66" y="70" width="108" height="66" rx="25" fill={blue}/>
      <rect x="70" y="74" width="100" height="58" rx="22" fill={display} stroke="#184061"/>
      <path d="M76 89q5-13 18-13h49q11 0 17 6-56-4-84 7Z" fill="#83c4e5" opacity=".28" stroke="none"/>
      <g className="eyes" stroke="none" fill="#7ef1ff">
        {mood === 'sad' ? <><path d="m89 102 13-6 1 8q-7 6-14-2Zm62 0-13-6-1 8q7 6 14-2Z"/></> : <><rect x={mood === 'thinking' ? 92 : 89} y="88" width="15" height={mood === 'surprised' ? 25 : 21} rx="7.5"/><rect x={mood === 'thinking' ? 141 : 136} y="88" width="15" height={mood === 'surprised' ? 25 : 21} rx="7.5"/><circle cx="94" cy="93" r="2" fill="white"/><circle cx="141" cy="93" r="2" fill="white"/></>}
      </g>
      <ellipse cx="84" cy="115" rx="7" ry="3.5" fill="#ff8ebc" stroke="none"/><ellipse cx="156" cy="115" rx="7" ry="3.5" fill="#ff8ebc" stroke="none"/>
      {mood === 'surprised' ? <circle cx="120" cy="121" r="4.2" fill="none" stroke="#8fecff"/> : <path d={mouth[mood] ?? mouth.happy} fill="none" stroke="#9cf7ff" strokeLinecap="round"/>}
      {outfit.glasses && <g stroke={outfit.glasses === 'round' ? '#ffda78' : '#564081'} strokeWidth="3.8" fill={outfit.glasses === 'round' ? 'none' : '#51456d'}><circle cx="96" cy="101" r="17"/><circle cx="144" cy="101" r="17"/><path d="M113 101q7-6 14 0" fill="none"/></g>}
      {outfit.hat === 'cap' && <g fill="#ff9a46" stroke="#b56142"><path d="M76 52q7-32 45-32 26 0 41 26l-8 8z"/><path d="M77 48q65-7 89 1 12 3 7 8-37 4-94 1z" fill="#f78031"/></g>}
      {outfit.hat === 'wizard' && <g stroke="#543490"><path d="m84 54 19-43 30 9 20 34Z" fill="#9065e5"/><ellipse cx="118" cy="55" rx="50" ry="8" fill="#7951c7"/><path d="m113 31 5-8 5 8-5 8z" fill="#ffda63" stroke="none"/></g>}
      {outfit.hat === 'crown' && <path d="m84 34 20 6 16-20 15 20 21-6-8 25H92Z" fill="#ffd363" stroke="#bb7926"/>}
    </g>
  </svg>;
  return onClick ? <button className="robot-button" type="button" aria-label="Escuchar un dato curioso de Chispa" onClick={onClick}>{robot}</button> : robot;
}
